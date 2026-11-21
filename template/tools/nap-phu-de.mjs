#!/usr/bin/env node
// Nạp lời chép (transcript) vào phụ đề của clip.
//
//   node tools/nap-phu-de.mjs data/phu-de.json
//   node tools/nap-phu-de.mjs data/phu-de.json --tu-khoa "học lại, 90 ngày" --toi-da 4
//
// File vào có dạng:
//   { "tu_khoa": ["học lại", "90 ngày"],            <- không bắt buộc
//     "segments": [ { "start": 3.3, "end": 5.9, "text": "...",
//                     "words": [ { "start": 3.3, "end": 3.6, "text": "Bốn", "p": 0.98 }, ... ] } ] }
// Thời gian tính bằng giây, tính từ đầu clip.
//
// Kết quả: viết lại khối giữa <!-- PHU-DE:BAT-DAU --> và <!-- PHU-DE:KET-THUC -->
// trong compositions/captions.html. Mỗi nhóm 2–4 từ là một dòng <p>, từ khoá là <b>.
// Sau khi nạp, sửa chữ sai thì sửa thẳng trong captions.html (hoặc trong Studio).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
if (!args.length || args.includes("-h") || args.includes("--help")) {
  console.log("Cách dùng: node tools/nap-phu-de.mjs <file.json> [--tu-khoa \"a, b\"] [--toi-da 4] [--ky-tu 15]");
  process.exit(args.length ? 0 : 1);
}
function opt(name, def) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : def;
}
const file = resolve(args[0]);
const MAX_WORDS = Number(opt("--toi-da", 4));
const MAX_CHARS = Number(opt("--ky-tu", 15));
const GAP = 0.35; // nghỉ dài hơn thế này thì sang nhóm mới

const data = JSON.parse(readFileSync(file, "utf8"));
const keyList = [
  ...(Array.isArray(data.tu_khoa) ? data.tu_khoa : []),
  ...String(opt("--tu-khoa", ""))
    .split(",")
    .filter((s) => s.trim()),
];

const norm = (s) =>
  String(s)
    .normalize("NFC")
    .toLowerCase()
    .replace(/[.,!?;:…"“”'‘’()\[\]—–-]/g, "")
    .trim();
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const t2 = (n) => (Math.round(n * 100) / 100).toFixed(2);

// 1. gom từ
const words = [];
(data.segments || []).forEach((seg, si) => {
  (seg.words || []).forEach((w) => {
    const text = String(w.text || "").normalize("NFC").trim();
    if (!text) return;
    words.push({ text, start: Number(w.start), end: Number(w.end), p: w.p, seg: si, key: false });
  });
});
if (!words.length) {
  console.error("Không có từ nào trong file (cần segments[].words[]).");
  process.exit(1);
}

// 2. đánh dấu từ khoá (khớp cả cụm nhiều từ)
const keys = keyList.map((k) => norm(k).split(/\s+/).filter(Boolean)).filter((k) => k.length);
let phraseId = 0;
for (const k of keys) {
  for (let i = 0; i + k.length <= words.length; i++) {
    if (words[i].key) continue;
    if (k.every((tok, j) => norm(words[i + j].text) === tok)) {
      phraseId++;
      for (let j = 0; j < k.length; j++) {
        words[i + j].key = true;
        words[i + j].phrase = phraseId;
        words[i + j].phraseLen = k.length;
        words[i + j].phraseIdx = j;
      }
    }
  }
}

// 3. chia nhóm 2–4 từ
const groups = [];
let cur = [];
const endsPhrase = (t) => /[.,!?;:…—]$/.test(t);
words.forEach((w, i) => {
  const prev = words[i - 1];
  const chars = cur.reduce((n, x) => n + x.text.length + 1, 0);
  // không cắt giữa một cụm từ khoá; nếu cả cụm không vừa nhóm hiện tại thì sang nhóm mới
  const insidePhrase = w.phrase && prev && prev.phrase === w.phrase;
  let need = 1;
  let needChars = w.text.length;
  if (w.phrase && w.phraseIdx === 0) {
    const ph = words.slice(i, i + w.phraseLen);
    need = ph.length;
    needChars = ph.reduce((n, x) => n + x.text.length + 1, 0) - 1;
  }
  const brk =
    cur.length === 0 || insidePhrase
      ? false
      : cur.length + need > MAX_WORDS ||
        chars + needChars > MAX_CHARS ||
        w.seg !== prev.seg ||
        w.start - prev.end > GAP ||
        endsPhrase(prev.text);
  if (brk) {
    groups.push(cur);
    cur = [];
  }
  cur.push(w);
});
if (cur.length) groups.push(cur);

// gộp nhóm chỉ 1 từ ngắn vào nhóm trước nếu liền mạch
for (let i = groups.length - 1; i > 0; i--) {
  const g = groups[i];
  const p = groups[i - 1];
  if (
    g.length === 1 &&
    p.length < MAX_WORDS &&
    g[0].seg === p[p.length - 1].seg &&
    g[0].start - p[p.length - 1].end <= GAP &&
    !endsPhrase(p[p.length - 1].text)
  ) {
    p.push(...g);
    groups.splice(i, 1);
  }
}

// 4. xuất HTML
const lines = groups.map((g, gi) => {
  const start = g[0].start;
  const next = groups[gi + 1];
  let end = g[g.length - 1].end + 0.3;
  if (next) end = Math.min(end, next[0].start - 0.02);
  end = Math.max(end, start + 0.4);
  const inner = g
    .map((w) => {
      const tag = w.key ? "b" : "span";
      const p = typeof w.p === "number" && w.p < 0.6 ? ` data-p="${w.p}"` : "";
      return `<${tag} data-s="${t2(w.start)}"${p}>${esc(w.text)}</${tag}>`;
    })
    .join(" ");
  return `          <p class="cg" data-s="${t2(start)}" data-e="${t2(end)}">${inner}</p>`;
});

const capPath = join(ROOT, "compositions/captions.html");
const src = readFileSync(capPath, "utf8");
const re = /(<!-- PHU-DE:BAT-DAU -->)[\s\S]*?(\n\s*<!-- PHU-DE:KET-THUC -->)/;
if (!re.test(src)) throw new Error("Không thấy dấu PHU-DE trong captions.html");
writeFileSync(capPath, src.replace(re, `$1\n${lines.join("\n")}$2`));

const doubt = words.filter((w) => typeof w.p === "number" && w.p < 0.6);
console.log(`Đã nạp ${words.length} từ thành ${groups.length} nhóm phụ đề vào compositions/captions.html`);
console.log(`Từ khoá tô vàng: ${words.filter((w) => w.key).length} từ`);
if (doubt.length) {
  console.log("Nên nghe lại các từ máy chép chưa chắc:");
  doubt.forEach((w) => console.log(`  ${t2(w.start)}s  "${w.text}"  (độ chắc ${w.p})`));
}
const last = groups[groups.length - 1];
console.log(`Phụ đề kết thúc lúc ${t2(last[last.length - 1].end)}s — nhớ chỉnh data-duration của clip cho khớp.`);
