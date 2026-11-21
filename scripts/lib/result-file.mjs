import { createHash } from "node:crypto";
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, readSync, renameSync, writeSync } from "node:fs";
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
