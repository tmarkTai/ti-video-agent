import { existsSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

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
 * Ghi `canh.json.assigned = {code, at}` nguyên tử (.part + đổi tên), giữ nguyên mọi trường khác.
 * Không bao giờ xoá/đổi gán sẵn có: cùng mã → không đổi gì; mã khác → ném lỗi (exitCode 3) trừ khi `reassign` đúng bằng mã cũ.
 * Trả {changed, assigned, previous?}.
 */
export function assignFootage(dir, { code, reassign, now = Date.now } = {}) {
  if (typeof code !== "string" || !CODE_RE.test(code)) throw fail(`Mã clip không hợp lệ: ${JSON.stringify(code)} (dạng YYMM-NN, ví dụ 2612-01)`);
  const canh = readCanh(dir);
  const cur = canh.assigned ?? null;
  if (cur?.code === code) return { changed: false, assigned: cur };
  if (cur) {
    if (reassign !== cur.code) {
      throw fail(`Thư mục ${basename(dir)} đã gán cho clip ${cur.code}; không đổi sang ${code}. Muốn đổi: --reassign ${cur.code} (đúng mã cũ).`, 3, { assigned: cur });
    }
  } else if (reassign !== undefined) {
    throw fail(`--reassign ${reassign} nhưng thư mục ${basename(dir)} chưa gán cho clip nào`, 3);
  }
  const assigned = { code, at: new Date(now()).toISOString() };
  const f = join(dir, "canh.json");
  writeFileSync(`${f}.part`, `${JSON.stringify({ ...canh, assigned }, null, 2)}\n`);
  renameSync(`${f}.part`, f);
  return cur ? { changed: true, assigned, previous: cur } : { changed: true, assigned };
}

/** "Mới" = đã ingest (có meta.json) mà canh.json chưa có `assigned` (hợp đồng dữ liệu). */
export function footageStatus(dir) {
  const hasMeta = existsSync(join(dir, "meta.json"));
  const f = join(dir, "canh.json");
  const hasCanh = existsSync(f);
  let assigned = null;
  if (hasCanh) {
    try { assigned = JSON.parse(readFileSync(f, "utf8")).assigned ?? null; } catch { assigned = null; }
  }
  return { dir, name: basename(dir), hasMeta, hasCanh, assigned, isNew: hasMeta && !assigned };
}

/** Trạng thái mọi thư mục con có meta.json của một thư mục _inbox, theo tên. */
export function listInbox(root) {
  return readdirSync(root).sort()
    .map((n) => join(root, n))
    .filter((p) => statSync(p).isDirectory() && existsSync(join(p, "meta.json")))
    .map(footageStatus);
}
