#!/usr/bin/env node
// Vẽ nhân vật người que và đồ vật của kênh từ MỘT bộ hình chung (tools/hinh-nguoi-que.mjs), rồi:
//   1. ghi file SVG từng tư thế + icon đầu vào assets/stickman/ (mã màu mặc định)
//   2. chép hình vào composition (dùng biến màu CSS, giữa các dấu NGUOI-QUE / DO-VAT):
//        compositions/stickman.html   — người que đè lên cảnh quay
//        compositions/canh-nen.html   — cảnh người que (nền màu kênh hoặc đè cảnh quay) + đồ vật
//        compositions/cover.html      — icon đầu dùng che mặt
//        compositions/bia.html        — ảnh bìa (người que + đồ vật)
//   3. vẽ ảnh tổng hợp docs/nguoi-que-va-do-vat.svg (xem nhanh mọi tư thế và đồ vật)
// Chạy lại bao nhiêu lần cũng cho cùng kết quả.  node tools/ve-nguoi-que.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HEX, PROPS, VB, figure, head, painter, poses } from "./hinh-nguoi-que.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HEX_P = painter("hex");
const VAR_P = painter("var");
const TEN = Object.fromEntries(Object.entries(poses(HEX_P)).map(([k, v]) => [k, v.ten]));

const haloFilter = (id) =>
  `<defs><filter id="${id}" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">` +
  `<feMorphology in="SourceAlpha" operator="dilate" radius="7" result="d"/>` +
  `<feFlood flood-color="${HEX.chu}"/><feComposite in2="d" operator="in" result="h"/>` +
  `<feGaussianBlur in="d" stdDeviation="8" result="b"/><feOffset in="b" dy="6" result="bo"/>` +
  `<feFlood flood-color="#000" flood-opacity="0.35"/><feComposite in2="bo" operator="in" result="s"/>` +
  `<feMerge><feMergeNode in="s"/><feMergeNode in="h"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;

// ---- 1. File SVG độc lập (Canva, thumbnail…) ----
for (const key of Object.keys(TEN)) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VB}" width="400" height="600">` +
    `<title>Người que — ${TEN[key]}</title>${haloFilter("vien-" + key)}${figure(HEX_P, key, { filterId: "vien-" + key })}</svg>\n`;
  writeFileSync(join(ROOT, "assets/stickman", key + ".svg"), svg);
}
const HEAD_VB = "112 12 176 196";
writeFileSync(
  join(ROOT, "assets/stickman/dau.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${HEAD_VB}" width="352" height="392"><title>Người que — icon che mặt</title>${head(HEX_P, "cuoi")}</svg>\n`,
);

// ---- 2. Chép vào composition ----
function inject(file, marker, html) {
  const path = join(ROOT, "compositions", file);
  if (!existsSync(path)) return console.warn("bỏ qua (chưa có):", file);
  const src = readFileSync(path, "utf8");
  const re = new RegExp(`(<!-- ${marker}:BAT-DAU -->)[\\s\\S]*?(<!-- ${marker}:KET-THUC -->)`);
  if (!re.test(src)) throw new Error(`Không thấy dấu ${marker} trong ${file}`);
  const out = src.replace(re, (_m, a, b) => `${a}\n${html}\n        ${b}`);
  if (out !== src) writeFileSync(path, out);
  console.log("đã cập nhật", file, `(${marker})`);
}

const poseBlocks = Object.keys(TEN)
  .map(
    (key) =>
      `        <svg class="sm-pose" data-pose="${key}" viewBox="${VB}" aria-label="Người que — ${TEN[key]}">${figure(VAR_P, key)}</svg>`,
  )
  .join("\n");
inject("stickman.html", "NGUOI-QUE", poseBlocks);
inject("canh-nen.html", "NGUOI-QUE", poseBlocks);
inject("bia.html", "NGUOI-QUE", poseBlocks);
inject(
  "cover.html",
  "NGUOI-QUE",
  `        <svg class="cv-head" viewBox="${HEAD_VB}" preserveAspectRatio="xMidYMid meet" aria-label="Người que — che mặt">${head(VAR_P, "cuoi")}</svg>`,
);
const propBlocks = Object.entries(PROPS)
  .map(([k, v]) => `          <g data-prop="${k}" data-box="${v.box.join(" ")}">${v.draw(VAR_P)}</g>`)
  .join("\n");
inject("canh-nen.html", "DO-VAT", propBlocks);
inject("bia.html", "DO-VAT", propBlocks);

// ---- 3. Ảnh tổng hợp cho README ----
const DARK = painter("hex", { nen: HEX.chu, chu: HEX.nen, nhan: HEX.nhan }); // người que nét sáng trên nền tối
const PROP_P = painter("hex");
const label = (x, y, t, size = 17) =>
  `<text x="${x}" y="${y}" fill="${HEX.chu}" font-family="Be Vietnam Pro, Arial, sans-serif" font-size="${size}" font-weight="700" text-anchor="middle">${t}</text>`;
const cells = [];
const poseKeys = Object.keys(TEN);
poseKeys.forEach((k, i) => {
  const x = (i % 6) * 200;
  const y = 70 + Math.floor(i / 6) * 330;
  cells.push(`<g transform="translate(${x + 10} ${y}) scale(0.45)">${figure(DARK, k)}</g>`, label(x + 100, y + 300, k));
});
const propKeys = Object.keys(PROPS);
const top0 = 70 + 2 * 330 + 60;
propKeys.forEach((k, i) => {
  const [x0, y0, x1] = PROPS[k].box;
  const s = Math.round(Math.min(150 / (x1 - x0), 170 / -y0) * 1000) / 1000;
  const cx = (i % 6) * 200 + 100;
  const base = top0 + Math.floor(i / 6) * 240 + 190;
  cells.push(
    `<g transform="translate(${Math.round(cx - ((x0 + x1) / 2) * s)} ${base}) scale(${s})">${PROPS[k].draw(PROP_P)}</g>`,
    label(cx, base + 32, k),
  );
});
const H = top0 + Math.ceil(propKeys.length / 6) * 240 + 20;
const sheet =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ${H}" width="1200" height="${H}">` +
  `<title>Người que và đồ vật</title><style>.sm-lot{display:none}</style>` +
  `<rect width="1200" height="${H}" fill="${HEX.nen}"/>` +
  label(600, 40, "Tư thế (pose)", 26) +
  label(600, top0 - 20, "Đồ vật (props)", 26) +
  cells.join("") +
  `</svg>\n`;
mkdirSync(join(ROOT, "docs"), { recursive: true });
writeFileSync(join(ROOT, "docs/nguoi-que-va-do-vat.svg"), sheet);
console.log(`xong: ${poseKeys.length} tư thế, ${propKeys.length} đồ vật, docs/nguoi-que-va-do-vat.svg`);
