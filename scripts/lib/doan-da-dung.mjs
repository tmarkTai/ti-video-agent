import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { acquireRunLock, writeResultAtomic } from "./result-file.mjs";

/**
 * Sổ đoạn nguồn đã dùng (A10): `<workDir>/_doan-da-dung.json` = [{inbox, start, end, code, use, cho_phep?, cho_phep_doan?}] (giây của
 * file gốc, ngoài Drive). Biên kịch ghi khi viết `scenes`, và kiểm trước khi chọn đoạn. Chỉ chồng **lời** bị chặn (cả hai phía `use`
 * audio/both): chồng lên lời của mã khác thì không dùng, trừ khi ghi chú của chủ kênh cho phép. Dùng lại hình (một phía `use: video`)
 * chỉ là cảnh báo (`canh_bao`, `loai: "hinh"`). Giấy phép chồng theo **đoạn**, không theo cặp mã: `cho_phep_doan` = [{code, start,
 * end}] = khoảng chồng (giây của cùng inbox) mà mục này được phép chồng với lời của mã `code` (chồng có sẵn giữa các clip đã dựng
 * trước sổ, `--nap`; hay ghi chú của chủ kênh `--cho-phep`). Một chỗ chồng chỉ được phép khi nó nằm trong một khoảng như vậy (lệch
 * ≤ 0,05 s); đoạn lời khác của cùng mã kia vẫn bị chặn. Bản cắt Facebook `<mã>-fb` tính là cùng mã với `<mã>`. Mục cũ không có `use`
 * tính là lời; `cho_phep_voi` kiểu cũ (chỉ tên mã) không còn được tính là giấy phép.
 */
export const SO_FILE = "_doan-da-dung.json";
/** Hai đoạn cùng inbox chồng nhau quá chừng này giây mới tính là dùng lại. */
export const CHONG_TOI_THIEU = 0.05;
const r3 = (x) => Math.round(x * 1000) / 1000;
const fail = (m, exitCode = 1, extra = {}) => Object.assign(new Error(m), { exitCode, ...extra });

/** Mã gốc của một mã dự án: "0911-01-fb" → "0911-01". */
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
const phepDoan = (x) => (Array.isArray(x.cho_phep_doan) ? x.cho_phep_doan.filter((p) => p && Number.isFinite(p.start) && Number.isFinite(p.end)) : []);
/** Khoảng [s,e] nằm trong một giấy phép của mục `x` dành cho mã `ma2`. */
const trongPhep = (x, ma2, s, e) => phepDoan(x).some((p) => maGoc(p.code) === ma2 && s >= p.start - CHONG_TOI_THIEU && e <= p.end + CHONG_TOI_THIEU);
const themPhep = (x, code, s, e) => {
  const cu = phepDoan(x);
  if (!cu.some((p) => maGoc(p.code) === maGoc(code) && p.start === s && p.end === e)) x.cho_phep_doan = [...cu, { code: maGoc(code), start: s, end: e }];
};

/** Mọi chỗ chồng của `doan` với đoạn của MÃ KHÁC trong sổ (> 0,05 s, cùng inbox). Mỗi mục có `loai`: `loi` (cả hai là lời) hay
 * `hinh` (một phía chỉ dùng hình), `khoang` [s, e] = phần chồng, và `da_cho_phep` khi phần chồng nằm trong giấy phép theo đoạn:
 * của chính mục kia (dành cho mã này), hay của một mục cũ cùng inbox của mã này (dành cho mã kia). */
export function tatCaChong(so, code, doan) {
  const ma = maGoc(code);
  const cuaMa = so.filter((x) => maGoc(x.code) === ma);
  const out = [];
  for (const d of doan) for (const x of so) {
    if (maGoc(x.code) === ma || x.inbox !== d.inbox) continue;
    const s0 = r3(Math.max(d.start, x.start)), e0 = r3(Math.min(d.end, x.end));
    const ov = e0 - s0;
    if (!(ov > CHONG_TOI_THIEU)) continue;
    const ma2 = maGoc(x.code);
    const da = trongPhep(x, ma, s0, e0) || trongPhep(d, ma2, s0, e0) || cuaMa.some((y) => y.inbox === d.inbox && trongPhep(y, ma2, s0, e0));
    out.push({ code, inbox: d.inbox, start: d.start, end: d.end, voi: { code: x.code, start: x.start, end: x.end }, chong: r3(ov), khoang: [s0, e0],
      loai: laLoi(d) && laLoi(x) ? "loi" : "hinh", ...(da ? { da_cho_phep: true } : {}) });
  }
  return out;
}

/** Chỗ chồng **chặn**: chồng lời chưa được phép. */
export function chongLan(so, code, doan) {
  return tatCaChong(so, code, doan).filter((c) => c.loai === "loi" && !c.da_cho_phep).map(({ loai, khoang, ...c }) => c);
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
 * Ghi các đoạn của `clip` cho `code` vào sổ (thay mọi mục cũ của mã đó, giữ mã khác). Chồng lời chưa được phép mà không có `choPhep`
 * (ghi chú của chủ kênh) → ném lỗi exitCode 3, không ghi gì, `chong` liệt kê chỗ chồng. Có `choPhep` → ghi; giấy phép chỉ là đúng
 * khoảng chồng đó, gắn ở cả hai phía (`cho_phep_doan`), mục chồng của mã này mang `cho_phep` = ghi chú. Mục mới giữ các giấy phép
 * cũ còn dùng tới (phần chồng được phép thật sự có). Trả {ghi: số mục của mã, chong, canh_bao}.
 */
export function ghiDoan(workDir, clip, { code = clip?.code, choPhep } = {}) {
  if (!code) throw fail("Thiếu mã clip");
  const ma = maGoc(code);
  const doan = doanCuaClip(clip, ma);
  let chong = [], canh_bao = [];
  ghiSo(workDir, (so) => {
    const tat = tatCaChong(so, ma, doan);
    chong = tat.filter((c) => c.loai === "loi" && !c.da_cho_phep).map(({ loai, khoang, ...c }) => c);
    canh_bao = tat.filter((c) => c.loai === "hinh" || c.da_cho_phep);
    if (chong.length && !choPhep) throw fail(`Đoạn lời của ${ma} chồng lên lời đã dùng cho mã khác: ${chong.map((c) => `${c.inbox} ${c.start}–${c.end} (${c.voi.code} ${c.voi.start}–${c.voi.end})`).join("; ")}`, 3, { chong, canh_bao });
    const khac = so.filter((x) => maGoc(x.code) !== ma).map((x) => ({ ...x }));
    const moi = doan.map((d) => ({ ...d }));
    for (const c of tat) {
      if (c.loai !== "loi") continue;
      const d = moi.find((m) => m.inbox === c.inbox && m.start === c.start && m.end === c.end);
      const x = khac.find((k) => k.inbox === c.inbox && k.start === c.voi.start && k.end === c.voi.end && k.code === c.voi.code);
      const [s0, e0] = c.khoang;
      themPhep(d, c.voi.code, s0, e0);
      if (x) themPhep(x, ma, s0, e0);
      if (!c.da_cho_phep) d.cho_phep = String(choPhep);
      else d.cho_phep ??= true;
    }
    return [...khac, ...moi].sort(sapXep);
  });
  return { ghi: doan.length, chong, canh_bao };
}

/** Dự án đã dựng: có `renders/nhap.json` hay `renders/cuoi.json` (bản cắt Facebook chỉ có `cuoi`). */
export const daDung = (dir) => existsSync(join(dir, "renders", "nhap.json")) || existsSync(join(dir, "renders", "cuoi.json"));

/**
 * Nạp sẵn sổ từ `clip.json` của các dự án **đã dựng** trong `workDir` (thư mục con không bắt đầu bằng `_`, có clip.json có `scenes`,
 * và `daDung`). Dự án chưa dựng (clip đang viết) không được nạp, chỉ liệt kê trong `chua_dung`: nó tự `--ghi` và bị kiểm như clip mới.
 * `tru` = các mã loại hẳn khỏi lần nạp (mã đang viết, kể cả khi đã có bản dựng cũ). Mã lấy từ `clip.json.goc ?? clip.json.code ?? tên
 * thư mục`, bỏ đuôi `-fb`; đoạn trùng y hệt chỉ giữ một. Giữ các mục đã có trong sổ mà dự án không còn (sổ không quên đoạn đã dùng).
 * Chồng lời có sẵn giữa các mã đã dựng được đánh dấu được phép theo đúng khoảng chồng ở cả hai phía (`cho_phep: true`,
 * `cho_phep_doan`), để `--ghi` lại chính các mã đó không bị chặn. Trả {so, du_an:[tên], chua_dung:[tên], chong:[{…}]}.
 */
export function napTuDuAn(workDir, { tru = [] } = {}) {
  const loai = new Set((Array.isArray(tru) ? tru : [tru]).filter(Boolean).map(maGoc));
  const du_an = [], chua_dung = [];
  const tu = [];
  for (const n of readdirSync(workDir).sort()) {
    if (n.startsWith("_") || n.startsWith(".")) continue;
    const f = join(workDir, n, "clip.json");
    if (!statSync(join(workDir, n)).isDirectory() || !existsSync(f)) continue;
    let clip;
    try { clip = JSON.parse(readFileSync(f, "utf8")); } catch { continue; }
    const ma = maGoc(clip.goc ?? clip.code ?? n);
    if (loai.has(ma)) continue;
    const d = doanCuaClip(clip, ma);
    if (!d.length) continue;
    if (!daDung(join(workDir, n))) { chua_dung.push(n); continue; }
    du_an.push(n);
    tu.push(...d);
  }
  const key = (x) => `${x.inbox}|${x.start}|${x.end}|${maGoc(x.code)}`;
  const chong = [];
  const so = ghiSo(workDir, (cu) => {
    const m = new Map();
    for (const x of cu) if (!loai.has(maGoc(x.code))) m.set(key(x), { ...x });
    for (const x of tu) m.set(key(x), m.has(key(x)) ? { ...m.get(key(x)), use: x.use } : { ...x });   // dự án là nguồn của `use`
    const tuDuAn = new Set(tu.map(key));
    const all = [...m.values()];
    for (const a of all) for (const b of all) {
      if (maGoc(a.code) >= maGoc(b.code) || a.inbox !== b.inbox || !laLoi(a) || !laLoi(b)) continue;
      if (!tuDuAn.has(key(a)) || !tuDuAn.has(key(b))) continue;   // chỉ chồng giữa hai dự án đã dựng mới là "có sẵn"
      const s0 = r3(Math.max(a.start, b.start)), e0 = r3(Math.min(a.end, b.end));
      if (!(e0 - s0 > CHONG_TOI_THIEU)) continue;
      chong.push({ code: maGoc(a.code), inbox: a.inbox, start: a.start, end: a.end, voi: { code: b.code, start: b.start, end: b.end }, chong: r3(e0 - s0) });
      for (const [x, y] of [[a, b], [b, a]]) { x.cho_phep ??= true; themPhep(x, y.code, s0, e0); }
    }
    return all.sort(sapXep);
  });
  return { so, du_an, chua_dung, chong };
}
