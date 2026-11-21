import { createHash } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, readSync, renameSync, writeFileSync } from "node:fs";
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

/** Ghi JSON nguyên tử: viết <file>.part rồi đổi tên. Ném lỗi nếu ghi không được. */
export function writeResultAtomic(file, obj) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.part`;
  writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`);
  renameSync(tmp, file);
}

/** Đọc bản ghi; không có hoặc không đọc được → null. */
export function readResult(file) {
  try {
    const o = JSON.parse(readFileSync(file, "utf8"));
    return o && typeof o === "object" && !Array.isArray(o) ? o : null;
  } catch { return null; }
}

/**
 * Bản ghi cũ của CÙNG video (cùng sha256) có chặn lần chạy này không?
 *   clicking / maybe_scheduled -> {action:"maybe"}   (mã 6: có thể đã hẹn, không chạy lại)
 *   scheduled                  -> {action:"scheduled"} (đã hẹn xong; trả bản ghi, thoát 0)
 *   còn lại (started, failed, dry_run, khác sha256, không có) -> {action:"allow"}
 */
export function rerunGuard(record, sha256, { forceRerun = false } = {}) {
  if (forceRerun || !record || record.sha256 !== sha256) return { action: "allow" };
  if (record.state === "clicking" || record.state === "maybe_scheduled") return { action: "maybe", record };
  if (record.state === "scheduled") return { action: "scheduled", record };
  return { action: "allow" };
}

/** Bản ghi đang bảo vệ chống đăng đúp: --dry-run không được ghi đè lên nó. */
export const isGuarding = (record, sha256) => rerunGuard(record, sha256).action !== "allow";
