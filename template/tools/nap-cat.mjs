#!/usr/bin/env node
// Dựng index.html từ danh sách cắt data/cat.json (+ nhận diện kênh data/kenh.json).
//
//   node tools/nap-cat.mjs                       (đọc data/cat.json, data/kenh.json)
//   node tools/nap-cat.mjs duong/dan/cat.json     (file cắt khác)
//   node tools/nap-cat.mjs --kenh data/kenh.json  (file kênh khác)
//   node tools/nap-cat.mjs --kiem                 (chỉ kiểm dữ liệu, không ghi)
//   node tools/nap-cat.mjs --repo <thư mục repo>  (dự án là bản sao ngoài repo, có cover: cần bộ quét từ cấm;
//                                                   hoặc đặt biến môi trường VIDEO_AGENT_REPO)
//
// Ghi đè các khối giữa <!-- CAT:BAT-DAU x --> … <!-- CAT:KET-THUC x --> trong index.html
// và data-duration của #root. Chạy hai lần cho cùng kết quả. Dữ liệu sai → thoát mã 2, không ghi gì.
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { REPO_HELP, breakTitle, loadScanner, scanTitle, validateCover } from "./bia-chu.mjs";
import { POSE_NAMES, POSE_TEN, POSE_TOP, PROPS, PROP_NAMES } from "./hinh-nguoi-que.mjs";

export const W = 1080;
export const H = 1920;
export const POSES = POSE_NAMES;
export const SIDES = ["left", "right", "center"];
export const COVER_KINDS = ["hinh", "dau"];
export const TRACK = { video: 0, cover: 1, card: 2, stickman: 3, captions: 4, scene: 5, thumb: 6, progress: 7, voice: 10, music: 11, sfx: 12 };
// thẻ tiêu đề mở clip: mặc định 2.8 s (nghiên cứu kênh: 2.5–3 s) khi title.end bỏ trống
export const TITLE_DEFAULT_SECONDS = 2.8;
// ảnh bìa làm khung đầu: đúng một khung ở 30 fps (render 60 fps thì thành 2 khung)
export const COVER_FRAME_SECONDS = 1 / 30;
export const COVER_BG = "media/bia-nen.jpg";
export const titleEnd = (t) => (t && isNum(t.end) ? t.end : t && isNum(t.start) ? t.start + TITLE_DEFAULT_SECONDS : t && t.end);
export const SCENE_BG = ["nen", "video"];
export const FIGURE_ENTER = ["none", "walk_in", "pop", "fade"];
export const PROP_ENTER = ["draw", "pop", "fade", "none"];
export const PROP_LEAVE = ["fade", "ghost"];
export const TRANSITIONS = ["cut", "gat"];
/** Vùng chữ lớn của cảnh người que (px). */
export const BIG_TEXT_ZONE = { x0: 120, y0: 300, x1: 888, y1: 620 };
const SIDE_X = { left: 330, center: 540, right: 750 };

/** Chiến lược 24/11/2026: khoảng tối đa không đổi hình (s), độ dài nên dùng, chữ dòng tiến độ. */
export const NHIP_TOI_DA = 2.5;
export const DO_DAI_NEN = [40, 60];
export const TIEN_DO_MAX_CHARS = 48;

/**
 * Các khoảng dài hơn NHIP_TOI_DA giây không có mốc đổi hình, tính từ 0 tới thẻ kết (hay duration).
 * Mốc = đầu mỗi video[], scenes[], punchIn[], stickman[], và lúc hiện của từng đồ vật trong cảnh người que.
 */
/** Chữ dòng tiến độ của cat.json (null khi không có). */
export const tienDoText = (cut) => (cut && cut.tien_do && typeof cut.tien_do.text === "string" && cut.tien_do.text.trim() ? cut.tien_do.text.trim() : null);

export function nhipHinh(cut) {
  if (!cut || typeof cut !== "object") return [];
  const end = cut.endcard && isNum(cut.endcard.start) ? cut.endcard.start : cut.duration;
  if (!isNum(end) || end <= 0) return [];
  const moc = [0, end];
  for (const v of Array.isArray(cut.video) ? cut.video : []) if (v && isNum(v.at)) moc.push(v.at);
  for (const x of [...(Array.isArray(cut.punchIn) ? cut.punchIn : []), ...(Array.isArray(cut.stickman) ? cut.stickman : [])]) if (x && isNum(x.start)) moc.push(x.start);
  for (const sc of Array.isArray(cut.scenes) ? cut.scenes : []) {
    if (!sc || !isNum(sc.start)) continue;
    moc.push(sc.start);
    const len = isNum(sc.end) ? sc.end - sc.start : 0;
    (Array.isArray(sc.props) ? sc.props : []).forEach((p, i) => { if (p) moc.push(sc.start + propSpan(p, i, len)[0]); });
  }
  const t = [...new Set(moc.filter((x) => x >= 0 && x <= end))].sort((a, b) => a - b);
  const out = [];
  for (let k = 1; k < t.length; k++) if (t[k] - t[k - 1] > NHIP_TOI_DA + EPS) out.push({ start: t[k - 1], end: t[k] });
  return out;
}

/** Dải phụ đề (px) suy từ captions.day_phu_de / co_chu — giống compositions/captions.html. */
export function captionBand(cut) {
  const c = (cut && cut.captions) || {};
  const day = isNum(c.day_phu_de) ? c.day_phu_de : 692;
  const co = isNum(c.co_chu) ? c.co_chu : 76;
  return { x0: 120, x1: 780, y0: H - day - Math.round(co * 1.28 + 34), y1: H - day + 12 };
}

/** Kiểu hình của clip để chọn vị trí phụ đề đã duyệt: có cảnh quay → "canh", chỉ cảnh người que → "nguoi_que". */
export const clipKieu = (cut) => (cut && Array.isArray(cut.video) && cut.video.length ? "canh" : "nguoi_que");
const CAP_OK = (o) => o && typeof o === "object" && !Array.isArray(o) &&
  (o.day_phu_de == null || (isNum(o.day_phu_de) && o.day_phu_de >= 692 && o.day_phu_de <= 1400)) &&
  (o.co_chu == null || (isNum(o.co_chu) && o.co_chu >= 56 && o.co_chu <= 96)) && (isNum(o.day_phu_de) || isNum(o.co_chu));
/** kenh.json.captions có đúng dạng không: phẳng {day_phu_de, co_chu} (cũ) hoặc theo kiểu hình {canh: {…}, nguoi_que: {…}}. */
export function kenhCaptionsOk(c) {
  if (chuaDuyet(c)) return true;
  if (typeof c !== "object" || Array.isArray(c)) return false;
  if ("canh" in c || "nguoi_que" in c)
    return Object.entries(c).every(([k, v]) => (k === "canh" || k === "nguoi_que") && (chuaDuyet(v) || CAP_OK(v)));
  return CAP_OK(c);
}
/** Chưa duyệt: vắng, null hay {} (một kiểu hình chủ kênh chưa duyệt, hoặc cả captions). */
function chuaDuyet(v) {
  return v == null || (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0);
}
/**
 * Vị trí phụ đề chủ kênh đã duyệt cho clip này (kenh.json.captions), hoặc null khi chưa duyệt.
 * Dạng theo kiểu hình {canh, nguoi_que}: lấy mục đúng kiểu của clip. Dạng phẳng cũ: dùng cho mọi clip.
 */
export function approvedCaptions(kenh, cut) {
  const c = kenh && typeof kenh === "object" ? kenh.captions : null;
  if (!kenhCaptionsOk(c) || chuaDuyet(c)) return null;
  const kieu = clipKieu(cut);
  const pick = "canh" in c || "nguoi_que" in c ? c[kieu] : c;
  if (chuaDuyet(pick)) return null;
  return { kieu, day_phu_de: isNum(pick.day_phu_de) ? pick.day_phu_de : 692, co_chu: isNum(pick.co_chu) ? pick.co_chu : 76 };
}

/**
 * Bố cục một cảnh người que: mặt sàn, cỡ người que, hộp người que và hộp từng đồ vật (px).
 * Phụ đề ở nửa dưới (mặc định) → người que đứng ngay trên dải phụ đề; phụ đề đặt cao → người que
 * đứng dưới dải phụ đề. Có chữ lớn → người que tự thu nhỏ để nằm dưới vùng chữ lớn.
 */
export function sceneLayout(cut, sc) {
  const band = captionBand(cut);
  const f = (sc && sc.figure) || null;
  const low = band.y0 >= 960;
  const hasBig = !!(sc && sc.text && sc.text.big);
  const top = f && POSE_TOP[f.pose] != null ? POSE_TOP[f.pose] : 10;
  const floor = f && isNum(f.floor) ? f.floor : low ? band.y0 - 40 : 1640;
  let height = f && isNum(f.height) ? f.height : null;
  if (height == null) {
    const ceiling = hasBig ? BIG_TEXT_ZONE.y1 + 30 : low ? 200 : band.y1 + 30;
    height = Math.max(300, Math.min(900, Math.floor((600 * (floor - ceiling)) / (566 - top))));
  }
  const u = height / 600;
  const cx = SIDE_X[(f && f.side) || "center"] || 540;
  const figBox = f ? { x0: cx - 200 * u, x1: cx + 200 * u, y0: floor - (560 - top) * u, y1: floor + 6 * u } : null;
  // thân người que (đầu, mình, chân; không tính tay dang) — để xét đồ vật che người
  const coreBox = f ? { x0: cx - 80 * u, x1: cx + 80 * u, y0: floor - (560 - top) * u, y1: floor } : null;
  const propBoxes = ((sc && sc.props) || []).map((p) => {
    const def = PROPS[p && p.name];
    if (!def || !isNum(p.x) || !isNum(p.y)) return null;
    const k = (isNum(p.scale) ? p.scale : 1) * u;
    const [b0, b1, b2, b3] = def.box;
    const x0 = p.flip ? p.x - b2 * k : p.x + b0 * k;
    const x1 = p.flip ? p.x - b0 * k : p.x + b2 * k;
    return { x0, x1, y0: p.y + b1 * k, y1: p.y + b3 * k };
  });
  return { band, floor, height: Math.round(height), u, cx, figBox, coreBox, propBoxes, low };
}
// ---- thẻ tiêu đề (compositions/title.html): ước hộp chữ để kiểm đè người que, không cần trình duyệt ----
// Bề rộng ký tự của Be Vietnam Pro Black (phần nghìn em, đã tính giãn chữ −0,015 em của title.html),
// đo bằng Chrome của HyperFrames ở 90 px.
// Chữ có dấu tính như chữ gốc (lệch < 1 px), trừ ư / ơ có râu. Ký tự lạ tính 0,62 em.
const GLYPH = (() => {
  const m = {};
  const put = (chars, ws) => [...chars].forEach((c, i) => (m[c] = ws[i]));
  put("abcdefghijklmnopqrstuvwxyz", [663, 654, 616, 654, 610, 409, 655, 610, 302, 304, 613, 295, 883, 600, 648, 654, 663, 438, 532, 429, 588, 629, 916, 625, 591, 518]);
  put("ABCDEFGHIJKLMNOPQRSTUVWXYZ", [776, 718, 768, 751, 641, 636, 780, 733, 297, 493, 725, 641, 897, 745, 815, 687, 814, 726, 691, 695, 731, 766, 1086, 787, 739, 656]);
  put("0123456789", [701, 446, 658, 679, 711, 681, 698, 623, 675, 698]);
  put(" đĐưƯơƠ", [215, 684, 767, 655, 788, 672, 815]);
  put(".,?!:;'\"-–—…()%/&+", [315, 322, 638, 366, 353, 360, 236, 425, 591, 703, 854, 939, 448, 448, 870, 409, 763, 666]);
  return m;
})();
const glyphEm = (ch) => {
  if (GLYPH[ch] != null) return GLYPH[ch] / 1000;
  const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
  return (GLYPH[base] != null ? GLYPH[base] : 620) / 1000;
};
// số đo của title.html: chữ 90 px, dòng 1,22; mỗi từ là inline-block có đệm trên 0,08 em;
// cụm nhấn đệm 0,08/0,2/0,04 em + lề 0,04 em hai bên; nhãn 38 px × 1,3 + đệm 22 px, cách tiêu đề 34 px; viền chữ 7 px.
export const TITLE_BOX = { x0: 128, maxW: 652, y0: 300, fs: 90, lh: 1.22, tag: 38 * 1.3 + 22, gap: 34, stroke: 7 };
const wordPx = (w, fs = TITLE_BOX.fs) => [...w].reduce((n, ch) => n + glyphEm(ch) * fs, 0);

/**
 * Hộp chữ (px) của thẻ tiêu đề: { x0, y0, x1, y1, lines }. text = câu tiêu đề, highlight = cụm nhấn,
 * hasTag = có nhãn tập phía trên. Ngắt dòng như trình duyệt (từng từ là một khối, cụm nhấn là một khối
 * và tự xuống dòng bên trong khi rộng quá dòng). Lệch so với Chrome vài px.
 */
export function titleBox(text, highlight = "", hasTag = false) {
  const B = TITLE_BOX;
  const fs = B.fs;
  const line = fs * B.lh;
  const space = glyphEm(" ") * fs;
  let s = String(text || "").normalize("NFC");
  if (highlight && s.includes(highlight)) s = s.replace(highlight, () => `[${highlight}]`);
  const items = [];
  for (const part of s.split(/(\[[^\]]+\])/).filter(Boolean)) {
    if (part.startsWith("[")) items.push({ hl: true, words: part.slice(1, -1).split(/\s+/).filter(Boolean) });
    else part.split(/\s+/).filter(Boolean).forEach((w) => items.push({ hl: false, w: wordPx(w) }));
  }
  const pad = 0.4 * fs + 0.08 * fs; // đệm trái phải + lề của cụm nhấn
  const rows = []; // { w, h }
  let cur = null;
  const push = (w, h) => {
    if (cur && cur.w > 0 && cur.w + space + w <= B.maxW + 0.5) {
      cur.w += space + w;
      cur.h = Math.max(cur.h, h);
    } else rows.push((cur = { w, h }));
  };
  for (const it of items) {
    if (!it.hl) {
      push(it.w, line + 0.08 * fs);
      continue;
    }
    // cụm nhấn: chia dòng bên trong khối (bề rộng tối đa = dòng − đệm)
    const inner = [];
    for (const w of it.words.map((x) => wordPx(x))) {
      if (inner.length && inner[inner.length - 1] + space + w <= B.maxW - pad + 0.5) inner[inner.length - 1] += space + w;
      else inner.push(w);
    }
    const w = Math.min(B.maxW, Math.max(...inner) + pad);
    const h = inner.length * line + 0.12 * fs;
    if (inner.length > 1) rows.push((cur = { w: B.maxW, h }));
    else push(w, h);
  }
  const top = B.y0 + (hasTag ? B.tag + B.gap : 0);
  const height = rows.reduce((n, r) => n + r.h, 0);
  const width = rows.reduce((n, r) => Math.max(n, r.w), 0);
  return { x0: B.x0 - B.stroke, y0: top - B.stroke, x1: B.x0 + width + B.stroke, y1: top + height + B.stroke, lines: rows.length };
}

const hit = (a, b) => a && b && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** Hộp (px) của người que nhỏ đè cảnh quay — như compositions/stickman.html (đáy cách mép dưới 380 px). */
export function stickmanBox(s) {
  const cao = isNum(s.height) ? s.height : 300;
  const w = Math.round((cao * 400) / 600);
  const x0 = s.side === "right" ? W - 192 - w : s.side === "center" ? Math.round((W - w) / 2) : 120;
  return { x0, x1: x0 + w, y0: H - 380 - cao, y1: H - 380 };
}
const EPS = 1e-3;
// Màu kênh: khoá trong kenh.json → biến CSS (mặc định = bảng màu trong style.css)
export const COLOR_KEYS = { mau_nhan: "--mau-nhan", mau_chu: "--mau-chu", mau_nen: "--mau-nen", mau_tieu_de: "--mau-tieu-de" };
export const DEFAULT_COLORS = { mau_nhan: "#FFD23F", mau_chu: "#FFF8EA", mau_nen: "#15171C" };
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

/** Độ tương phản WCAG giữa hai màu #RRGGBB. */
export function contrast(a, b) {
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const l = c.map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const num = (n) => String(Math.round(Number(n) * 1000) / 1000);
const isNum = (n) => typeof n === "number" && Number.isFinite(n);
// JSON trong thuộc tính bọc nháy đơn: < > viết thành \u003c \u003e (JSON vẫn hợp lệ) nên chữ người dùng
// không bao giờ tạo ra được một dấu khối <!-- CAT:… --> hay thẻ HTML; & và ' thành thực thể.
export const attrJson = (o) =>
  JSON.stringify(o).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "&amp;").replace(/'/g, "&#39;");
// thuộc tính bọc nháy kép
export const escAttr = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "&#10;").replace(/\r/g, "&#13;");

/**
 * src có nằm NGOÀI thư mục dự án không: đường tuyệt đối, URL, "~", "../" ra ngoài, hay liên kết
 * (symlink) trỏ ra ngoài. root = thư mục dự án (bỏ trống thì chỉ kiểm theo chữ).
 */
export function srcOutside(p, root = null) {
  if (typeof p !== "string" || !p) return false;
  if (isAbsolute(p) || /^[a-z][a-z0-9+.-]*:/i.test(p) || p.startsWith("~") || p.startsWith("\\")) return true;
  const out = (base, abs) => {
    const r = relative(base, abs);
    return r === ".." || r.startsWith(".." + sep) || isAbsolute(r);
  };
  const base = root ? resolve(root) : resolve("/__du-an__");
  const abs = resolve(base, p);
  if (out(base, abs)) return true;
  if (root && existsSync(abs)) {
    try {
      if (out(realpathSync(base), realpathSync(abs))) return true;
    } catch {
      return true;
    }
  }
  return false;
}
const OUTSIDE_MSG = (where, p) => `${where}: src "${p}" nằm ngoài thư mục dự án (đường tuyệt đối, "../" hoặc liên kết trỏ ra ngoài) — chép file vào media/ rồi ghi "media/<tên file>".`;
// chữ trong kenh.json (nếu có) phải là chữ
export const KENH_TEXT_KEYS = ["ten_kenh", "loi_keu_goi", "dong_phu_endcard", "ten_nhan_vat", "nhan_tap"];
export const TITLE_MAX_CHARS = 120;
// tỉ lệ che nhau (phần giao / hộp nhỏ hơn): trên mức nhỏ → cảnh báo; quá nửa (cùng lớp) → lỗi
export const OVERLAP_WARN = 0.08;
export const OVERLAP_FAIL = 0.5;
// đồ vật được ló ra ngoài mép khung tối đa ngần này (px) — hộp đồ vật đã gồm nửa nét vẽ
export const EDGE_TOL = 4;
// hở hình trước thẻ kết tối đa (giây): cảnh cuối phải kéo tới endcard.start
export const ENDCARD_GAP_TOL = 0.05;
// đồ vật phủ cả khung (mưa) không tính chồng lấn
const OVERLAY_PROPS = new Set(["mua"]);
const BACK_PROPS = new Set(["ghe", "ban", "canh_cua", "den_duong", "nha", "cau_thang", "mua"]);
const propLayer = (p) => (p.layer === "back" || (p.layer !== "front" && BACK_PROPS.has(p.name)) ? "back" : "front");
// khoảng thời gian (giây trong cảnh) đồ vật được tính là có trên khung: từ lúc hiện tới giây leave.
// Sau giây leave đồ vật đang mờ đi (fade) hoặc chỉ còn bóng viền (ghost): không tính là đè đồ vật khác.
// leave trước lúc hiện (vd. leave.at = 0) → khoảng rỗng, không bao giờ tính.
const propSpan = (p, i, len) => {
  const enter = p.enter || "draw";
  const s = enter === "none" ? 0 : isNum(p.at) ? p.at : 0.3 + 0.2 * i;
  const e = p.leave && isNum(p.leave.at) ? p.leave.at : len;
  return [s, e];
};
const overlapRatio = (a, b) => {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const area = (r) => Math.max(1, (r.x1 - r.x0) * (r.y1 - r.y0));
  return (w * h) / Math.min(area(a), area(b));
};

/** Kiểm dữ liệu. Trả về { errors, warnings } (thông báo tiếng Việt). */
export function validateCut(cut, kenh = {}, opt = {}) {
  const exists = opt.exists || (() => true);
  const root = opt.root || null;
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);
  if (!cut || typeof cut !== "object") return { errors: ["cat.json phải là một object JSON."], warnings };
  const D = cut.duration;
  if (!isNum(D) || D <= 0 || D > 600) err("duration phải là số giây > 0 và ≤ 600.");
  const dur = isNum(D) ? D : 0;
  const range = (where, s, e) => {
    if (!isNum(s) || !isNum(e)) return err(`${where}: start/end phải là số.`), false;
    if (s < 0 || e <= s) return err(`${where}: cần 0 ≤ start < end (đang là ${s}–${e}).`), false;
    if (e > dur + EPS) return err(`${where}: end ${e} vượt quá độ dài clip ${dur}.`), false;
    return true;
  };
  const noOverlap = (where, items, s, e) => {
    const sorted = items.map((x, i) => ({ s: s(x), e: e(x), i })).sort((a, b) => a.s - b.s);
    for (let k = 1; k < sorted.length; k++) {
      if (sorted[k].s < sorted[k - 1].e - EPS) err(`${where}: đoạn #${sorted[k - 1].i + 1} và #${sorted[k].i + 1} chồng lên nhau.`);
    }
  };

  // thẻ tiêu đề: hộp chữ và lúc hiện — người que / đồ vật nằm dưới thẻ trong lúc đó là lỗi
  const T0 = cut.title;
  const TT =
    T0 && typeof T0 === "object" && typeof T0.text === "string" && isNum(T0.start) && isNum(titleEnd(T0))
      ? { s: T0.start, e: titleEnd(T0), box: titleBox(T0.text, typeof T0.highlight === "string" ? T0.highlight : "", !!(episodeLabel(kenh && typeof kenh === "object" ? kenh : {}, cut.tap) || tienDoText(cut))) }
      : null;
  const underTitle = (box) => `nằm dưới thẻ tiêu đề (chữ tới y ${Math.round(TT.box.y1)}, x ${Math.round(TT.box.x0)}–${Math.round(TT.box.x1)}) lúc ${num(TT.s)}–${num(TT.e)}s, hộp y ${Math.round(box.y0)}–${Math.round(box.y1)}`;

  // cảnh người que (cảnh "nen" tự phủ hình, không cần cảnh quay)
  const scenes = Array.isArray(cut.scenes) ? cut.scenes : cut.scenes == null ? [] : (err("scenes phải là mảng."), []);
  const nenRanges = [];
  scenes.forEach((sc, i) => {
    const w = `scenes #${i + 1}`;
    if (!sc || typeof sc !== "object") return err(`${w}: phải là object.`);
    if (!range(w, sc.start, sc.end)) return;
    const bg = sc.bg || "nen";
    if (!SCENE_BG.includes(bg)) err(`${w}: bg phải là "nen" hoặc "video".`);
    if (bg === "nen") nenRanges.push([sc.start, sc.end]);
    if (sc.transition != null && !TRANSITIONS.includes(sc.transition)) err(`${w}: transition phải là "cut" hoặc "gat".`);
    const f = sc.figure;
    if (f != null) {
      if (typeof f !== "object") err(`${w}: figure phải là object hoặc null.`);
      else {
        if (!POSES.includes(f.pose)) err(`${w}: figure.pose "${f.pose}" không có. Tư thế hợp lệ: ${POSES.join(", ")}.`);
        if (f.side != null && !SIDES.includes(f.side)) err(`${w}: figure.side phải là left, center hoặc right.`);
        if (f.height != null && (!isNum(f.height) || f.height < 300 || f.height > 1200)) err(`${w}: figure.height phải trong khoảng 300..1200.`);
        if (f.floor != null && (!isNum(f.floor) || f.floor < 600 || f.floor > 1900)) err(`${w}: figure.floor phải trong khoảng 600..1900.`);
        if (f.enter != null && !FIGURE_ENTER.includes(f.enter)) err(`${w}: figure.enter phải là một trong ${FIGURE_ENTER.join(", ")}.`);
      }
    }
    const props = Array.isArray(sc.props) ? sc.props : sc.props == null ? [] : (err(`${w}: props phải là mảng.`), []);
    const len = sc.end - sc.start;
    props.forEach((p, j) => {
      const pw = `${w} props #${j + 1}`;
      if (!p || !PROPS[p.name]) return err(`${pw}: đồ vật "${p && p.name}" không có. Đồ vật hợp lệ: ${PROP_NAMES.join(", ")}.`);
      if (!isNum(p.x) || !isNum(p.y)) err(`${pw}: x, y phải là số (px, điểm giữa đáy của đồ vật).`);
      if (p.scale != null && (!isNum(p.scale) || p.scale < 0.2 || p.scale > 3)) err(`${pw}: scale phải trong khoảng 0.2..3.`);
      if (p.enter != null && !PROP_ENTER.includes(p.enter)) err(`${pw}: enter phải là một trong ${PROP_ENTER.join(", ")}.`);
      if (p.at != null && (!isNum(p.at) || p.at < 0 || p.at >= len)) err(`${pw}: at phải trong khoảng 0..${num(len)} (giây tính từ đầu cảnh).`);
      if (p.layer != null && !["back", "front"].includes(p.layer)) err(`${pw}: layer phải là "back" hoặc "front".`);
      if (p.leave != null) {
        const l = p.leave;
        if (!l || !isNum(l.at) || l.at < 0 || l.at >= len) err(`${pw}: leave.at phải trong khoảng 0..${num(len)}.`);
        if (l && l.kind != null && !PROP_LEAVE.includes(l.kind)) err(`${pw}: leave.kind phải là "fade" hoặc "ghost".`);
      }
    });
    if (f && f.pose === "gai_dau" && props.some((p) => p && p.name === "dau_hoi"))
      err(`${w}: tư thế gai_dau đã có sẵn dấu hỏi trên đầu — thêm đồ vật dau_hoi thành hai dấu hỏi. Bỏ đồ vật dau_hoi hoặc đổi tư thế (nhin_len).`);
    if (sc.text != null) {
      const t = sc.text;
      if (typeof t !== "object" || typeof t.big !== "string" || !t.big.trim()) err(`${w}: text.big phải là chữ, không để trống.`);
      else {
        if (t.big.length > 60) err(`${w}: text.big dài quá 60 ký tự — chữ lớn chỉ nên là một câu ngắn.`);
        if (t.highlight && !t.big.includes(t.highlight)) warnings.push(`${w}: text.highlight "${t.highlight}" không có trong text.big — bỏ qua phần nhấn.`);
        if (!captionBand(cut).y0 || captionBand(cut).y0 < 960) err(`${w}: không dùng text.big khi phụ đề đặt cao (day_phu_de lớn) — hai lớp chữ sẽ chồng nhau.`);
      }
    }
    // bố cục: người que và đồ vật không được đè lên dải phụ đề / vùng chữ lớn
    if (errors.some((m) => m.startsWith(w + ":") || m.startsWith(w + " "))) return;
    const L = sceneLayout(cut, sc);
    if (hit(L.figBox, L.band)) err(`${w}: người que (y ${Math.round(L.figBox.y0)}–${Math.round(L.figBox.y1)}) đè lên dải phụ đề (y ${L.band.y0}–${L.band.y1}). Giảm figure.height hoặc bỏ figure.floor.`);
    if (sc.text && sc.text.big && hit(L.figBox, BIG_TEXT_ZONE)) err(`${w}: người que (đỉnh y ${Math.round(L.figBox.y0)}) đè lên vùng chữ lớn (y ${BIG_TEXT_ZONE.y0}–${BIG_TEXT_ZONE.y1}). Giảm figure.height.`);
    if (L.figBox && L.figBox.y0 < 150) warnings.push(`${w}: đầu người que lên tới y ${Math.round(L.figBox.y0)} — có thể bị thanh trên cùng của nền tảng che.`);
    // trong lúc thẻ tiêu đề còn hiện (giây trong cảnh)
    const tWin = TT && sc.start < TT.e - EPS && TT.s < sc.end - EPS ? [TT.s - sc.start, TT.e - sc.start] : null;
    if (tWin && hit(L.figBox, TT.box))
      err(`${w}: người que ${underTitle(L.figBox)} — thẻ tiêu đề sẽ đè người que. Để cảnh dưới thẻ trống (figure: null), cho cảnh người que bắt đầu từ title.end, hoặc hạ figure.floor / giảm figure.height.`);
    L.propBoxes.forEach((b, j) => {
      if (!b) return;
      if (tWin && hit(b, TT.box)) {
        const [ps, pe] = propSpan(props[j], j, len);
        if (Math.min(pe, tWin[1]) > Math.max(ps, tWin[0])) err(`${w} props #${j + 1} (${props[j].name}): ${underTitle(b)} — thẻ tiêu đề sẽ đè đồ vật. Cho đồ vật hiện sau title.end (at) hoặc dời xuống.`);
      }
      if (!OVERLAY_PROPS.has(props[j].name) && !(b.x1 < 0 || b.x0 > W || b.y1 < 0 || b.y0 > H)) {
        const over = [["trái", -b.x0], ["phải", b.x1 - W], ["trên", -b.y0], ["dưới", b.y1 - H]].filter(([, d]) => d > EDGE_TOL);
        if (over.length)
          err(`${w} props #${j + 1} (${props[j].name}): tràn mép ${over.map(([k, d]) => `${k} ${Math.round(d)} px`).join(", ")} (hộp x ${Math.round(b.x0)}–${Math.round(b.x1)}, y ${Math.round(b.y0)}–${Math.round(b.y1)}; khung 0–${W} × 0–${H}) — dời x/y hoặc giảm scale.`);
      }
      if (hit(b, L.band)) err(`${w} props #${j + 1} (${props[j].name}): đè lên dải phụ đề (y ${L.band.y0}–${L.band.y1}); hộp đồ vật y ${Math.round(b.y0)}–${Math.round(b.y1)}.`);
      if (sc.text && sc.text.big && hit(b, BIG_TEXT_ZONE)) err(`${w} props #${j + 1} (${props[j].name}): đè lên vùng chữ lớn (y ${BIG_TEXT_ZONE.y0}–${BIG_TEXT_ZONE.y1}).`);
      if (b.x1 < 0 || b.x0 > W || b.y1 < 0 || b.y0 > H) warnings.push(`${w} props #${j + 1} (${props[j].name}): nằm ngoài khung hình.`);
      if (OVERLAY_PROPS.has(props[j].name)) return;
      // đồ vật phía trước che người que (đồ vật phía sau như ghế, bàn nằm sau lưng là chủ ý)
      if (L.coreBox && propLayer(props[j]) === "front") {
        const r = overlapRatio(b, L.coreBox);
        if (r > OVERLAP_WARN) warnings.push(`${w} props #${j + 1} (${props[j].name}): đè lên người que (~${Math.round(r * 100)}% đồ vật) — dời x/y hoặc đặt layer "back".`);
      }
      for (let k = 0; k < j; k++) {
        const o = L.propBoxes[k];
        if (!o || OVERLAY_PROPS.has(props[k].name)) continue;
        // không cùng lúc trên khung (một cái đã mờ hẳn trước khi cái kia hiện) → không tính
        const [s1, e1] = propSpan(props[j], j, len);
        const [s2, e2] = propSpan(props[k], k, len);
        if (Math.min(e1, e2) <= Math.max(s1, s2)) continue;
        const r = overlapRatio(b, o);
        if (r > OVERLAP_FAIL && propLayer(props[j]) === propLayer(props[k]))
          err(`${w} props #${k + 1} (${props[k].name}) và #${j + 1} (${props[j].name}): che nhau ~${Math.round(r * 100)}% — dời một trong hai.`);
        else if (r > OVERLAP_WARN) warnings.push(`${w} props #${k + 1} (${props[k].name}) và #${j + 1} (${props[j].name}): đè lên nhau ~${Math.round(r * 100)}%.`);
      }
    });
  });
  noOverlap("scenes", scenes.filter((x) => x && isNum(x.start) && isNum(x.end)), (x) => x.start, (x) => x.end);
  const sm0 = Array.isArray(cut.stickman) ? cut.stickman : [];
  sm0.forEach((s, i) => {
    if (s && nenRanges.some(([a, b]) => s.start < b - EPS && a < s.end - EPS))
      warnings.push(`stickman #${i + 1}: trùng thời gian với một cảnh người que trên nền — sẽ có hai người que cùng lúc.`);
  });

  // cảnh quay
  const video = Array.isArray(cut.video) ? cut.video : cut.video == null ? [] : (err("video phải là mảng."), []);
  if (!video.length && !nenRanges.length) err("video: cần ít nhất một đoạn cảnh quay (hoặc các cảnh người que bg \"nen\").");
  else {
    video.forEach((v, i) => {
      const w = `video #${i + 1}`;
      if (!v || typeof v.src !== "string" || !v.src) return err(`${w}: thiếu src.`);
      if (srcOutside(v.src, root)) err(OUTSIDE_MSG(w, v.src));
      else if (!exists(v.src)) err(`${w}: không thấy file ${v.src}.`);
      if (!isNum(v.in) || !isNum(v.out) || !isNum(v.at)) return err(`${w}: in, out, at phải là số giây.`);
      if (v.in < 0 || v.out <= v.in) err(`${w}: cần 0 ≤ in < out (đang là ${v.in}–${v.out}).`);
      if (v.at < 0) err(`${w}: at phải ≥ 0.`);
      if (v.at + (v.out - v.in) > dur + EPS) err(`${w}: kết thúc ở ${num(v.at + v.out - v.in)}s, vượt quá độ dài clip ${dur}s.`);
    });
    if (!errors.some((m) => m.startsWith("video"))) {
      noOverlap("video", video, (v) => v.at, (v) => v.at + v.out - v.in);
      // mọi thời điểm 0..duration phải có hình: một đoạn cảnh quay HOẶC một cảnh người que bg "nen"
      const pieces = video.map((v) => [v.at, v.at + v.out - v.in]).concat(nenRanges).sort((a, b) => a[0] - b[0]);
      let t = 0;
      for (const [s, e] of pieces) {
        if (s > t + EPS) err(`video: hở từ ${num(t)}s tới ${num(s)}s — chỗ hở sẽ ra màn hình đen. Mỗi thời điểm 0..duration cần một đoạn cảnh quay hoặc một cảnh người que bg "nen" (cảnh chỉ có tiếng cũng cần một trong hai).`);
        t = Math.max(t, e);
      }
      if (t < dur - EPS) err(`video: hở từ ${num(t)}s tới ${num(dur)}s (hết clip) — chỗ hở sẽ ra màn hình đen. Kéo dài đoạn cuối, thêm đoạn hình hoặc một cảnh người que bg "nen".`);
      // trước thẻ kết: cảnh nền trống (không người que, không đồ vật, không chữ) không tính là có hình
      const ec = cut.endcard && isNum(cut.endcard.start) ? cut.endcard.start : null;
      if (ec != null) {
        const filled = scenes.filter((x) => x && (x.bg || "nen") === "nen" && isNum(x.start) && isNum(x.end) && (x.figure || (Array.isArray(x.props) && x.props.length) || (x.text && x.text.big)));
        const ends = video.map((v) => [v.at, v.at + v.out - v.in]).concat(filled.map((x) => [x.start, x.end])).filter(([s]) => s < ec - EPS).map(([, e]) => e);
        const last = ends.length ? Math.max(...ends) : null;
        if (last != null && ec - last > ENDCARD_GAP_TOL + EPS)
          err(`video: hở hình ${num(ec - last)}s trước thẻ kết (${num(last)}–${num(ec)}s chỉ có nền trống) — kéo đoạn cảnh quay hoặc cảnh người que cuối tới endcard.start ${num(ec)}s (thiếu cảnh quay thì thêm một cảnh người que).`);
      }
    }
  }

  // tiếng
  if (cut.voice != null) {
    if (typeof cut.voice !== "object" || typeof cut.voice.src !== "string") err("voice: phải là {\"src\": \"media/loi.wav\"} hoặc null.");
    else {
      if (cut.voice.start != null && (!isNum(cut.voice.start) || cut.voice.start < 0 || cut.voice.start >= dur)) err("voice.start phải là số trong khoảng 0..duration.");
      if (srcOutside(cut.voice.src, root)) err(OUTSIDE_MSG("voice", cut.voice.src));
      else if (!exists(cut.voice.src)) warnings.push(`voice: chưa có file ${cut.voice.src} — bỏ qua track lời.`);
    }
  } else warnings.push("voice: không có file lời — clip sẽ không có tiếng nói.");
  if (cut.music != null) {
    if (typeof cut.music !== "object" || typeof cut.music.src !== "string") err("music: phải là {\"src\": \"media/nhac.mp3\"} hoặc null.");
    else {
      if (cut.music.level_db != null && (!isNum(cut.music.level_db) || cut.music.level_db < -30 || cut.music.level_db > -12)) err("music.level_db phải trong khoảng -30..-12 (dB).");
      // tron: nhạc là stem đã trộn sẵn mức (scripts/am-thanh.mjs) → phát ở 0 dB, không được kèm level_db
      if (cut.music.tron != null && typeof cut.music.tron !== "boolean") err(`music.tron phải là true hoặc false, đang là ${JSON.stringify(cut.music.tron)}.`);
      else if (cut.music.tron === true && cut.music.level_db != null) err("music: có tron (nhạc đã trộn sẵn mức) thì không được có level_db — bỏ level_db.");
      if (srcOutside(cut.music.src, root)) err(OUTSIDE_MSG("music", cut.music.src));
      else if (!exists(cut.music.src)) warnings.push(`music: chưa có file ${cut.music.src} — bỏ qua nhạc nền.`);
    }
  }
  if (cut.sfx != null) {
    if (typeof cut.sfx !== "object" || typeof cut.sfx.src !== "string") err("sfx: phải là {\"src\": \"media/hieu-ung.wav\"} hoặc null.");
    else if (srcOutside(cut.sfx.src, root)) err(OUTSIDE_MSG("sfx", cut.sfx.src));
    else if (!exists(cut.sfx.src)) warnings.push(`sfx: chưa có file ${cut.sfx.src} — bỏ qua tiếng hiệu ứng.`);
  }
  if (kenh && typeof kenh === "object" && kenh.am_thanh && typeof kenh.am_thanh === "object" && kenh.am_thanh.duyet != null && kenh.am_thanh.duyet !== "" && cut.music && typeof cut.music === "object" && cut.music.tron !== true)
    warnings.push("kenh.json có am_thanh.duyet mà music chưa có tron — chạy scripts/am-thanh.mjs rồi ghi khối music/sfx nó in ra (ti-dung mục Nhạc).");

  // zoom
  const punch = Array.isArray(cut.punchIn) ? cut.punchIn : cut.punchIn == null ? [] : (err("punchIn phải là mảng."), []);
  punch.forEach((p, i) => {
    const w = `punchIn #${i + 1}`;
    if (!range(w, p && p.start, p && p.end)) return;
    if (!isNum(p.scale) || p.scale < 1 || p.scale > 2) err(`${w}: scale phải trong khoảng 1..2.`);
    if (!isNum(p.x) || p.x < 0 || p.x > W) err(`${w}: x phải trong khoảng 0..${W}.`);
    if (!isNum(p.y) || p.y < 0 || p.y > H) err(`${w}: y phải trong khoảng 0..${H}.`);
  });
  noOverlap("punchIn", punch.filter((p) => p && isNum(p.start) && isNum(p.end)), (p) => p.start, (p) => p.end);

  // khối che
  const covers = Array.isArray(cut.covers) ? cut.covers : cut.covers == null ? [] : (err("covers phải là mảng."), []);
  covers.forEach((c, i) => {
    const w = `covers #${i + 1}`;
    if (!range(w, c && c.start, c && c.end)) return;
    const b = c.box == null ? [0, 0, W, H] : c.box; // null = che cả khung
    if (!Array.isArray(b) || b.length !== 4 || !b.every(isNum)) return err(`${w}: box phải là [x, y, rộng, cao].`);
    const [x, y, bw, bh] = b;
    if (bw <= 0 || bh <= 0) err(`${w}: rộng và cao phải > 0.`);
    if (x < 0 || y < 0 || x + bw > W + EPS || y + bh > H + EPS) err(`${w}: box phải nằm trong khung 0..${W} × 0..${H}.`);
    if (!COVER_KINDS.includes(c.kind || "hinh")) err(`${w}: kind phải là "hinh" hoặc "dau".`);
    if (c.label != null && typeof c.label !== "string") err(`${w}: label phải là chữ (hoặc "" để trống).`);
  });
  // chủ kênh chốt 08/12/2026: không bao giờ dùng khối che; rủi ro nhìn thấy thì bỏ đoạn hình đó khỏi video[]
  if (covers.length) warnings.push(`covers: còn ${covers.length} khối che — quy định 08/12/2026 không dùng khối che: bỏ đoạn hình có rủi ro khỏi video[] (lấp cảnh khác) rồi để covers rỗng.`);

  // người que
  const sm = Array.isArray(cut.stickman) ? cut.stickman : cut.stickman == null ? [] : (err("stickman phải là mảng."), []);
  sm.forEach((s, i) => {
    const w = `stickman #${i + 1}`;
    if (!range(w, s && s.start, s && s.end)) return;
    if (!POSES.includes(s.pose)) err(`${w}: pose "${s.pose}" không có. Tư thế hợp lệ: ${POSES.join(", ")}.`);
    if (!SIDES.includes(s.side || "left")) err(`${w}: side phải là left, right hoặc center.`);
    if (s.height != null && (!isNum(s.height) || s.height < 200 || s.height > 900)) err(`${w}: height phải trong khoảng 200..900.`);
    if (TT && s.start < TT.e - EPS && TT.s < s.end - EPS && POSES.includes(s.pose)) {
      const b = stickmanBox(s);
      if (hit(b, TT.box)) err(`${w}: người que ${underTitle(b)} — thẻ tiêu đề sẽ đè người que. Cho người que hiện từ title.end hoặc giảm height.`);
    }
  });

  // thẻ
  if (cut.title != null) {
    const t = cut.title;
    if (range("title", t.start, titleEnd(t))) {
      if (typeof t.text !== "string" || !t.text.trim()) err("title.text không được trống.");
      else if (/[\[\]]/.test(t.text)) err("title.text không được chứa dấu [ ] (dùng title.highlight để nhấn).");
      else if (t.text.length > TITLE_MAX_CHARS) err(`title.text dài ${t.text.length} ký tự — tối đa ${TITLE_MAX_CHARS} (thẻ mở chỉ nên là một câu).`);
      else if (t.highlight != null && typeof t.highlight !== "string") err("title.highlight phải là chữ.");
      else if (t.highlight && !t.text.includes(t.highlight)) warnings.push(`title.highlight "${t.highlight}" không có trong câu tiêu đề — bỏ qua phần nhấn.`);
    }
  }
  if (cut.stat != null) {
    const s = cut.stat;
    if (range("stat", s.start, s.end)) {
      if (!isNum(s.value)) err("stat.value phải là số.");
      if (typeof s.source !== "string" || !s.source.trim()) err("stat.source bắt buộc: không có nguồn thì không làm thẻ số liệu.");
      if (s.decimals != null && ![0, 1, 2].includes(s.decimals)) err("stat.decimals phải là 0, 1 hoặc 2.");
      for (const k of ["unit", "label", "prefix"]) if (s[k] != null && typeof s[k] !== "string") err(`stat.${k} phải là chữ.`);
    }
  }
  if (cut.endcard != null) {
    const e = cut.endcard;
    if (!isNum(e.start) || e.start < 0 || e.start >= dur) err("endcard.start phải nằm trong 0..duration.");
    else if (dur - e.start < 2) warnings.push("endcard: thẻ kết ngắn hơn 2 giây — khó đọc.");
  }
  if (cut.captions != null) {
    const c = cut.captions;
    if (c.day_phu_de != null && (!isNum(c.day_phu_de) || c.day_phu_de < 692 || c.day_phu_de > 1400)) err("captions.day_phu_de phải trong khoảng 692..1400.");
    if (c.co_chu != null && (!isNum(c.co_chu) || c.co_chu < 56 || c.co_chu > 96)) err("captions.co_chu phải trong khoảng 56..96.");
  }
  if (cut.tien_do != null) {
    const td = cut.tien_do;
    if (typeof td !== "object" || Array.isArray(td) || typeof td.text !== "string" || !td.text.trim()) err("tien_do phải là {text, cuoi?} với text không trống.");
    else {
      if (td.text.length > TIEN_DO_MAX_CHARS) err(`tien_do.text dài ${td.text.length} ký tự — tối đa ${TIEN_DO_MAX_CHARS}.`);
      if (td.cuoi != null && typeof td.cuoi !== "boolean") err("tien_do.cuoi phải là true hoặc false.");
      if (opt.scanText) {
        const hits = scanTitle(opt.scanText, td.text, [...((kenh && kenh.tu_cam) || []), ...(opt.bannedTerms || [])]);
        if (typeof opt.scanSensitive === "function") hits.push(...opt.scanSensitive(td.text));
        if (hits.length) err(`tien_do.text có cụm cấm: ${hits.join(", ")} — sửa dòng trong tab Tiến độ nghề hay mau_tien_do.`);
      }
    }
  }
  for (const g of nhipHinh(cut)) warnings.push(`nhịp hình: ${num(g.end - g.start)} s không đổi hình (${num(g.start)}–${num(g.end)} s) — thêm cutaway, punchIn, đổi tư thế hay đồ vật (tối đa ${NHIP_TOI_DA} s).`);
  if (dur > 0 && (dur < DO_DAI_NEN[0] || dur > DO_DAI_NEN[1])) warnings.push(`độ dài ${num(dur)} s nằm ngoài ${DO_DAI_NEN[0]}–${DO_DAI_NEN[1]} s nên dùng (clip mốc tối đa 80 s).`);
  if (cut.tap != null && !(isNum(cut.tap) || typeof cut.tap === "string")) err("tap phải là số hoặc chữ.");
  // ảnh bìa
  if (cut.cover != null) {
    const c = cut.cover;
    if (typeof c !== "object" || Array.isArray(c)) err("cover phải là object {title, kieu, pose?, prop?, still?, asFirstFrame?}.");
    else {
      const cv = validateCover({ ...c, tap: cut.tap }, { scanText: opt.scanText || null, banned: (kenh && kenh.tu_cam) || [] });
      cv.errors.forEach((m) => err("cover." + m));
      cv.warnings.forEach((m) => warnings.push("cover: " + m));
      const kieu = c.kieu || "toi";
      if (c.still != null && (kieu === "toi" || kieu === "canh")) {
        const src = typeof c.still === "string" ? c.still : c.still && c.still.src;
        if (typeof src === "string" && src && srcOutside(src, root)) err(OUTSIDE_MSG("cover.still", src));
        else if (typeof src === "string" && src && !exists(src)) err(`cover.still: không thấy file ${src}.`);
      }
      if (kieu === "nen" && Array.isArray(cut.video) && cut.video.length) warnings.push("cover: kiểu nen chỉ dành cho clip không có cảnh quay — clip này có cảnh quay, nên dùng toi hoặc canh.");
      if (c.asFirstFrame != null && typeof c.asFirstFrame !== "boolean") err("cover.asFirstFrame phải là true hoặc false.");
      if (c.asFirstFrame === true) {
        if (kieu !== "nen" && !exists(COVER_BG)) err(`cover.asFirstFrame: chưa có ${COVER_BG} — chạy \`node tools/tao-bia.mjs --cat data/cat.json --out bia.jpg\` trước (công cụ ghi ảnh nền đã làm tối).`);
        if (cut.voice && cut.voice.start) warnings.push("cover.asFirstFrame: lời nên bắt đầu từ 0 s (voice.start đang khác 0).");
      }
    }
  }
  if (kenh && typeof kenh !== "object") err("kenh.json phải là một object JSON.");
  else if (kenh) {
    for (const k of KENH_TEXT_KEYS) if (kenh[k] != null && typeof kenh[k] !== "string") err(`kenh.json: ${k} phải là chữ, đang là ${JSON.stringify(kenh[k])}.`);
    if (kenh.nguoi_que != null && typeof kenh.nguoi_que !== "boolean") err("kenh.json: nguoi_que phải là true hoặc false (false = kênh thấy mặt, không dùng người que).");
    if (kenh.nguoi_que === false) {
      if (Array.isArray(cut.stickman) && cut.stickman.length) err("stickman: kênh thấy mặt (kenh.json nguoi_que: false) không dùng người que — bỏ stickman[].");
      (Array.isArray(cut.scenes) ? cut.scenes : []).forEach((sc, i) => { if (sc && sc.figure) err(`scenes #${i + 1}: kênh thấy mặt (kenh.json nguoi_que: false) không dùng người que — đặt figure: null (cảnh chữ) hoặc dùng cảnh quay.`); });
    }
    if (kenh.tu_cam != null && (!Array.isArray(kenh.tu_cam) || !kenh.tu_cam.every((x) => typeof x === "string"))) err("kenh.json: tu_cam phải là mảng chữ, vd. [\"tên công ty\", \"tên sản phẩm\"].");
    if (!kenhCaptionsOk(kenh.captions))
      err(`kenh.json: captions phải là {"day_phu_de", "co_chu"} hoặc theo kiểu hình {"canh": {…}, "nguoi_que": {…}} (day_phu_de 692..1400, co_chu 56..96), đang là ${JSON.stringify(kenh.captions)}.`);
    else {
      const ap = approvedCaptions(kenh, cut);
      const cc = cut.captions && typeof cut.captions === "object" ? cut.captions : {};
      const d = isNum(cc.day_phu_de) ? cc.day_phu_de : 692;
      const c = isNum(cc.co_chu) ? cc.co_chu : 76;
      if (ap && (ap.day_phu_de !== d || ap.co_chu !== c))
        warnings.push(`captions (${d}/${c}) khác vị trí phụ đề đã duyệt cho clip ${ap.kieu} trong kenh.json (${ap.day_phu_de}/${ap.co_chu}) — lấy đúng giá trị đã duyệt (ti-dung mục 4).`);
    }
    let colorsOk = true;
    for (const k of Object.keys(COLOR_KEYS)) {
      if (kenh[k] == null) continue;
      if (typeof kenh[k] !== "string" || !HEX_RE.test(kenh[k])) {
        err(`kenh.json: ${k} phải là mã màu dạng #RRGGBB (vd. "#E87722"), đang là ${JSON.stringify(kenh[k])}.`);
        colorsOk = false;
      }
    }
    if (colorsOk) {
      const c = { ...DEFAULT_COLORS, ...pickColors(kenh) };
      c.mau_tieu_de = c.mau_tieu_de || c.mau_nhan;
      const pairs = [
        ["mau_chu", "mau_nen", "chữ chính trên nền"],
        ["mau_nhan", "mau_nen", "màu nhấn trên nền"],
        ["mau_tieu_de", "mau_nen", "chữ tiêu đề trên viền nền"],
      ];
      for (const [a, b, what] of pairs) {
        const r = contrast(c[a], c[b]);
        if (r < 4.5) warnings.push(`kenh.json: độ tương phản ${what} (${a} ${c[a]} / ${b} ${c[b]}) chỉ ${r.toFixed(2)}:1, dưới 4.5:1 — chữ có thể khó đọc.`);
      }
    }
  }
  return { errors, warnings };
}

function pickColors(kenh) {
  const out = {};
  for (const k of Object.keys(COLOR_KEYS)) if (kenh && kenh[k] != null) out[k] = String(kenh[k]).toUpperCase();
  return out;
}

function host({ id, cls, src, start, end, track, kind, vars, label }) {
  const lines = [
    `<div`,
    `  id="${id}"`,
    `  class="clip ${cls}"`,
    `  data-timeline-label="${escAttr(label)}"`,
    `  data-composition-id="${id}"`,
    `  data-composition-src="${src}"`,
  ];
  if (vars) lines.push(`  data-variable-values='${attrJson(vars)}'`);
  lines.push(
    `  data-start="${num(start)}"`,
    `  data-duration="${num(end - start)}"`,
    `  data-track-index="${track}"`,
    `  data-track-kind="${kind}"`,
    `  data-width="${W}"`,
    `  data-height="${H}"`,
    `></div>`,
  );
  return lines;
}

const indent = (lines, n) => lines.map((l) => " ".repeat(n) + l).join("\n");

const poseTen = (p) => String(POSE_TEN[p] || p || "").toLowerCase();

export function episodeLabel(kenh, tap) {
  const parts = [];
  if (kenh && kenh.ten_nhan_vat) parts.push(String(kenh.ten_nhan_vat));
  if (tap != null && kenh && kenh.nhan_tap) {
    // tap đã lưu dạng chuỗi "4/90" (clip cũ) thì bỏ "/90" có sẵn sau {n} trong nhan_tap, tránh "4/90/90"
    const t = String(tap);
    let s = String(kenh.nhan_tap);
    if (t.includes("/")) s = s.replace(/\{n\}\/\d+/g, "{n}");
    parts.push(s.split("{n}").join(t));
  }
  return parts.join(" · ");
}

/** Dựng nội dung từng khối. Giả định dữ liệu đã qua validateCut. */
export function buildBlocks(cut, kenh = {}, opt = {}) {
  const exists = opt.exists || (() => true);
  const D = cut.duration;
  const out = {};

  // màu kênh: chỉ ghi các khoá có trong kenh.json; không có khoá nào → khối rỗng (giữ nguyên mặc định)
  const colors = pickColors(kenh);
  out["mau"] = Object.keys(colors).length
    ? `    <style id="mau-kenh">\n      :root {\n${Object.entries(colors)
        .map(([k, v]) => `        ${COLOR_KEYS[k]}: ${v};`)
        .join("\n")}\n      }\n    </style>`
    : "";

  out["canh-quay"] = (cut.video || [])
    .map((v, i) =>
      indent(
        [
          `<video`,
          `  id="canh-${i + 1}"`,
          `  data-timeline-label="${escAttr(`Cảnh quay ${i + 1} — ${basename(v.src)}`)}"`,
          `  src="${escAttr(v.src)}"`,
          `  data-start="${num(v.at)}"`,
          `  data-duration="${num(v.out - v.in)}"`,
          `  data-media-start="${num(v.in)}"`,
          `  data-track-index="${TRACK.video}"`,
          `  muted`,
          `  playsinline`,
          `></video>`,
        ],
        8,
      ),
    )
    .join("\n");

  out["che"] = (cut.covers || [])
    .map((c, i) =>
      indent(
        host({
          id: `che-${i + 1}`,
          cls: "lop-che",
          label: `Che ${i + 1}` + (c.label ? ` — ${c.label}` : ""),
          src: "compositions/cover.html",
          start: c.start,
          end: c.end,
          track: TRACK.cover,
          kind: "graphics",
          vars: (() => {
            const b = c.box == null ? [0, 0, W, H] : c.box; // null = che cả khung
            return { x: b[0], y: b[1], rong: b[2], cao: b[3], kieu: c.kind || "hinh", chu: c.label || "" };
          })(),
        }),
        8,
      ),
    )
    .join("\n");

  out["canh-nen"] = (cut.scenes || [])
    .map((sc, i) => {
      const L = sceneLayout(cut, sc);
      const f = sc.figure || null;
      const props = (sc.props || []).map((p) => {
        const o = { name: p.name, x: p.x, y: p.y };
        for (const k of ["scale", "enter", "at", "flip", "layer", "leave"]) if (p[k] != null) o[k] = p[k];
        return o;
      });
      return indent(
        host({
          id: `canh-nen-${i + 1}`,
          cls: "lop-canh",
          label: `Cảnh nền ${i + 1}` + (f ? ` — ${poseTen(f.pose)}` : ""),
          src: "compositions/canh-nen.html",
          start: sc.start,
          end: sc.end,
          track: TRACK.scene,
          kind: "graphics",
          vars: {
            nen: sc.bg || "nen",
            tu_the: f ? f.pose : "none",
            ben: (f && f.side) || "center",
            cao: L.height,
            san: Math.round(L.floor),
            vao: (f && f.enter) || "none",
            do_vat: JSON.stringify(props),
            chu_lon: (sc.text && sc.text.big) || "",
            chu_nhan: (sc.text && sc.text.highlight) || "",
            chuyen: sc.transition || "cut",
            dai: Number(num(sc.end - sc.start)),
          },
        }),
        6,
      );
    })
    .join("\n");

  const cards = [];
  if (cut.title) {
    const t = cut.title;
    let text = t.text;
    if (t.highlight && text.includes(t.highlight)) text = text.replace(t.highlight, () => `[${t.highlight}]`);
    cards.push(
      host({
        id: "title",
        cls: "lop-the",
        label: "Tiêu đề",
        src: "compositions/title.html",
        start: t.start,
        end: titleEnd(t),
        track: TRACK.card,
        kind: "graphics",
        vars: { tieu_de: text, nhan: [episodeLabel(kenh, cut.tap), tienDoText(cut)].filter(Boolean).join(" · ") },
      }),
    );
  }
  if (cut.stat) {
    const s = cut.stat;
    cards.push(
      host({
        id: "stat-card",
        cls: "lop-the",
        label: "Thẻ số liệu",
        src: "compositions/stat-card.html",
        start: s.start,
        end: s.end,
        track: TRACK.card,
        kind: "graphics",
        vars: {
          so: s.value,
          so_le: s.decimals || 0,
          truoc_so: s.prefix || "",
          sau_so: s.unit || "",
          nhan: s.label || "",
          nguon: s.source,
        },
      }),
    );
  }
  if (cut.tien_do && typeof cut.tien_do.text === "string" && cut.tien_do.text.trim()) {
    const ket = cut.endcard && isNum(cut.endcard.start) ? cut.endcard.start : D;
    // thẻ tiêu đề đã mang dòng tiến độ trong nhãn: dải nhỏ chạy tiếp từ lúc thẻ tắt (không chồng chữ)
    const tu = cut.title && isNum(titleEnd(cut.title)) ? titleEnd(cut.title) : 0;
    cards.push(
      host({
        id: "tien-do",
        cls: "lop-the",
        label: "Dòng tiến độ",
        src: "compositions/tien-do.html",
        start: tu,
        end: ket,
        track: TRACK.progress,
        kind: "graphics",
        vars: { text: cut.tien_do.text, cuoi: cut.tien_do.cuoi === true, ket: ket - tu },
      }),
    );
  }
  if (cut.endcard) {
    cards.push(
      host({
        id: "endcard",
        cls: "lop-the",
        label: "Màn kết",
        src: "compositions/endcard.html",
        start: cut.endcard.start,
        end: D,
        track: TRACK.card,
        kind: "graphics",
        vars: {
          loi_moi: (kenh && kenh.loi_keu_goi) || "",
          dong_phu: (kenh && kenh.dong_phu_endcard) || "",
          ten_kenh: (kenh && kenh.ten_kenh) || "",
        },
      }),
    );
  }
  out["the"] = cards.map((l) => indent(l, 6)).join("\n");

  // ảnh bìa làm khung hình 0 (đúng một khung, nằm trên mọi lớp)
  out["bia"] = "";
  if (cut.cover && cut.cover.asFirstFrame === true) {
    const c = cut.cover;
    const kieu = c.kieu || "toi";
    const sc = (cut.scenes || []).find((x) => x && (x.bg || "nen") === "nen" && x.figure);
    out["bia"] = indent(
      host({
        id: "bia",
        cls: "lop-bia",
        label: "Bìa",
        src: "compositions/bia.html",
        start: 0,
        end: COVER_FRAME_SECONDS,
        track: TRACK.thumb,
        kind: "graphics",
        vars: {
          tieu_de: breakTitle(c.title).lines.join("|"),
          nhan: cut.tap != null ? episodeLabel(kenh, cut.tap) : "",
          kieu,
          anh: kieu === "nen" ? "" : COVER_BG,
          tu_the: c.pose || (kieu === "nen" && sc ? sc.figure.pose : "cui_dau"),
          do_vat: kieu === "nen" ? c.prop || (sc && ((sc.props || []).find((p) => p && p.name !== "ghe") || {}).name) || "" : "",
          nguoi: kenh && kenh.nguoi_que === false ? "khong" : "co",
        },
      }),
      6,
    );
  }

  const figs = (cut.stickman || []).map((s) => ({ ...s }));
  if (cut.endcard && cut.endcard.stickman !== false && !(kenh && kenh.nguoi_que === false)) {
    const s0 = Math.min(D - 0.5, cut.endcard.start + 0.3);
    figs.push({ start: s0, end: D, pose: "vay", side: "right", height: 320, endcard: true });
  }
  out["nguoi-que"] = figs
    .map((s, i) => {
      const vars = { tu_the: s.pose, ben: s.side || "left" };
      if (s.height != null) vars.cao = s.height;
      return indent(
        host({
          id: `nq-${i + 1}`,
          cls: "lop-nguoi-que",
          label: `Người que — ${poseTen(s.pose)}` + (s.endcard ? " (màn kết)" : ""),
          src: "compositions/stickman.html",
          start: s.start,
          end: s.end,
          track: TRACK.stickman,
          kind: "graphics",
          vars,
        }),
        6,
      );
    })
    .join("\n");

  const capVars = {};
  if (cut.captions && cut.captions.day_phu_de != null) capVars.day_phu_de = cut.captions.day_phu_de;
  if (cut.captions && cut.captions.co_chu != null) capVars.co_chu = cut.captions.co_chu;
  out["phu-de"] = indent(
    host({
      id: "captions",
      cls: "lop-phu-de",
      label: "Phụ đề",
      src: "compositions/captions.html",
      start: 0,
      end: D,
      track: TRACK.captions,
      kind: "captions",
      vars: Object.keys(capVars).length ? capVars : null,
    }),
    6,
  );

  const audio = [];
  if (cut.voice && exists(cut.voice.src)) {
    const vs = cut.voice.start || 0;
    audio.push(
      indent(
        [
          `<audio`,
          `  id="loi"`,
          `  data-timeline-label="Giọng kể"`,
          `  src="${escAttr(cut.voice.src)}"`,
          `  data-start="${num(vs)}"`,
          `  data-duration="${num(D - vs)}"`,
          `  data-track-index="${TRACK.voice}"`,
          `  data-volume="1"`,
          `></audio>`,
        ],
        6,
      ),
    );
  }
  if (cut.music && exists(cut.music.src)) {
    const db = cut.music.tron === true ? 0 : cut.music.level_db != null ? cut.music.level_db : -19;
    const v = Math.round(Math.pow(10, db / 20) * 1000) / 1000;
    const fin = Math.min(0.5, D / 4);
    const fout = Math.min(1.5, D / 4);
    const auto = {
      version: 1,
      lanes: [
        {
          target: "volume",
          points: [
            { t: 0, v: 0 },
            { t: Number(num(fin)), v },
            { t: Number(num(D - fout)), v },
            { t: Number(num(D)), v: 0 },
          ],
        },
      ],
    };
    audio.push(
      indent(
        [
          `<audio`,
          `  id="nhac"`,
          `  data-timeline-label="Nhạc nền"`,
          `  src="${escAttr(cut.music.src)}"`,
          `  data-start="0"`,
          `  data-duration="${num(D)}"`,
          `  data-media-start="0"`,
          `  data-track-index="${TRACK.music}"`,
          `  data-automation='${attrJson(auto)}'`,
          `></audio>`,
        ],
        6,
      ),
    );
  }
  if (cut.sfx && exists(cut.sfx.src)) {
    audio.push(
      indent(
        [
          `<audio`,
          `  id="hieu-ung"`,
          `  data-timeline-label="Hiệu ứng"`,
          `  src="${escAttr(cut.sfx.src)}"`,
          `  data-start="0"`,
          `  data-duration="${num(D)}"`,
          `  data-track-index="${TRACK.sfx}"`,
          `  data-volume="1"`,
          `></audio>`,
        ],
        6,
      ),
    );
  }
  out["am-thanh"] = audio.join("\n");

  const punch = (cut.punchIn || []).map((p) => ({
    start: Number(num(p.start)),
    end: Number(num(p.end)),
    scale: Number(num(p.scale)),
    x: Number(num(p.x)),
    y: Number(num(p.y)),
  }));
  out["punch-in"] = `        var PUNCH_IN = ${JSON.stringify(punch)};`;
  return { blocks: out, duration: D };
}

/** Lỗi do file index.html (thiếu dấu, dấu lệch…) — dòng lệnh thoát mã 2, không ghi gì. */
export class CatError extends Error {}

/** Danh sách dấu khối theo thứ tự trong file: ["BAT-DAU mau", "KET-THUC mau", …]. */
export function markerList(html) {
  const re = /<!-- CAT:(BAT-DAU|KET-THUC) ([a-z0-9-]+) -->|^[ \t]*\/\/ CAT:(BAT-DAU|KET-THUC) ([a-z0-9-]+)[ \t]*$/gm;
  return [...html.matchAll(re)].map((m) => `${m[1] || m[3]} ${m[2] || m[4]}`);
}
function checkMarkers(list) {
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    if (seen.has(list[i])) throw new CatError(`index.html có dấu khối "${list[i]}" hai lần — dấu khối bị lệch, chưa ghi gì (chép lại index.html từ khuôn mới).`);
    seen.add(list[i]);
  }
  for (const m of list) {
    const [kind, name] = m.split(" ");
    if (!seen.has(`${kind === "BAT-DAU" ? "KET-THUC" : "BAT-DAU"} ${name}`)) throw new CatError(`index.html thiếu dấu khối đóng/mở cho "${name}" — dấu khối bị lệch, chưa ghi gì.`);
  }
}

/** Ghi các khối vào HTML (hàm thay thế an toàn; chạy lại cho cùng kết quả). */
export function applyBlocks(html, built) {
  const before = markerList(html);
  checkMarkers(before);
  let s = html;
  for (const [name, body] of Object.entries(built.blocks)) {
    const isJs = name === "punch-in";
    const re = isJs
      ? new RegExp(`(// CAT:BAT-DAU ${name}\\n)[\\s\\S]*?(\\n[ \\t]*// CAT:KET-THUC ${name})`)
      : new RegExp(`(<!-- CAT:BAT-DAU ${name} -->)[\\s\\S]*?(\\n[ \\t]*<!-- CAT:KET-THUC ${name} -->)`);
    if (!re.test(s)) {
      if (!body) continue; // index.html cũ chưa có dấu của khối mới, mà khối đó trống → bỏ qua
      throw new CatError(`Không thấy dấu khối CAT:BAT-DAU/KET-THUC "${name}" trong index.html (chép lại index.html từ khuôn mới).`);
    }
    s = s.replace(re, (_m, a, b) => (isJs ? a + body + b : a + (body ? "\n" + body : "") + b));
  }
  const rootRe = /(<div\s+id="root"[\s\S]*?data-duration=")[^"]*(")/;
  if (!rootRe.test(s)) throw new CatError("Không thấy #root có data-duration trong index.html.");
  s = s.replace(rootRe, (_m, a, b) => a + num(built.duration) + b);
  // rào chắn cấu trúc: kết quả phải có đúng các dấu khối như trước, cùng thứ tự
  const afterList = markerList(s);
  if (afterList.join("\n") !== before.join("\n"))
    throw new CatError("dấu khối CAT trong index.html bị lệch sau khi ghép (có chữ giống dấu khối?) — chưa ghi gì.");
  return s;
}

// ---------------- dòng lệnh ----------------
async function main(argv) {
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
  if (argv.includes("-h") || argv.includes("--help")) {
    console.log("Cách dùng: node tools/nap-cat.mjs [data/cat.json] [--kenh data/kenh.json] [--repo <thư mục repo>] [--giai-doan an_danh|lo_dien] [--kiem]");
    return 0;
  }
  const flag = (name, def) => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
  };
  const valued = new Set(["--kenh", "--repo", "--giai-doan"].map((f) => argv.indexOf(f)).filter((i) => i >= 0).map((i) => i + 1));
  const positional = argv.filter((a, i) => !a.startsWith("--") && !valued.has(i));
  const cutPath = resolve(ROOT, positional[0] || "data/cat.json");
  const kenhPath = resolve(ROOT, flag("--kenh", "data/kenh.json"));
  const read = (p, label) => {
    try {
      return JSON.parse(readFileSync(p, "utf8"));
    } catch (e) {
      throw new Error(existsSync(p) ? `${label} (${p}) không phải JSON hợp lệ: ${e.message}` : `không có ${label} ${p}.`);
    }
  };
  let cut;
  let kenh = {};
  try {
    cut = read(cutPath, "file cắt");
    if (existsSync(kenhPath)) kenh = read(kenhPath, "file kênh");
    else if (argv.includes("--kenh")) throw new Error(`không có file kênh ${kenhPath} (--kenh).`);
    else console.warn(`Cảnh báo: không có ${kenhPath} — chữ kênh để trống.`);
  } catch (e) {
    console.error("Lỗi: " + e.message);
    return 2;
  }
  const exists = (p) => !srcOutside(p, ROOT) && existsSync(resolve(ROOT, p));
  // từ cấm trên bìa: bắt buộc quét bằng bộ quét của repo (như tao-bia)
  let scanText = null;
  let bannedTerms = [];
  let scanSensitive = null;
  if (cut && (cut.cover || cut.tien_do)) {
    const sc = await loadScanner({ repo: flag("--repo", null), phase: flag("--giai-doan", null) });
    if (!sc.scanText) {
      console.error("Lỗi: có bìa hay dòng tiến độ nhưng chưa quét được từ cấm — " + sc.error);
      return 2;
    }
    scanText = sc.scanText;
    bannedTerms = sc.bannedTerms || [];
    scanSensitive = sc.scanSensitive || null;
  }
  const { errors, warnings } = validateCut(cut, kenh, { exists, scanText, bannedTerms, scanSensitive, root: ROOT });
  warnings.forEach((w) => console.warn("Cảnh báo: " + w));
  if (errors.length) {
    console.error("Dữ liệu cắt chưa đúng, chưa ghi gì:");
    errors.forEach((m) => console.error("  - " + m));
    return 2;
  }
  if (argv.includes("--kiem")) {
    console.log("Dữ liệu cắt hợp lệ.");
    return 0;
  }
  const idx = join(ROOT, "index.html");
  if (!existsSync(idx)) {
    console.error(`Lỗi: không có ${idx} — chép index.html từ khuôn.`);
    return 2;
  }
  let html;
  try {
    html = applyBlocks(readFileSync(idx, "utf8"), buildBlocks(cut, kenh, { exists }));
  } catch (e) {
    if (!(e instanceof CatError)) throw e;
    console.error("Lỗi: " + e.message);
    return 2;
  }
  writeFileSync(idx, html);
  console.log(
    `Đã dựng index.html: ${(cut.video || []).length} đoạn cảnh quay, ${(cut.scenes || []).length} cảnh người que, ${(cut.covers || []).length} khối che, ` +
      `${(cut.stickman || []).length} lần người que, ${(cut.punchIn || []).length} lần zoom, dài ${num(cut.duration)}s.`,
  );
  return 0;
}

// so đường thật (thư mục tạm của macOS là liên kết /var → /private/var)
if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then((c) => (process.exitCode = c));
}
