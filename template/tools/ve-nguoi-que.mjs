#!/usr/bin/env node
// Vẽ nhân vật người que của kênh từ MỘT bộ toạ độ chung, rồi:
//   1. ghi 5 file SVG tư thế + 1 file đầu (icon che mặt) vào assets/stickman/
//   2. chép cùng hình vẽ vào compositions/stickman.html và compositions/cover.html
//      (giữa hai dấu <!-- NGUOI-QUE:BAT-DAU --> ... <!-- NGUOI-QUE:KET-THUC -->)
// Sửa hình thì sửa file này rồi chạy:  node tools/ve-nguoi-que.mjs
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// Màu theo VAI TRÒ (giống style.css): nhan = nét nhấn, nen = nét/mực, chu = mặt + quầng sáng.
// File SVG độc lập dùng mã màu mặc định; hình chép vào composition dùng biến CSS
// (style="stroke: var(--mau-nen)") để đổi theo màu kênh trong data/kenh.json.
const HEX = { nhan: "#FFD23F", nen: "#15171C", chu: "#FFF8EA" };
let MODE = "hex"; // "hex" | "var"
const paint = (o) =>
  MODE === "hex"
    ? Object.entries(o).map(([k, r]) => `${k}="${HEX[r]}"`).join(" ")
    : `style="${Object.entries(o).map(([k, r]) => `${k}: var(--mau-${r})`).join("; ")}"`;

const W = 12; // nét thân
const VB = "0 0 400 600";

const line = (d, w = W, role = "nen") =>
  `<path d="${d}" fill="none" ${paint({ stroke: role })} stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot = (x, y, r, role = "nen") => `<circle cx="${x}" cy="${y}" r="${r}" ${paint({ fill: role })}/>`;
// nét nhấn có viền mực bên dưới để đọc được trên nền sáng lẫn tối
const accent = (d, w = 9) => line(d, w + 9, "nen") + line(d, w, "nhan");

// ---- Đầu: tròn, kính tròn, một lọn tóc dựng (đặc điểm nhận diện của nhân vật) ----
const MOUTH = () => ({
  cuoi: line("M182 170 Q200 184 218 170", 7),
  ke: line("M184 172 Q200 180 216 172", 7),
  mo: `<path d="M178 166 Q200 200 222 166 Z" ${paint({ fill: "nen", stroke: "nen" })} stroke-width="5" stroke-linejoin="round"/>`,
  ngo: line("M184 176 Q192 170 200 176 Q208 182 216 176", 6),
});
function head(mouth = "cuoi") {
  return [
    line("M196 64 C186 26 226 12 238 38", 10), // lọn tóc
    `<circle cx="200" cy="130" r="68" ${paint({ fill: "chu", stroke: "nen" })} stroke-width="${W}"/>`,
    // kính tròn
    `<circle cx="172" cy="128" r="20" ${paint({ fill: "chu", stroke: "nen" })} stroke-width="7"/>`,
    `<circle cx="228" cy="128" r="20" ${paint({ fill: "chu", stroke: "nen" })} stroke-width="7"/>`,
    line("M192 126 Q200 119 208 126", 6),
    dot(174, 130, 5.5),
    dot(226, 130, 5.5),
    MOUTH()[mouth],
  ].join("");
}

const BODY = () => line("M200 198 L200 398");
const LEGS = () => line("M200 398 L160 556 L136 560") + line("M200 398 L240 556 L264 560");
const ARM_DOWN_L = () => line("M200 252 L160 322 L152 392") + dot(152, 392, 10);

// Mỗi tư thế: tay trái, tay phải (nhóm có thể xoay quanh khuỷu), miệng, phụ kiện.
// Toạ độ khuỷu ghi trong data-* để file composition biết tâm xoay.
const makePoses = () => ({
  dung_ke: {
    ten: "Đứng kể",
    mouth: "ke",
    armL: ARM_DOWN_L(),
    armR: { shoulder: "M200 252 L258 318", elbow: [258, 318], fore: line("M258 318 L300 262") + dot(300, 262, 11) },
    extra: "",
  },
  chi_tay: {
    ten: "Chỉ tay",
    mouth: "cuoi",
    armL: ARM_DOWN_L(),
    armR: {
      shoulder: "M200 252 L272 214",
      elbow: [272, 214],
      fore: line("M272 214 L338 166") + dot(338, 166, 10) + line("M338 166 L366 146", 9),
    },
    extra: "",
  },
  vay: {
    ten: "Vẫy tay",
    mouth: "mo",
    armL: ARM_DOWN_L(),
    armR: {
      shoulder: "M200 252 L274 232",
      elbow: [274, 232],
      fore: line("M274 232 L300 150") + dot(300, 146, 14) + accent("M330 120 Q342 136 334 156", 6) + accent("M350 106 Q368 134 354 166", 6),
    },
    extra: "",
  },
  gai_dau: {
    ten: "Gãi đầu",
    mouth: "ngo",
    armL: line("M200 252 L150 304 L188 350") + dot(188, 350, 10), // chống hông
    armR: { shoulder: "M200 252 L292 262", elbow: [292, 262], fore: line("M292 262 L262 84") + dot(262, 82, 11) },
    extra: `<g class="sm-fx">${accent("M304 40 C304 14 344 14 344 40 C344 58 324 60 324 80", 8)}${dot(324, 100, 9, "nen")}${dot(324, 100, 5, "nhan")}</g>`,
  },
  gio_tay: {
    ten: "Giơ tay mừng",
    mouth: "mo",
    armL: line("M200 252 L130 200 L104 112") + dot(104, 110, 12),
    armR: { shoulder: "M200 252 L270 200", elbow: [270, 200], fore: line("M270 200 L296 112") + dot(296, 110, 12) },
    extra: `<g class="sm-fx">${accent("M80 74 L58 52", 7)}${accent("M72 112 L42 112", 7)}${accent("M320 74 L342 52", 7)}${accent("M328 112 L358 112", 7)}</g>`,
  },
});

const TEN = Object.fromEntries(Object.entries(makePoses()).map(([k, p]) => [k, p.ten]));

function figure(key, { withFilter }) {
  const p = makePoses()[key];
  const [ex, ey] = p.armR.elbow;
  const body = [
    `<g class="sm-legs">${LEGS()}</g>`,
    `<g class="sm-torso">${BODY()}</g>`,
    `<g class="sm-arm-l">${p.armL}</g>`,
    `<g class="sm-arm-r">${line(p.armR.shoulder)}<g class="sm-fore-r" data-ex="${ex}" data-ey="${ey}">${p.armR.fore}</g></g>`,
    `<g class="sm-head">${head(p.mouth)}</g>`,
    p.extra,
  ].join("");
  const filterAttr = withFilter ? ` filter="url(#vien-${key})"` : "";
  return `<g class="sm-fig"${filterAttr}>${body}</g>`;
}

const haloFilter = (id) =>
  `<defs><filter id="${id}" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">` +
  `<feMorphology in="SourceAlpha" operator="dilate" radius="7" result="d"/>` +
  `<feFlood flood-color="${HEX.chu}"/><feComposite in2="d" operator="in" result="h"/>` +
  `<feGaussianBlur in="d" stdDeviation="8" result="b"/><feOffset in="b" dy="6" result="bo"/>` +
  `<feFlood flood-color="#000" flood-opacity="0.35"/><feComposite in2="bo" operator="in" result="s"/>` +
  `<feMerge><feMergeNode in="s"/><feMergeNode in="h"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;

// ---- 1. File SVG độc lập (dùng được ở mọi nơi: Canva, thumbnail...) ----
for (const key of Object.keys(TEN)) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VB}" width="400" height="600">` +
    `<title>Người que — ${TEN[key]}</title>${haloFilter("vien-" + key)}${figure(key, { withFilter: true })}</svg>\n`;
  writeFileSync(join(ROOT, "assets/stickman", key + ".svg"), svg);
}
// icon đầu (che mặt)
const HEAD_VB = "112 12 176 196";
writeFileSync(
  join(ROOT, "assets/stickman/dau.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${HEAD_VB}" width="352" height="392"><title>Người que — icon che mặt</title>${head("cuoi")}</svg>\n`,
);

// ---- 2. Chép vào composition (màu theo biến CSS của kênh) ----
MODE = "var";
function inject(file, html) {
  const path = join(ROOT, "compositions", file);
  if (!existsSync(path)) return console.warn("bỏ qua (chưa có):", file);
  const src = readFileSync(path, "utf8");
  const re = /(<!-- NGUOI-QUE:BAT-DAU -->)[\s\S]*?(<!-- NGUOI-QUE:KET-THUC -->)/;
  if (!re.test(src)) throw new Error("Không thấy dấu NGUOI-QUE trong " + file);
  writeFileSync(path, src.replace(re, (_m, a, b) => `${a}\n${html}\n        ${b}`));
  console.log("đã cập nhật", file);
}

const poseBlocks = Object.keys(TEN)
  .map(
    (key) =>
      `        <svg class="sm-pose" data-pose="${key}" viewBox="${VB}" aria-label="Người que — ${TEN[key]}">${figure(key, { withFilter: false })}</svg>`,
  )
  .join("\n");
inject("stickman.html", poseBlocks);
inject(
  "cover.html",
  `        <svg class="cv-head" viewBox="${HEAD_VB}" preserveAspectRatio="xMidYMid meet" aria-label="Người que — che mặt">${head("cuoi")}</svg>`,
);
console.log("xong: 5 tư thế + icon đầu trong assets/stickman/");
