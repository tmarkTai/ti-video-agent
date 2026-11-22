import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { acquireRunLock, writeResultAtomic } from "./result-file.mjs";

/**
 * Sổ đoạn nguồn đã dùng (A10): `<workDir>/_doan-da-dung.json` = [{inbox, start, end, code, cho_phep?}] (giây của file gốc, ngoài Drive).
 * Biên kịch ghi khi viết `scenes`, và kiểm trước khi chọn đoạn: đoạn chồng lên đoạn của mã khác thì không dùng, trừ khi ghi chú của
 * chủ kênh cho phép (`cho_phep`). Bản cắt Facebook `<mã>-fb` tính là cùng mã với `<mã>`.
 */
export const SO_FILE = "_doan-da-dung.json";
/** Hai đoạn cùng inbox chồng nhau quá chừng này giây mới tính là dùng lại. */
export const CHONG_TOI_THIEU = 0.05;
const r3 = (x) => Math.round(x * 1000) / 1000;
const fail = (m, exitCode = 1, extra = {}) => Object.assign(new Error(m), { exitCode, ...extra });

/** Mã gốc của một mã dự án: "2611-01-fb" → "2611-01". */
export const maGoc = (code) => String(code ?? "").replace(/-fb$/, "");

export function docSo(workDir) {
  const f = join(workDir, SO_FILE);
  if (!existsSync(f)) return [];
  let j;
  try { j = JSON.parse(readFileSync(f, "utf8")); } catch (e) { throw fail(`${f} không đọc được: ${e.message}`); }
  if (!Array.isArray(j)) throw fail(`${f} phải là mảng [{inbox,start,end,code}]`);
  return j;
}

/** Các đoạn của một clip.json: mỗi cảnh {inbox, start, end} → {inbox, start, end, code}. */
export function doanCuaClip(clip, code = clip?.code) {
  return (clip?.scenes ?? [])
    .filter((s) => s && typeof s.inbox === "string" && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
    .map((s) => ({ inbox: s.inbox, start: r3(s.start), end: r3(s.end), code: maGoc(code) }));
}

/** Các đoạn trong `doan` chồng lên đoạn của MÃ KHÁC trong sổ (chồng > 0,05 s; mục có `cho_phep` vẫn được liệt kê, kèm lý do). */
export function chongLan(so, code, doan) {
  const ma = maGoc(code);
  const out = [];
  for (const d of doan) for (const x of so) {
    if (maGoc(x.code) === ma || x.inbox !== d.inbox) continue;
    const ov = Math.min(d.end, x.end) - Math.max(d.start, x.start);
    if (ov > CHONG_TOI_THIEU) out.push({ code, inbox: d.inbox, start: d.start, end: d.end, voi: { code: x.code, start: x.start, end: x.end }, chong: r3(ov) });
  }
  return out;
}

function ghiSo(workDir, fn) {
  const f = join(workDir, SO_FILE);
  let lock;
  try { lock = acquireRunLock(f); } catch (e) { throw fail(e.busy ? `Đang có lần chạy khác sửa ${f}` : `Không lấy được khoá cho ${f}: ${e.message}`, 3); }
  try {
    const next = fn(docSo(workDir));
    writeResultAtomic(f, next);
    return next;
  } finally { lock.release(); }
}

const sapXep = (a, b) => a.inbox.localeCompare(b.inbox) || a.start - b.start || String(a.code).localeCompare(String(b.code));

/**
 * Ghi các đoạn của `clip` cho `code` vào sổ (thay mọi mục cũ của mã đó, giữ mã khác). Chồng lên đoạn của mã khác mà không có
 * `choPhep` (ghi chú của chủ kênh) → ném lỗi exitCode 3, không ghi gì, `chong` liệt kê chỗ chồng. Có `choPhep` → ghi, các mục chồng
 * mang `cho_phep`. Trả {ghi: số mục của mã, chong}.
 */
export function ghiDoan(workDir, clip, { code = clip?.code, choPhep } = {}) {
  if (!code) throw fail("Thiếu mã clip");
  const ma = maGoc(code);
  const doan = doanCuaClip(clip, ma);
  let chong = [];
  ghiSo(workDir, (so) => {
    chong = chongLan(so, ma, doan);
    if (chong.length && !choPhep) throw fail(`Đoạn của ${ma} chồng lên đoạn đã dùng cho mã khác: ${chong.map((c) => `${c.inbox} ${c.start}–${c.end} (${c.voi.code} ${c.voi.start}–${c.voi.end})`).join("; ")}`, 3, { chong });
    const chongKey = new Set(chong.map((c) => `${c.inbox}|${c.start}|${c.end}`));
    const moi = doan.map((d) => (chongKey.has(`${d.inbox}|${d.start}|${d.end}`) ? { ...d, cho_phep: String(choPhep) } : d));
    return [...so.filter((x) => maGoc(x.code) !== ma), ...moi].sort(sapXep);
  });
  return { ghi: doan.length, chong };
}

/**
 * Nạp sẵn sổ từ `clip.json` của mọi dự án trong `workDir` (thư mục con không bắt đầu bằng `_`, có clip.json có `scenes`). Mã lấy
 * từ `clip.json.goc ?? clip.json.code ?? tên thư mục`, bỏ đuôi `-fb`; đoạn trùng y hệt chỉ giữ một. Giữ các mục đã có trong sổ mà
 * dự án không còn (sổ không bao giờ quên đoạn đã dùng). Trả {so, du_an:[tên], chong:[{…}] (chồng giữa các mã có sẵn, để báo)}.
 */
export function napTuDuAn(workDir) {
  const du_an = [];
  const tu = [];
  for (const n of readdirSync(workDir).sort()) {
    if (n.startsWith("_") || n.startsWith(".")) continue;
    const f = join(workDir, n, "clip.json");
    if (!statSync(join(workDir, n)).isDirectory() || !existsSync(f)) continue;
    let clip;
    try { clip = JSON.parse(readFileSync(f, "utf8")); } catch { continue; }
    const d = doanCuaClip(clip, clip.goc ?? clip.code ?? n);
    if (!d.length) continue;
    du_an.push(n);
    tu.push(...d);
  }
  const key = (x) => `${x.inbox}|${x.start}|${x.end}|${maGoc(x.code)}`;
  const so = ghiSo(workDir, (cu) => {
    const m = new Map();
    for (const x of [...cu, ...tu]) if (!m.has(key(x))) m.set(key(x), x);
    return [...m.values()].sort(sapXep);
  });
  const chong = [];
  for (const ma of [...new Set(so.map((x) => maGoc(x.code)))]) chong.push(...chongLan(so.filter((x) => maGoc(x.code) !== ma), ma, so.filter((x) => maGoc(x.code) === ma)).filter((c) => maGoc(c.voi.code) > ma));
  return { so, du_an, chong };
}
