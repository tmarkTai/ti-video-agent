import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { acquireRunLock, writeResultAtomic } from "./result-file.mjs";

export const CODE_RE = /^\d{4}-\d{2}$/;

function fail(message, exitCode = 1, extra = {}) {
  return Object.assign(new Error(message), { exitCode, ...extra });
}

function readCanh(dir) {
  const f = join(dir, "canh.json");
  if (!existsSync(f)) throw fail(`Chưa có canh.json trong ${dir}: Phân cảnh phải ghi canh.json trước khi gán mã`);
  try { return JSON.parse(readFileSync(f, "utf8")); } catch (e) { throw fail(`canh.json không đọc được (${f}): ${e.message}`); }
}

/**
 * Ghi `canh.json.assigned = {code, at}` nguyên tử (.part + fsync + đổi tên, trong khoá <canh.json>.lock), giữ nguyên mọi trường khác.
 * Không bao giờ xoá/đổi gán sẵn có: cùng mã → không đổi gì; mã khác → ném lỗi (exitCode 3) trừ khi `reassign` đúng bằng mã cũ;
 * `assigned` có nhưng sai dạng (không có code hợp lệ) cũng bị từ chối, chỉ `reassign` (giá trị bất kỳ) mới ghi đè.
 * Trả {changed, assigned, previous?}.
 */
export function assignFootage(dir, { code, reassign, now = Date.now } = {}) {
  if (typeof code !== "string" || !CODE_RE.test(code)) throw fail(`Mã clip không hợp lệ: ${JSON.stringify(code)} (dạng YYMM-NN, ví dụ 2612-01)`);
  const f = join(dir, "canh.json");
  readCanh(dir); // báo lỗi sớm (thiếu/hỏng) trước khi lấy khoá
  let lock;
  try { lock = acquireRunLock(f); } catch (e) { throw fail(e.busy ? `Đang có lần chạy khác sửa ${f} (khoá ${f}.lock)` : `Không lấy được khoá cho ${f}: ${e.message}`, 3); }
  try {
    const canh = readCanh(dir); // đọc lại trong khoá
    const cur = canh.assigned ?? null;
    const well = cur && typeof cur === "object" && typeof cur.code === "string" && CODE_RE.test(cur.code);
    if (well && cur.code === code) return { changed: false, assigned: cur };
    if (cur !== null) {
      if (!well) {
        if (reassign === undefined) throw fail(`canh.json của ${basename(dir)} có assigned sai dạng (${JSON.stringify(cur)}); không ghi đè. Sửa tay, hoặc dùng --reassign <giá trị bất kỳ> nếu chắc chắn.`, 3, { assigned: cur });
      } else if (reassign !== cur.code) {
        throw fail(`Thư mục ${basename(dir)} đã gán cho clip ${cur.code}; không đổi sang ${code}. Muốn đổi: --reassign ${cur.code} (đúng mã cũ).`, 3, { assigned: cur });
      }
    } else if (reassign !== undefined) {
      throw fail(`--reassign ${reassign} nhưng thư mục ${basename(dir)} chưa gán cho clip nào`, 3);
    }
    const assigned = { code, at: new Date(now()).toISOString() };
    writeResultAtomic(f, { ...canh, assigned });
    return cur !== null ? { changed: true, assigned, previous: cur } : { changed: true, assigned };
  } finally { lock.release(); }
}

/** "Mới" = đã ingest (có meta.json) mà canh.json chưa có `assigned` (hợp đồng dữ liệu). */
export function footageStatus(dir) {
  const hasMeta = existsSync(join(dir, "meta.json"));
  const f = join(dir, "canh.json");
  const hasCanh = existsSync(f);
  let assigned = null;
  let corrupt = false;
  if (hasCanh) {
    try { assigned = JSON.parse(readFileSync(f, "utf8")).assigned ?? null; } catch { corrupt = true; }
  }
  return { dir, name: basename(dir), hasMeta, hasCanh, assigned, isNew: hasMeta && !assigned && !corrupt, ...(corrupt ? { corrupt: true } : {}) };
}

/** Trạng thái mọi thư mục con có meta.json của một thư mục _inbox, theo tên. */
export function listInbox(root) {
  return readdirSync(root).sort()
    .map((n) => join(root, n))
    .filter((p) => statSync(p).isDirectory() && existsSync(join(p, "meta.json")))
    .map(footageStatus);
}
