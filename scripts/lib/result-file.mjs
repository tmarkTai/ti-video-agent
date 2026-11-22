import { createHash, randomBytes } from "node:crypto";
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { dirname } from "node:path";

/** SHA-256 (hex) của một file, đọc theo khối để không nạp cả video vào bộ nhớ. */
export function sha256File(file) {
  const h = createHash("sha256");
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.allocUnsafe(1 << 20);
    for (let n; (n = readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n));
  } finally { closeSync(fd); }
  return h.digest("hex");
}

export const STATES = ["started", "clicking", "scheduled", "maybe_scheduled", "failed", "dry_run"];
const GUARDING = ["clicking", "maybe_scheduled", "scheduled"];

const benign = (e) => e && (e.code === "EINVAL" || e.code === "ENOTSUP" || e.code === "ENOSYS");

/**
 * Ghi JSON nguyên tử: viết <file>.part, fsync, đổi tên, rồi fsync thư mục (thư mục: cố gắng hết sức).
 * Ném lỗi nếu ghi không được. `io.fsyncSync` chỉ để test.
 */
export function writeResultAtomic(file, obj, io = {}) {
  const sync = io.fsyncSync ?? fsyncSync;
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.part`;
  const fd = openSync(tmp, "w");
  try {
    writeSync(fd, `${JSON.stringify(obj, null, 2)}\n`);
    try { sync(fd); } catch (e) { if (!benign(e)) throw e; }
  } finally { closeSync(fd); }
  renameSync(tmp, file);
  try {
    const dfd = openSync(dirname(file), "r");
    try { sync(dfd); } finally { closeSync(dfd); }
  } catch {}
}

/** {kind: "absent"|"unreadable"|"corrupt"|"foreign"|"record", record?}: foreign = JSON hợp lệ nhưng không phải bản ghi. */
export function inspectResult(file) {
  let text;
  try { text = readFileSync(file, "utf8"); } catch (e) { return { kind: e.code === "ENOENT" ? "absent" : "unreadable" }; }
  let o;
  try { o = JSON.parse(text); } catch { return { kind: "corrupt" }; }
  if (o && typeof o === "object" && !Array.isArray(o) && STATES.includes(o.state)) return { kind: "record", record: o };
  return { kind: "foreign" };
}

/** Đọc bản ghi; không có hoặc không đọc được → null. */
export function readResult(file) {
  try {
    const o = JSON.parse(readFileSync(file, "utf8"));
    return o && typeof o === "object" && !Array.isArray(o) ? o : null;
  } catch { return null; }
}

/**
 * Bản ghi cũ có chặn lần chạy này không?
 *   cùng sha256: clicking / maybe_scheduled -> {action:"maybe"} (mã 6); scheduled -> {action:"scheduled"}; còn lại allow
 *   khác sha256 mà bản ghi đang bảo vệ (clicking/maybe_scheduled/scheduled) -> {action:"other_video"} (không ghi đè)
 *   --force-rerun hoặc không có bản ghi -> allow
 */
export function rerunGuard(record, sha256, { forceRerun = false } = {}) {
  if (forceRerun || !record) return { action: "allow" };
  if (record.sha256 !== sha256) return GUARDING.includes(record.state) ? { action: "other_video", record } : { action: "allow" };
  if (record.state === "clicking" || record.state === "maybe_scheduled") return { action: "maybe", record };
  if (record.state === "scheduled") return { action: "scheduled", record };
  return { action: "allow" };
}

/** Bản ghi đang bảo vệ chống đăng đúp (bất kể video nào): --dry-run không được ghi đè lên nó. */
export const isGuarding = (record) => !!record && GUARDING.includes(record.state);

export const RUN_LOCK_STALE_MS = 30 * 60000;

/**
 * Khoá chạy riêng cho một bản ghi: tạo `<file>.lock` bằng openSync(path, "wx") (độc quyền), chứa {pid, nonce, at}.
 * Còn mới (< 30 phút) → ném lỗi có `.busy = true`. Cũ → dời sang tên riêng, kiểm đúng bản đã phán là cũ rồi xoá và thử lại một lần.
 * `release()` chỉ gỡ khi khoá vẫn mang nonce của mình.
 */
export function acquireRunLock(resultFile, { now = Date.now, staleMs = RUN_LOCK_STALE_MS, pid = process.pid } = {}) {
  const lock = `${resultFile}.lock`;
  const nonce = randomBytes(8).toString("hex");
  mkdirSync(dirname(lock), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    let fd;
    try { fd = openSync(lock, "wx"); } catch (e) {
      if (e.code !== "EEXIST") throw e;
      let st;
      let text = "";
      try { st = statSync(lock); text = readFileSync(lock, "utf8"); } catch { continue; }
      if (now() - st.mtimeMs <= staleMs) throw Object.assign(new Error(`Đang có lần chạy khác giữ bản ghi ${resultFile} (khoá ${lock}). Chờ nó xong; nếu chắc không còn lần chạy nào, xoá khoá sau ${Math.round(staleMs / 60000)} phút.`), { busy: true });
      const moved = `${lock}.cu-${nonce}`;
      try { renameSync(lock, moved); } catch { continue; }
      let same = false;
      try { same = readFileSync(moved, "utf8") === text; } catch {}
      if (!same) { try { renameSync(moved, lock); } catch {} throw Object.assign(new Error(`Đang có lần chạy khác giữ bản ghi ${resultFile}`), { busy: true }); }
      rmSync(moved, { force: true });
      continue;
    }
    try { writeSync(fd, JSON.stringify({ pid, nonce, at: now() })); try { fsyncSync(fd); } catch {} } finally { closeSync(fd); }
    return {
      nonce,
      release() {
        try { if (JSON.parse(readFileSync(lock, "utf8")).nonce === nonce) rmSync(lock, { force: true }); } catch {}
      },
    };
  }
  throw Object.assign(new Error(`Không lấy được khoá chạy ${lock}`), { busy: true });
}

/** Sao lưu file bản ghi sắp bị ghi đè sang `<file>.<nhãn>.bak` (thêm .1, .2… nếu trùng tên); trả đường dẫn. */
export function backupResultFile(file, label) {
  let dest = `${file}.${label}.bak`;
  for (let i = 1; existsSync(dest); i++) dest = `${file}.${label}.${i}.bak`;
  copyFileSync(file, dest);
  return dest;
}
