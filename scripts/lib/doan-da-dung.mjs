import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { acquireRunLock, writeResultAtomic } from "./result-file.mjs";

/**
 * Sổ đoạn nguồn đã dùng (A10): `<workDir>/_doan-da-dung.json` = [{inbox, start, end, code, use, cho_phep?, cho_phep_voi?}] (giây của
 * file gốc, ngoài Drive). Biên kịch ghi khi viết `scenes`, và kiểm trước khi chọn đoạn. Chỉ chồng **lời** bị chặn (cả hai phía `use`
 * audio/both): chồng lên lời của mã khác thì không dùng, trừ khi ghi chú của chủ kênh cho phép. Dùng lại hình (một phía `use: video`)
 * chỉ là cảnh báo (`canh_bao`, `loai: "hinh"`). `cho_phep_voi` = các mã được phép chồng với mục này (chồng có sẵn trước sổ, `--nap`;
 * hay ghi chú của chủ kênh). Bản cắt Facebook `<mã>-fb` tính là cùng mã với `<mã>`. Mục cũ không có `use` tính là lời.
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
    .map((s) => ({ inbox: s.inbox, start: r3(s.start), end: r3(s.end), code: maGoc(code), use: ["audio", "video", "both"].includes(s.use) ? s.use : "both" }));
}

const laLoi = (x) => (x.use ?? "both") !== "video";
const choPhepVoi = (x) => (Array.isArray(x.cho_phep_voi) ? x.cho_phep_voi.map(maGoc) : []);

/** Mọi chỗ chồng của `doan` với đoạn của MÃ KHÁC trong sổ (> 0,05 s, cùng inbox). Mỗi mục có `loai`: `loi` (cả hai là lời) hay
 * `hinh` (một phía chỉ dùng hình), và `da_cho_phep` khi cặp mã đã được phép (`cho_phep_voi` ở một trong hai phía). */
export function tatCaChong(so, code, doan) {
  const ma = maGoc(code);
  const cuaMa = so.filter((x) => maGoc(x.code) === ma);
  const out = [];
  for (const d of doan) for (const x of so) {
    if (maGoc(x.code) === ma || x.inbox !== d.inbox) continue;
    const ov = Math.min(d.end, x.end) - Math.max(d.start, x.start);
    if (!(ov > CHONG_TOI_THIEU)) continue;
    const ma2 = maGoc(x.code);
    const da = choPhepVoi(x).includes(ma) || choPhepVoi(d).includes(ma2) || cuaMa.some((y) => choPhepVoi(y).includes(ma2));
    out.push({ code, inbox: d.inbox, start: d.start, end: d.end, voi: { code: x.code, start: x.start, end: x.end }, chong: r3(ov),
      loai: laLoi(d) && laLoi(x) ? "loi" : "hinh", ...(da ? { da_cho_phep: true } : {}) });
  }
  return out;
}

/** Chỗ chồng **chặn**: chồng lời chưa được phép. */
export function chongLan(so, code, doan) {
  return tatCaChong(so, code, doan).filter((c) => c.loai === "loi" && !c.da_cho_phep).map(({ loai, ...c }) => c);
}
/** Chỗ chồng chỉ để báo: dùng lại hình (ưu tiên đoạn chưa dùng), hay chồng lời đã được phép. */
export const canhBao = (so, code, doan) => tatCaChong(so, code, doan).filter((c) => c.loai === "hinh" || c.da_cho_phep);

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
 * Ghi các đoạn của `clip` cho `code` vào sổ (thay mọi mục cũ của mã đó, giữ mã khác và giữ `cho_phep_voi` của mã đó). Chồng lời
 * chưa được phép mà không có `choPhep` (ghi chú của chủ kênh) → ném lỗi exitCode 3, không ghi gì, `chong` liệt kê chỗ chồng. Có
 * `choPhep` → ghi, mục chồng mang `cho_phep` và `cho_phep_voi`. Trả {ghi: số mục của mã, chong, canh_bao}.
 */
export function ghiDoan(workDir, clip, { code = clip?.code, choPhep } = {}) {
  if (!code) throw fail("Thiếu mã clip");
  const ma = maGoc(code);
  const doan = doanCuaClip(clip, ma);
  let chong = [], canh_bao = [];
  ghiSo(workDir, (so) => {
    chong = chongLan(so, ma, doan);
    canh_bao = canhBao(so, ma, doan);
    if (chong.length && !choPhep) throw fail(`Đoạn lời của ${ma} chồng lên lời đã dùng cho mã khác: ${chong.map((c) => `${c.inbox} ${c.start}–${c.end} (${c.voi.code} ${c.voi.start}–${c.voi.end})`).join("; ")}`, 3, { chong, canh_bao });
    const voiCu = [...new Set(so.filter((x) => maGoc(x.code) === ma).flatMap(choPhepVoi))];   // cặp đã được phép của mã này: giữ lại
    const moi = doan.map((d) => {
      const them = chong.filter((c) => c.inbox === d.inbox && c.start === d.start && c.end === d.end).map((c) => maGoc(c.voi.code));
      const voi = [...new Set([...voiCu, ...them])];
      return { ...d, ...(them.length ? { cho_phep: String(choPhep) } : {}), ...(voi.length ? { cho_phep_voi: voi } : {}) };
    });
    return [...so.filter((x) => maGoc(x.code) !== ma), ...moi].sort(sapXep);
  });
  return { ghi: doan.length, chong, canh_bao };
}

/**
 * Nạp sẵn sổ từ `clip.json` của mọi dự án trong `workDir` (thư mục con không bắt đầu bằng `_`, có clip.json có `scenes`). Mã lấy
 * từ `clip.json.goc ?? clip.json.code ?? tên thư mục`, bỏ đuôi `-fb`; đoạn trùng y hệt chỉ giữ một. Giữ các mục đã có trong sổ mà
 * dự án không còn (sổ không bao giờ quên đoạn đã dùng). Chồng lời có sẵn giữa các mã đã dựng (trước khi có sổ) được đánh dấu là được
 * phép ở cả hai phía (`cho_phep: true`, `cho_phep_voi`), để `--ghi` lại chính các mã đó không bị chặn. Trả {so, du_an:[tên], chong:[{…}]}.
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
  const chong = [];
  const so = ghiSo(workDir, (cu) => {
    const m = new Map();
    for (const x of cu) m.set(key(x), { ...x });
    for (const x of tu) m.set(key(x), m.has(key(x)) ? { ...m.get(key(x)), use: x.use } : { ...x });   // dự án là nguồn của `use`
    const all = [...m.values()];
    for (const a of all) for (const b of all) {
      if (maGoc(a.code) >= maGoc(b.code) || a.inbox !== b.inbox || !laLoi(a) || !laLoi(b)) continue;
      const ov = Math.min(a.end, b.end) - Math.max(a.start, b.start);
      if (!(ov > CHONG_TOI_THIEU)) continue;
      chong.push({ code: maGoc(a.code), inbox: a.inbox, start: a.start, end: a.end, voi: { code: b.code, start: b.start, end: b.end }, chong: r3(ov) });
      for (const [x, y] of [[a, b], [b, a]]) { x.cho_phep ??= true; x.cho_phep_voi = [...new Set([...choPhepVoi(x), maGoc(y.code)])]; }
    }
    return all.sort(sapXep);
  });
  return { so, du_an, chong };
}
