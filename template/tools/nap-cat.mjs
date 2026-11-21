#!/usr/bin/env node
// Dựng index.html từ danh sách cắt data/cat.json (+ nhận diện kênh data/kenh.json).
//
//   node tools/nap-cat.mjs                       (đọc data/cat.json, data/kenh.json)
//   node tools/nap-cat.mjs duong/dan/cat.json     (file cắt khác)
//   node tools/nap-cat.mjs --kenh data/kenh.json  (file kênh khác)
//   node tools/nap-cat.mjs --kiem                 (chỉ kiểm dữ liệu, không ghi)
//
// Ghi đè các khối giữa <!-- CAT:BAT-DAU x --> … <!-- CAT:KET-THUC x --> trong index.html
// và data-duration của #root. Chạy hai lần cho cùng kết quả. Dữ liệu sai → thoát mã 2.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const W = 1080;
export const H = 1920;
export const POSES = ["dung_ke", "chi_tay", "vay", "gai_dau", "gio_tay"];
export const SIDES = ["left", "right", "center"];
export const COVER_KINDS = ["hinh", "dau"];
export const TRACK = { video: 0, cover: 1, card: 2, stickman: 3, captions: 4, voice: 10, music: 11 };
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
const attrJson = (o) => JSON.stringify(o).replace(/&/g, "&amp;").replace(/'/g, "&#39;");
const escAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Kiểm dữ liệu. Trả về { errors, warnings } (thông báo tiếng Việt). */
export function validateCut(cut, kenh = {}, opt = {}) {
  const exists = opt.exists || (() => true);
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

  // cảnh quay
  if (!Array.isArray(cut.video) || !cut.video.length) err("video: cần ít nhất một đoạn cảnh quay.");
  else {
    cut.video.forEach((v, i) => {
      const w = `video #${i + 1}`;
      if (!v || typeof v.src !== "string" || !v.src) return err(`${w}: thiếu src.`);
      if (!exists(v.src)) err(`${w}: không thấy file ${v.src}.`);
      if (!isNum(v.in) || !isNum(v.out) || !isNum(v.at)) return err(`${w}: in, out, at phải là số giây.`);
      if (v.in < 0 || v.out <= v.in) err(`${w}: cần 0 ≤ in < out (đang là ${v.in}–${v.out}).`);
      if (v.at < 0) err(`${w}: at phải ≥ 0.`);
      if (v.at + (v.out - v.in) > dur + EPS) err(`${w}: kết thúc ở ${num(v.at + v.out - v.in)}s, vượt quá độ dài clip ${dur}s.`);
    });
    if (!errors.some((m) => m.startsWith("video"))) {
      noOverlap("video", cut.video, (v) => v.at, (v) => v.at + v.out - v.in);
      // phải phủ kín 0..duration: chỗ hở sẽ ra màn hình đen
      const pieces = cut.video.map((v) => [v.at, v.at + v.out - v.in]).sort((a, b) => a[0] - b[0]);
      let t = 0;
      for (const [s, e] of pieces) {
        if (s > t + EPS) err(`video: hở từ ${num(t)}s tới ${num(s)}s — chỗ hở sẽ ra màn hình đen. Các đoạn cảnh quay phải phủ kín 0..duration (cảnh chỉ có tiếng cũng cần một đoạn hình).`);
        t = Math.max(t, e);
      }
      if (t < dur - EPS) err(`video: hở từ ${num(t)}s tới ${num(dur)}s (hết clip) — chỗ hở sẽ ra màn hình đen. Kéo dài đoạn cuối hoặc thêm đoạn hình.`);
    }
  }

  // tiếng
  if (cut.voice != null) {
    if (typeof cut.voice !== "object" || typeof cut.voice.src !== "string") err("voice: phải là {\"src\": \"media/loi.wav\"} hoặc null.");
    else {
      if (cut.voice.start != null && (!isNum(cut.voice.start) || cut.voice.start < 0 || cut.voice.start >= dur)) err("voice.start phải là số trong khoảng 0..duration.");
      if (!exists(cut.voice.src)) warnings.push(`voice: chưa có file ${cut.voice.src} — bỏ qua track lời.`);
    }
  } else warnings.push("voice: không có file lời — clip sẽ không có tiếng nói.");
  if (cut.music != null) {
    if (typeof cut.music !== "object" || typeof cut.music.src !== "string") err("music: phải là {\"src\": \"media/nhac.mp3\"} hoặc null.");
    else {
      if (cut.music.level_db != null && (!isNum(cut.music.level_db) || cut.music.level_db < -30 || cut.music.level_db > -12)) err("music.level_db phải trong khoảng -30..-12 (dB).");
      if (!exists(cut.music.src)) warnings.push(`music: chưa có file ${cut.music.src} — bỏ qua nhạc nền.`);
    }
  }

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
  });

  // người que
  const sm = Array.isArray(cut.stickman) ? cut.stickman : cut.stickman == null ? [] : (err("stickman phải là mảng."), []);
  sm.forEach((s, i) => {
    const w = `stickman #${i + 1}`;
    if (!range(w, s && s.start, s && s.end)) return;
    if (!POSES.includes(s.pose)) err(`${w}: pose phải là một trong ${POSES.join(", ")}.`);
    if (!SIDES.includes(s.side || "left")) err(`${w}: side phải là left, right hoặc center.`);
    if (s.height != null && (!isNum(s.height) || s.height < 200 || s.height > 900)) err(`${w}: height phải trong khoảng 200..900.`);
  });

  // thẻ
  if (cut.title != null) {
    const t = cut.title;
    if (range("title", t.start, t.end)) {
      if (typeof t.text !== "string" || !t.text.trim()) err("title.text không được trống.");
      else if (/[\[\]]/.test(t.text)) err("title.text không được chứa dấu [ ] (dùng title.highlight để nhấn).");
      else if (t.highlight && !t.text.includes(t.highlight)) warnings.push(`title.highlight "${t.highlight}" không có trong câu tiêu đề — bỏ qua phần nhấn.`);
    }
  }
  if (cut.stat != null) {
    const s = cut.stat;
    if (range("stat", s.start, s.end)) {
      if (!isNum(s.value)) err("stat.value phải là số.");
      if (typeof s.source !== "string" || !s.source.trim()) err("stat.source bắt buộc: không có nguồn thì không làm thẻ số liệu.");
      if (s.decimals != null && ![0, 1, 2].includes(s.decimals)) err("stat.decimals phải là 0, 1 hoặc 2.");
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
  if (cut.tap != null && !(isNum(cut.tap) || typeof cut.tap === "string")) err("tap phải là số hoặc chữ.");
  if (kenh && typeof kenh !== "object") err("kenh.json phải là một object JSON.");
  else if (kenh) {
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

function host({ id, cls, src, start, end, track, kind, vars }) {
  const lines = [
    `<div`,
    `  id="${id}"`,
    `  class="clip ${cls}"`,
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

export function episodeLabel(kenh, tap) {
  const parts = [];
  if (kenh && kenh.ten_nhan_vat) parts.push(String(kenh.ten_nhan_vat));
  if (tap != null && kenh && kenh.nhan_tap) parts.push(String(kenh.nhan_tap).split("{n}").join(String(tap)));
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

  out["canh-quay"] = cut.video
    .map((v, i) =>
      indent(
        [
          `<video`,
          `  id="canh-${i + 1}"`,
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

  const cards = [];
  if (cut.title) {
    const t = cut.title;
    let text = t.text;
    if (t.highlight && text.includes(t.highlight)) text = text.replace(t.highlight, () => `[${t.highlight}]`);
    cards.push(
      host({
        id: "title",
        cls: "lop-the",
        src: "compositions/title.html",
        start: t.start,
        end: t.end,
        track: TRACK.card,
        kind: "graphics",
        vars: { tieu_de: text, nhan: episodeLabel(kenh, cut.tap) },
      }),
    );
  }
  if (cut.stat) {
    const s = cut.stat;
    cards.push(
      host({
        id: "stat-card",
        cls: "lop-the",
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
  if (cut.endcard) {
    cards.push(
      host({
        id: "endcard",
        cls: "lop-the",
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

  const figs = (cut.stickman || []).map((s) => ({ ...s }));
  if (cut.endcard && cut.endcard.stickman !== false) {
    const s0 = Math.min(D - 0.5, cut.endcard.start + 0.3);
    figs.push({ start: s0, end: D, pose: "vay", side: "right", height: 320 });
  }
  out["nguoi-que"] = figs
    .map((s, i) => {
      const vars = { tu_the: s.pose, ben: s.side || "left" };
      if (s.height != null) vars.cao = s.height;
      return indent(
        host({
          id: `nq-${i + 1}`,
          cls: "lop-nguoi-que",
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
    const db = cut.music.level_db != null ? cut.music.level_db : -19;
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

/** Ghi các khối vào HTML (hàm thay thế an toàn; chạy lại cho cùng kết quả). */
export function applyBlocks(html, built) {
  let s = html;
  for (const [name, body] of Object.entries(built.blocks)) {
    const isJs = name === "punch-in";
    const re = isJs
      ? new RegExp(`(// CAT:BAT-DAU ${name}\\n)[\\s\\S]*?(\\n[ \\t]*// CAT:KET-THUC ${name})`)
      : new RegExp(`(<!-- CAT:BAT-DAU ${name} -->)[\\s\\S]*?(\\n[ \\t]*<!-- CAT:KET-THUC ${name} -->)`);
    if (!re.test(s)) throw new Error(`Không thấy dấu CAT:BAT-DAU/KET-THUC "${name}" trong index.html`);
    s = s.replace(re, (_m, a, b) => (isJs ? a + body + b : a + (body ? "\n" + body : "") + b));
  }
  const rootRe = /(<div\s+id="root"[\s\S]*?data-duration=")[^"]*(")/;
  if (!rootRe.test(s)) throw new Error("Không thấy #root có data-duration trong index.html");
  s = s.replace(rootRe, (_m, a, b) => a + num(built.duration) + b);
  return s;
}

// ---------------- dòng lệnh ----------------
function main(argv) {
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
  if (argv.includes("-h") || argv.includes("--help")) {
    console.log("Cách dùng: node tools/nap-cat.mjs [data/cat.json] [--kenh data/kenh.json] [--kiem]");
    return 0;
  }
  const flag = (name, def) => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
  };
  const kenhIdx = argv.indexOf("--kenh");
  const positional = argv.filter((a, i) => !a.startsWith("--") && i !== kenhIdx + 1);
  const cutPath = resolve(ROOT, positional[0] || "data/cat.json");
  const kenhPath = resolve(ROOT, flag("--kenh", "data/kenh.json"));
  const read = (p, label) => {
    try {
      return JSON.parse(readFileSync(p, "utf8"));
    } catch (e) {
      throw new Error(`không đọc được ${label} (${p}): ${e.message}`);
    }
  };
  let cut;
  let kenh = {};
  try {
    cut = read(cutPath, "file cắt");
    if (existsSync(kenhPath)) kenh = read(kenhPath, "file kênh");
    else console.warn(`Cảnh báo: không có ${kenhPath} — chữ kênh để trống.`);
  } catch (e) {
    console.error("Lỗi: " + e.message);
    return 2;
  }
  const exists = (p) => existsSync(resolve(ROOT, p));
  const { errors, warnings } = validateCut(cut, kenh, { exists });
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
  const html = applyBlocks(readFileSync(idx, "utf8"), buildBlocks(cut, kenh, { exists }));
  writeFileSync(idx, html);
  console.log(
    `Đã dựng index.html: ${cut.video.length} đoạn cảnh quay, ${(cut.covers || []).length} khối che, ` +
      `${(cut.stickman || []).length} lần người que, ${(cut.punchIn || []).length} lần zoom, dài ${num(cut.duration)}s.`,
  );
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
