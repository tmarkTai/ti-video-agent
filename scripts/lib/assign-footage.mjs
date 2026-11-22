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
 * Một phần tử gán: chuỗi mã (dạng cũ) hoặc {code, at}. Trả {code, at} khi đúng dạng, không thì null.
 */
function entryOf(x) {
  if (typeof x === "string") return CODE_RE.test(x) ? { code: x, at: null } : null;
  if (x && typeof x === "object" && !Array.isArray(x) && typeof x.code === "string" && CODE_RE.test(x.code)) return { code: x.code, at: x.at ?? null };
  return null;
}

/** `canh.json.assigned` về dạng [{code, at}] (A1): null/thiếu → [], dạng cũ {code, at} hay chuỗi mã → một phần tử. Sai dạng → null. */
export function assignedEntries(v) {
  if (v === undefined || v === null) return [];
  const list = Array.isArray(v) ? v : [v];
  const out = list.map(entryOf);
  return out.every(Boolean) ? out : null;
}

/** Các mã đã gán của thư mục (đọc được cả dạng cũ); sai dạng → [] (bên gọi kiểm bằng assignedEntries). */
export function assignedCodes(v) {
  return (assignedEntries(v) ?? []).map((e) => e.code);
}

/**
 * Thêm mã vào `canh.json.assigned` = [{code, at}] nguyên tử (.part + fsync + đổi tên, trong khoá <canh.json>.lock), giữ nguyên mọi
 * trường khác (A1/B9: một file dài có thể nuôi nhiều clip). Dạng cũ ({code, at} hay chuỗi mã) vẫn đọc được; lần ghi đầu đổi sang mảng,
 * giữ mã và `at` cũ. Mã đã có → không đổi gì. `reassign` = một mã đang có → thay đúng mã đó bằng `code` (mã sai → ném lỗi, exitCode 3).
 * Không bao giờ xoá mã khác. `assigned` sai dạng bị từ chối (exitCode 3); chỉ `reassign` (giá trị bất kỳ) mới ghi đè.
 * Trả {changed, assigned (mảng), previous?}.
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
    const entries = assignedEntries(cur);
    const at = new Date(now()).toISOString();
    let next;
    if (entries === null) {
      if (reassign === undefined) throw fail(`canh.json của ${basename(dir)} có assigned sai dạng (${JSON.stringify(cur)}); không ghi đè. Sửa tay, hoặc dùng --reassign <giá trị bất kỳ> nếu chắc chắn.`, 3, { assigned: cur });
      next = [{ code, at }];
    } else if (reassign !== undefined) {
      if (!entries.some((e) => e.code === reassign)) {
        throw fail(entries.length ? `--reassign ${reassign} nhưng thư mục ${basename(dir)} không gán cho mã đó (đang gán: ${entries.map((e) => e.code).join(", ")})` : `--reassign ${reassign} nhưng thư mục ${basename(dir)} chưa gán cho clip nào`, 3, { assigned: cur });
      }
      next = entries.filter((e) => e.code !== code).map((e) => (e.code === reassign ? { code, at } : e));
    } else {
      if (entries.some((e) => e.code === code)) return { changed: false, assigned: entries };
      next = [...entries, { code, at }];
    }
    writeResultAtomic(f, { ...canh, assigned: next });
    return cur !== null ? { changed: true, assigned: next, previous: entries ?? cur } : { changed: true, assigned: next };
  } finally { lock.release(); }
}

/** "Mới" = đã ingest (có meta.json) mà canh.json chưa gán mã nào (hợp đồng dữ liệu). `codes` = các mã đã gán (đọc cả dạng cũ). */
export function footageStatus(dir) {
  const hasMeta = existsSync(join(dir, "meta.json"));
  const f = join(dir, "canh.json");
  const hasCanh = existsSync(f);
  let assigned = null;
  let corrupt = false;
  if (hasCanh) {
    try { assigned = JSON.parse(readFileSync(f, "utf8")).assigned ?? null; } catch { corrupt = true; }
  }
  const entries = assignedEntries(assigned);
  const codes = (entries ?? []).map((e) => e.code);
  // sai dạng nhưng có giá trị: không coi là mới (không để Phân cảnh gán đè)
  const isNew = hasMeta && !corrupt && codes.length === 0 && (entries !== null || assigned === null);
  return { dir, name: basename(dir), hasMeta, hasCanh, assigned, codes, isNew, ...(corrupt ? { corrupt: true } : {}) };
}

/** Trạng thái mọi thư mục con có meta.json của một thư mục _inbox, theo tên. */
export function listInbox(root) {
  return readdirSync(root).sort()
    .map((n) => join(root, n))
    .filter((p) => statSync(p).isDirectory() && existsSync(join(p, "meta.json")))
    .map(footageStatus);
}
