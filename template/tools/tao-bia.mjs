#!/usr/bin/env node
// Tạo ảnh bìa 1080×1920 (JPG chất lượng 90) cho một clip — cùng bố cục, cùng phông, cùng màu kênh với clip.
//
//   node tools/tao-bia.mjs --title "Ai mà nghe|một thằng|[Bin khóc?]" --kieu toi --tap 1 \
//        --src media/canh-1.mp4 --at 3.2 --pose cui_dau --out bia.jpg
//   node tools/tao-bia.mjs --title "Thi xong:|mình [ẩu]|thiệt." --kieu canh --still khung.jpg --tap 12 --pose gai_dau --out bia.jpg
//   node tools/tao-bia.mjs --title "Tài chính|thì [âm]" --kieu nen --pose ngoi --prop vi_tien_rong --out bia.jpg
//   node tools/tao-bia.mjs --cat data/cat.json --out bia.jpg        (lấy mọi thứ từ cat.json → cover)
//
// Tuỳ chọn:
//   --title     tiêu đề; "|" ép xuống dòng; đúng MỘT cụm nhấn trong [ ]; ≤ 7 chữ, ≤ 3 chữ/dòng
//   --kieu      toi  (tâm sự)    = một khung trong clip làm tối còn ~20% độ sáng, hơi nhạt màu, mờ nhẹ
//               canh (hành trình) = một khung trong clip làm tối còn ~38%, mờ nhẹ
//               (chữ chưa đủ tương phản 4.5:1 thì tự làm tối thêm từng 2% tới sàn 10% / 20%, rồi mới từ chối)
//               nen  = nền phẳng màu kênh — CHỈ cho clip không có cảnh quay (người que + 1 đồ vật)
//   --still <ảnh> | --src <video> --at <giây>    khung hình lấy từ clip (bắt buộc với toi/canh)
//   --tap N     số tập → nhãn "<ten_nhan_vat> · <nhan_tap>" từ kenh.json, vd. "Bin · Ngày N" (không có --tap thì không có nhãn)
//   --pose      tư thế người que (mặc định cui_dau);  --prop  đồ vật cạnh người que (chỉ kiểu nen)
//   --kenh      data/kenh.json (màu, tên nhân vật, nhãn tập, tu_cam; `nguoi_que: false` = kênh thấy mặt, bìa không vẽ người que)
//   --banned    file cấu hình JSON có "bannedTerms" (vd. config.json của repo) hoặc mảng JSON viết thẳng
//   --cat       đọc cover trong cat.json; nếu cover.asFirstFrame thì ghi luôn ảnh nền đã làm tối vào media/bia-nen.jpg
//   --nen-out   ghi ảnh nền đã làm tối ra file này (để clip dùng làm khung đầu)
//   --out       file JPG ra (bắt buộc; chỉ bị thay khi bìa mới đạt mọi kiểm tra)      --json   in kết quả dạng JSON
//   --repo      thư mục repo video-agent-kit (bộ quét từ cấm + playwright-core); hoặc biến môi trường
//               VIDEO_AGENT_REPO. Không cần khi khuôn nằm ngay trong repo.
//   --giai-doan an_danh|lo_dien   giai đoạn theo Sheet `Cấu hình` (thắng `phase` của config repo) để quét cả nhóm từ theo
//               giai đoạn (`sensitiveList` của config). Danh sách từ hỏng → không làm bìa.
//
// Mã thoát: 0 = xong; 2 = dữ liệu sai / bị từ chối / thiếu phần mềm (từ cấm, chữ đè người, ảnh quá sáng,
// không tìm thấy repo, thiếu playwright-core hay Chrome…); 1 = lỗi máy.
//
// Cách chụp: mở compositions/bia.html (cùng file clip dùng làm khung đầu) trong Chrome không đầu của
// HyperFrames (`npx hyperframes browser path`; đặt VIDEO_AGENT_CHROME=<file chạy Chrome> để dùng Chrome khác)
// qua playwright-core (dependency của repo, có sau `npm ci`).
// Không dùng `hyperframes snapshot` vì cần đọc lại số đo trong trang (cỡ chữ, hộp chữ, hộp người que) để kiểm.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { KIEU, findRepo, loadScanner, validateCover } from "./bia-chu.mjs";
import { COLOR_KEYS, DEFAULT_COLORS, KENH_TEXT_KEYS, contrast, episodeLabel, srcOutside } from "./nap-cat.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const W = 1080;
const H = 1920;
export { KIEU, validateCover };
// độ sáng bắt đầu / sàn (nhân trên giá trị sRGB) và độ đậm màu còn lại
// blur = làm mờ nhẹ (sigma, px): chữ nổi hơn, biển số / chữ trên đồ vật / mặt người ở xa không đọc được
export const DARKEN = { toi: { start: 0.2, floor: 0.1, sat: 0.8, blur: 6 }, canh: { start: 0.38, floor: 0.2, sat: 0.85, blur: 4 } };
export const DARKEN_STEP = 0.02;
export const MIN_CONTRAST = 4.5;
export const TEXT_ZONE = { x0: 96, y0: 330, x1: 900, y1: 1250 }; // nhãn + tiêu đề

export class UserError extends Error {}
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
export const CHROME_ENV = "VIDEO_AGENT_CHROME";

// ---------- đọc tham số ----------
export function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const k = a.slice(2);
    if (k === "json") o.json = true;
    else o[k] = argv[++i];
  }
  return o;
}

// ---------- ảnh nền: lấy khung, làm tối, giữ tương phản ----------
const lin = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const LUT = Array.from({ length: 256 }, (_, i) => lin(i / 255));

/** Đọc một khung (ảnh hoặc video@giây) thành RGB 1080×1920, cắt cho đầy khung. */
export function readFrame(still, baseDir = process.cwd(), blur = 0) {
  const args = ["-v", "error"];
  if (typeof still === "string") {
    const p = resolve(baseDir, still);
    if (!existsSync(p)) throw new UserError(`không thấy ảnh ${p}.`);
    args.push("-i", p);
  } else {
    const p = resolve(baseDir, still.src);
    if (!existsSync(p)) throw new UserError(`không thấy video ${p}.`);
    args.push("-ss", String(still.at), "-i", p);
  }
  args.push("-frames:v", "1", "-vf", `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}${blur ? `,gblur=sigma=${blur}` : ""}`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-");
  const buf = execFileSync("ffmpeg", args, { maxBuffer: W * H * 3 + 1024 });
  if (buf.length !== W * H * 3) throw new UserError("không lấy được khung hình (giây vượt quá độ dài video?).");
  return buf;
}

/** Làm tối + nhạt màu (trên giá trị sRGB, như filter brightness/saturate của CSS). */
export function darken(src, b, sat) {
  const out = Buffer.allocUnsafe(src.length);
  for (let i = 0; i < src.length; i += 3) {
    const r = src[i], g = src[i + 1], bl = src[i + 2];
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    out[i] = Math.max(0, Math.min(255, Math.round((y + sat * (r - y)) * b)));
    out[i + 1] = Math.max(0, Math.min(255, Math.round((y + sat * (g - y)) * b)));
    out[i + 2] = Math.max(0, Math.min(255, Math.round((y + sat * (bl - y)) * b)));
  }
  return out;
}

/** Độ sáng tương đối (WCAG) ở phân vị 95% trong vùng chữ — điểm sáng nhất đáng kể. */
export function zoneLuminance(rgb, zone = TEXT_ZONE, q = 0.95) {
  const vals = [];
  for (let y = zone.y0; y < zone.y1; y += 4) {
    for (let x = zone.x0; x < zone.x1; x += 4) {
      const i = (y * W + x) * 3;
      vals.push(0.2126 * LUT[rgb[i]] + 0.7152 * LUT[rgb[i + 1]] + 0.0722 * LUT[rgb[i + 2]]);
    }
  }
  vals.sort((a, b) => a - b);
  return vals[Math.min(vals.length - 1, Math.floor(q * vals.length))];
}
const relLum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * LUT[c[0]] + 0.7152 * LUT[c[1]] + 0.0722 * LUT[c[2]];
};

/** Làm tối dần từ mức đầu tới sàn cho tới khi chữ đạt tương phản. Trả về { rgb, brightness, contrast, steps } hoặc ném lỗi. */
export function darkenForContrast(src, kieu, textHex) {
  const d = DARKEN[kieu];
  const lt = relLum(textHex);
  const tried = [];
  for (let b = d.start; b >= d.floor - 1e-9; b = Math.round((b - DARKEN_STEP) * 1000) / 1000) {
    const rgb = darken(src, b, d.sat);
    const lz = zoneLuminance(rgb);
    const ratio = (Math.max(lt, lz) + 0.05) / (Math.min(lt, lz) + 0.05);
    tried.push({ brightness: b, contrast: Math.round(ratio * 100) / 100 });
    if (ratio >= MIN_CONTRAST) return { rgb, brightness: b, contrast: Math.round(ratio * 100) / 100, steps: tried };
  }
  const last = tried[tried.length - 1];
  throw new UserError(
    `khung hình quá sáng ở vùng chữ: làm tối tới ${Math.round(d.floor * 100)}% mà tương phản chữ chỉ ${last.contrast}:1 (cần ≥ ${MIN_CONTRAST}:1). Chọn khung khác (tối hơn, ít mảng trắng ở nửa trên).`,
  );
}

export function writeJpeg(rgb, out, q = 2) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-i", "-", "-q:v", String(q), out], { input: rgb });
  if (r.status !== 0) throw new Error("ffmpeg không ghi được ảnh: " + String(r.stderr));
}

// ---------- trình duyệt ----------
function findPlaywright(repoRoot) {
  for (const r of [repoRoot, ROOT].filter(Boolean)) {
    try {
      return createRequire(join(r, "package.json"))("playwright-core");
    } catch {}
  }
  throw new UserError(
    `không tìm thấy playwright-core (cần để chụp bìa) — chạy \`npm ci\` trong ${repoRoot || "thư mục repo"}` +
      " (hoặc `npm i playwright-core` trong thư mục dự án).",
  );
}
function chromePath() {
  const fixed = process.env[CHROME_ENV];
  if (fixed) {
    if (!existsSync(fixed)) throw new UserError(`${CHROME_ENV}=${fixed}: không có file Chrome ở đó.`);
    return fixed;
  }
  const r = spawnSync("npx", ["--yes", "hyperframes@0.9.77", "browser", "path"], { cwd: ROOT, encoding: "utf8" });
  const p = (r.stdout || "").trim().split("\n").pop();
  if (r.status === 0 && p && existsSync(p)) return p;
  throw new UserError("chưa có Chrome để chụp bìa — chạy `npx --yes hyperframes@0.9.77 browser ensure` (tải Chrome một lần) rồi chạy lại.");
}

/** Kiểm kenh.json phần tao-bia dùng (màu #RRGGBB, chữ, tu_cam). Trả về danh sách lỗi. */
export function kenhErrors(kenh) {
  const errs = [];
  if (!kenh || typeof kenh !== "object" || Array.isArray(kenh)) return ["kenh.json phải là một object JSON."];
  for (const k of Object.keys(COLOR_KEYS)) if (kenh[k] != null && (typeof kenh[k] !== "string" || !HEX_RE.test(kenh[k]))) errs.push(`kenh.json: ${k} phải là mã màu dạng #RRGGBB, đang là ${JSON.stringify(kenh[k])}.`);
  for (const k of KENH_TEXT_KEYS) if (kenh[k] != null && typeof kenh[k] !== "string") errs.push(`kenh.json: ${k} phải là chữ.`);
  if (kenh.nguoi_que != null && typeof kenh.nguoi_que !== "boolean") errs.push("kenh.json: nguoi_que phải là true hoặc false (false = kênh thấy mặt, bìa và hình không dùng người que).");
  if (kenh.tu_cam != null && (!Array.isArray(kenh.tu_cam) || !kenh.tu_cam.every((x) => typeof x === "string"))) errs.push("kenh.json: tu_cam phải là mảng chữ.");
  return errs;
}

function colorStyle(kenh) {
  // chỉ mã #RRGGBB mới vào <style> (kenhErrors đã chặn từ trước; lọc lại cho chắc)
  const rows = Object.keys(COLOR_KEYS)
    .filter((k) => kenh && typeof kenh[k] === "string" && HEX_RE.test(kenh[k]))
    .map((k) => `${COLOR_KEYS[k]}: ${kenh[k]};`);
  return rows.length ? `:root { ${rows.join(" ")} }` : "";
}

/** Dựng trang HTML độc lập từ compositions/bia.html (cùng CSS, phông, màu kênh). */
export function pageHtml(vars, kenh) {
  const comp = readFileSync(join(ROOT, "compositions/bia.html"), "utf8");
  const inner = comp.match(/<template id="bia-template">([\s\S]*?)<\/template>/)[1];
  const f = (n) => pathToFileURL(join(ROOT, "assets/fonts", n)).href;
  return `<!doctype html><html lang="vi"><head><meta charset="UTF-8" />
<style>
@font-face { font-family: "Be Vietnam Pro"; src: url("${f("BeVietnamPro-SemiBold.ttf")}"); font-weight: 600; }
@font-face { font-family: "Be Vietnam Pro"; src: url("${f("BeVietnamPro-ExtraBold.ttf")}"); font-weight: 800; }
@font-face { font-family: "Be Vietnam Pro"; src: url("${f("BeVietnamPro-Black.ttf")}"); font-weight: 900; }
</style>
<link rel="stylesheet" href="${pathToFileURL(join(ROOT, "style.css")).href}" />
<style>${colorStyle(kenh)}</style>
<style>html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; position: relative; }</style>
</head><body>
<script>window.__hyperframes = { getVariables: function () { return ${JSON.stringify(vars).replace(/</g, "\\u003c")}; } };</script>
${inner}
</body></html>`;
}

/** Chụp bìa ra file out. Trả về số đo trong trang (window.__bia). Mọi file tạm đều được dọn. */
export async function renderCover(vars, kenh, out, { repoRoot = null } = {}) {
  const { chromium } = findPlaywright(repoRoot || findRepo().root);
  const exe = chromePath();
  let dir = null;
  let browser = null;
  try {
    dir = mkdtempSync(join(tmpdir(), "tao-bia-"));
    const page0 = join(dir, "bia.html");
    writeFileSync(page0, pageHtml(vars, kenh));
    browser = await chromium.launch({ executablePath: exe, args: ["--allow-file-access-from-files", "--font-render-hinting=none"] });
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(page0).href);
    await page.waitForFunction(() => window.__bia && window.__bia.ready, null, { timeout: 30000 });
    const info = await page.evaluate(() => window.__bia);
    await page.screenshot({ path: out, type: "jpeg", quality: 90, clip: { x: 0, y: 0, width: W, height: H } });
    return info;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
}

const WHY = {
  vua_chu: "tiêu đề không vừa vùng chữ ngay cả ở cỡ 110 px — rút ngắn hoặc ngắt dòng khác",
  chu_trong_vung: "chữ ra ngoài vùng an toàn x 96–900, y 330–1250",
  nhan_dung_cho: "nhãn chuỗi dài quá vùng x 96–900",
  nguoi_khong_de_chu: "người que (hoặc đồ vật) vẫn chạm khối chữ dù đã thu nhỏ tới 430 px — bớt một dòng tiêu đề",
  nguoi_trong_khung: "người que hoặc đồ vật ra ngoài khung",
  tuong_phan: "chữ không đủ tương phản với nền",
  nhan_khong_cham_dau: "nền nhấn vẫn chạm dấu nặng của dòng trên hoặc dấu sắc, huyền, hỏi, ngã, mũ, trăng của dòng dưới dù đã giãn khoảng dòng tới 0,5 em — ngắt dòng khác hoặc đổi chữ",
};

/** Lý do một kiểm tra không đạt, kèm số đo nếu có (vd. dòng nào tràn, rộng bao nhiêu so với tối đa). */
export function whyFailed(k, result = null) {
  const r = result || {};
  if (k === "vua_chu" && Array.isArray(r.dong) && r.rongToiDa) {
    const over = r.dong.map((d, i) => ({ ...d, i })).filter((d) => d.rong > r.rongToiDa);
    if (over.length)
      return (
        `tiêu đề không vừa vùng chữ ngay cả ở cỡ ${r.fontSize || 110} px: ` +
        over.map((d) => `dòng ${d.i + 1} "${d.text}" rộng ${d.rong} px, tối đa ${r.rongToiDa} px`).join("; ") +
        " — rút chữ dòng đó hoặc ngắt dòng khác"
      );
  }
  if (k === "nhan_khong_cham_dau" && Array.isArray(r.cham) && r.cham.length)
    return WHY[k] + ` (chữ ${[...new Set(r.cham.map((c) => `"${c.chu}" dòng ${c.dong}`))].join(", ")})`;
  return WHY[k] || k;
}

// chép src → dst qua một file tạm cùng thư mục rồi đổi tên (không bao giờ để dst dở dang)
function place(src, dst) {
  const part = `${dst}.dang-ghi-${process.pid}`;
  mkdirSync(dirname(dst), { recursive: true }); // dự án chưa có renders/ (hay media/) thì tạo, không ENOENT
  try {
    copyFileSync(src, part);
    renameSync(part, dst);
  } finally {
    rmSync(part, { force: true });
  }
}

/**
 * Đưa bìa đã chụp (file tạm) ra --out, và ảnh nền đã làm tối ra nenOut — CHỈ khi mọi kiểm tra đạt.
 * Không đạt: ném UserError, --out và nenOut cũ giữ nguyên.
 */
export function publish({ cover, out, checks, bg = null, nenOut = null, result = null }) {
  const bad = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
  if (bad.length) {
    const e = new UserError("Bìa không đạt (chưa ghi đè file nào):\n" + bad.map((k) => "  - " + whyFailed(k, result)).join("\n"));
    e.result = result;
    throw e;
  }
  place(cover, out);
  if (nenOut && bg) place(bg, nenOut);
}

// ---------- chạy ----------
function readJson(p, label) {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch (e) {
    throw new UserError(`không đọc được ${label} (${p}): ${e.message}`);
  }
}
function bannedList(arg, kenh) {
  const list = [];
  if (kenh && Array.isArray(kenh.tu_cam)) list.push(...kenh.tu_cam);
  if (arg) {
    const s = arg.trim();
    let j;
    if (s.startsWith("[") || s.startsWith("{")) {
      try {
        j = JSON.parse(s);
      } catch (e) {
        throw new UserError(`--banned không phải JSON hợp lệ: ${e.message}`);
      }
    } else j = readJson(resolve(s.replace(/^~/, homedir())), "--banned");
    list.push(...(Array.isArray(j) ? j : j.bannedTerms || j.tu_cam || []));
  }
  return list;
}

export async function main(argv) {
  const a = parseArgs(argv);
  if (argv.includes("-h") || argv.includes("--help") || !argv.length) {
    console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 28).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
    return 0;
  }
  const kenhPath = resolve(ROOT, a.kenh || "data/kenh.json");
  if (a.kenh && !existsSync(kenhPath)) throw new UserError(`không có file kênh ${kenhPath} (--kenh).`);
  const kenh = existsSync(kenhPath) ? readJson(kenhPath, "kenh.json") : {};
  const ke = kenhErrors(kenh);
  if (ke.length) throw new UserError("kenh.json chưa đúng:\n" + ke.map((m) => "  - " + m).join("\n"));
  let c = { title: a.title, kieu: a.kieu, tap: a.tap != null ? (/^\d+$/.test(a.tap) ? Number(a.tap) : a.tap) : undefined, pose: a.pose, prop: a.prop };
  if (a.still) c.still = a.still;
  else if (a.src) c.still = { src: a.src, at: Number(a.at) };
  let cut = null;
  if (a.cat) {
    cut = readJson(resolve(ROOT, a.cat), "cat.json");
    const cv = cut.cover || {};
    const sc = (cut.scenes || []).find((s) => s && (s.bg || "nen") === "nen" && s.figure);
    c = {
      title: c.title ?? cv.title,
      kieu: c.kieu ?? cv.kieu,
      tap: c.tap ?? cut.tap,
      pose: c.pose ?? cv.pose ?? (sc && sc.figure.pose),
      prop: c.prop ?? cv.prop ?? (sc && ((sc.props || []).find((p) => p && p.name !== "ghe") || {}).name),
      still: c.still ?? cv.still,
    };
  }
  c.kieu = c.kieu || "toi";
  if (!a.out) throw new UserError("thiếu --out <file.jpg>.");
  if (a.cat && c.still != null) {
    const st = typeof c.still === "string" ? c.still : c.still && c.still.src;
    if (typeof st === "string" && srcOutside(st, ROOT)) throw new UserError(`cover.still: "${st}" nằm ngoài thư mục dự án — chép file vào media/ rồi ghi "media/<tên file>".`);
  }
  const scanner = await loadScanner({ repo: a.repo, phase: a["giai-doan"] });
  if (!scanner.scanText) throw new UserError("chưa quét được từ cấm — không quét được thì không làm bìa. " + scanner.error);
  const banned = bannedList(a.banned, kenh);
  const v = validateCover(c, { scanText: scanner.scanText, banned });
  v.warnings.forEach((w) => console.warn("Cảnh báo: " + w));
  if (v.errors.length) {
    const e = new UserError("Bìa chưa đúng:\n" + v.errors.map((m) => "  - " + m).join("\n"));
    e.list = v.errors;
    throw e;
  }

  const colors = { ...DEFAULT_COLORS, ...Object.fromEntries(Object.keys(COLOR_KEYS).filter((k) => kenh[k]).map((k) => [k, kenh[k]])) };
  const textHex = colors.mau_chu;
  let bg = null;
  let anh = "";
  let tmp = null;
  try {
    tmp = mkdtempSync(join(tmpdir(), "tao-bia-nen-"));
    const nenOut = c.kieu === "nen" ? null : a["nen-out"] || (cut && cut.cover && cut.cover.asFirstFrame ? join(ROOT, "media/bia-nen.jpg") : null);
    if (c.kieu !== "nen") {
      const src = readFrame(c.still, a.cat ? ROOT : process.cwd(), DARKEN[c.kieu].blur);
      bg = darkenForContrast(src, c.kieu, textHex);
      anh = join(tmp, "nen.jpg");
      writeJpeg(bg.rgb, anh);
    }
    const vars = {
      tieu_de: v.lines.join("|"),
      nhan: c.tap != null ? episodeLabel(kenh, c.tap) : "",
      kieu: c.kieu,
      anh: anh ? pathToFileURL(anh).href : "",
      tu_the: c.pose || "cui_dau",
      do_vat: c.kieu === "nen" ? c.prop || "" : "",
      nguoi: kenh.nguoi_que === false ? "khong" : "co",
    };
    const out = resolve(a.out);
    const shot = join(tmp, "bia.jpg");
    const info = await renderCover(vars, kenh, shot, { repoRoot: scanner.root });
    const checks = {
      ...info.checks,
      tuong_phan: bg ? bg.contrast >= MIN_CONTRAST : contrast(textHex, colors.mau_nen) >= MIN_CONTRAST,
      tu_cam: true,
    };
    const res = {
      out,
      variant: c.kieu,
      lines: v.lines,
      fontSize: info.fontSize,
      gianDong: info.gianDong,
      gianDaAp: info.gianDaAp,
      dong: info.dong,
      rongToiDa: info.rongToiDa,
      cham: info.cham,
      figureHeight: info.figureHeight,
      feetY: info.feetY,
      checks,
      brightness: bg ? bg.brightness : null,
      contrast: bg ? bg.contrast : Math.round(contrast(textHex, colors.mau_nen) * 100) / 100,
      label: vars.nhan,
      nguoi_que: kenh.nguoi_que !== false,
      boxes: { title: info.titleBox, figure: info.figureBox, label: info.labelBox, props: info.propBoxes },
    };
    publish({ cover: shot, out, checks, bg: anh || null, nenOut: nenOut ? resolve(nenOut) : null, result: res });
    if (nenOut) res.nenOut = resolve(nenOut);
    if (a.json) console.log(JSON.stringify(res, null, 2));
    else
      console.log(
        `Đã tạo ${out}: kiểu ${c.kieu}${bg ? ` (độ sáng ${Math.round(bg.brightness * 100)}%, tương phản ${bg.contrast}:1)` : ""}, ` +
          `${v.lines.length} dòng cỡ ${info.fontSize} px${info.gianDong && info.gianDong.length ? ` (giãn ${info.gianDong.map((g) => `${g.px} px trên dòng ${g.dong}`).join(", ")} để nền nhấn không chạm dấu)` : ""}${kenh.nguoi_que === false ? ", không người que (kênh thấy mặt)" : ""}, người que cao ${info.figureHeight} px${info.figureShrunk ? " (đã thu nhỏ để không chạm chữ)" : ""}.`,
      );
    return 0;
  } finally {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }
}

// so đường thật (thư mục tạm của macOS là liên kết /var → /private/var)
if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (e) => {
      if (e instanceof UserError) {
        if (parseArgs(process.argv.slice(2)).json) console.log(JSON.stringify({ error: e.message, errors: e.list, result: e.result || null }, null, 2));
        console.error("Lỗi: " + e.message);
        process.exitCode = 2;
      } else {
        console.error("Lỗi máy: " + (e && e.stack ? e.stack : e));
        process.exitCode = 1;
      }
    },
  );
}
