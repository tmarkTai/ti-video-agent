#!/usr/bin/env node
// Nạp lời chép (transcript) vào phụ đề của clip.
//
//   node tools/nap-phu-de.mjs data/phu-de.json
//   node tools/nap-phu-de.mjs data/phu-de.json --tu-khoa "học lại, 90 ngày" --toi-da 4 --ky-tu 15
//
// File vào:
//   { "tu_khoa": ["học lại", "90 ngày"],            <- không bắt buộc
//     "segments": [ { "start": 3.3, "end": 5.9, "text": "...",
//                     "words": [ { "start": 3.3, "end": 3.6, "text": "Bốn", "p": 0.98 }, ... ] } ] }
// Thời gian tính bằng giây, tính từ đầu clip.
//
// Kết quả: viết lại khối giữa <!-- PHU-DE:BAT-DAU --> và <!-- PHU-DE:KET-THUC -->
// trong compositions/captions.html. Mỗi nhóm là một dòng <p class="cg">, từ khoá là <b>.
// Lời chép rỗng → khối phụ đề rỗng (không bao giờ để sót phụ đề mẫu), thoát 0 kèm cảnh báo.
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULTS = { maxWords: 4, maxChars: 15, gap: 0.35, phraseGap: 0.6, doubt: 0.6 };

const PUNCT = /[.,!?;:…"“”'‘’«»()\[\]—–-]/g;
export const norm = (s) => String(s).normalize("NFC").toLowerCase().replace(PUNCT, "").trim();
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const t2 = (n) => (Math.round(n * 100) / 100).toFixed(2);
// câu kết thúc bằng dấu câu (có thể theo sau là dấu đóng ngoặc/ngoặc kép)
export const endsPhrase = (t) => /[.,!?;:…—–]["”’»)\]]*$/.test(t);

// thời gian hợp lệ: số hữu hạn (hoặc chuỗi số); null/""/chữ → NaN để bị loại
const toTime = (v) => (typeof v === "number" || (typeof v === "string" && v.trim() !== "") ? Number(v) : NaN);

/** Gom, lọc và sắp xếp từ. */
export function collectWords(data) {
  const words = [];
  (data && Array.isArray(data.segments) ? data.segments : []).forEach((seg, si) => {
    (seg && Array.isArray(seg.words) ? seg.words : []).forEach((w) => {
      const text = String((w && w.text) || "").normalize("NFC").trim();
      const start = toTime(w && w.start);
      const end = toTime(w && w.end);
      if (!text || !Number.isFinite(start) || !Number.isFinite(end) || end < start) return;
      words.push({ text, start, end, p: w.p, seg: si, key: false });
    });
  });
  words.sort((a, b) => a.start - b.start || a.seg - b.seg);
  return words;
}

/** Đánh dấu cụm từ khoá: không vượt qua ranh giới đoạn, không qua chỗ nghỉ dài. */
export function markKeywords(words, keyList, opt = DEFAULTS) {
  const keys = keyList.map((k) => norm(k).split(/\s+/).filter(Boolean)).filter((k) => k.length);
  let phraseId = 0;
  for (const k of keys) {
    for (let i = 0; i + k.length <= words.length; i++) {
      if (words.slice(i, i + k.length).some((w) => w.key)) continue;
      let ok = true;
      for (let j = 0; j < k.length && ok; j++) {
        const w = words[i + j];
        if (norm(w.text) !== k[j]) ok = false;
        else if (j > 0) {
          const prev = words[i + j - 1];
          if (w.seg !== prev.seg || w.start - prev.end > opt.phraseGap) ok = false;
        }
      }
      if (!ok) continue;
      phraseId++;
      for (let j = 0; j < k.length; j++) {
        Object.assign(words[i + j], { key: true, phrase: phraseId, phraseLen: k.length, phraseIdx: j });
      }
    }
  }
  return words;
}

const charsOf = (ws) => ws.reduce((n, x) => n + x.text.length, 0) + Math.max(0, ws.length - 1);

/** Chia nhóm 2–4 từ. */
export function groupWords(words, opt = DEFAULTS) {
  const groups = [];
  let cur = [];
  words.forEach((w, i) => {
    const prev = words[i - 1];
    let brk = false;
    if (cur.length) {
      const flows = w.seg === prev.seg && w.start - prev.end <= opt.gap && !endsPhrase(prev.text);
      const insidePhrase = w.phrase && prev.phrase === w.phrase;
      if (insidePhrase) {
        // giữ cụm từ khoá liền nhau; cụm dài hơn sức chứa một nhóm thì được cắt
        brk = cur.length >= opt.maxWords || charsOf(cur) + 1 + w.text.length > opt.maxChars;
      } else {
        let need = [w];
        if (w.phrase && w.phraseIdx === 0) need = words.slice(i, i + Math.min(w.phraseLen, opt.maxWords));
        brk =
          !flows ||
          cur.length + need.length > opt.maxWords ||
          charsOf(cur) + 1 + charsOf(need) > opt.maxChars;
      }
    }
    if (brk) {
      groups.push(cur);
      cur = [];
    }
    cur.push(w);
  });
  if (cur.length) groups.push(cur);

  // gộp nhóm chỉ có 1 từ vào nhóm trước nếu liền mạch và còn chỗ (tôn trọng --ky-tu)
  for (let i = groups.length - 1; i > 0; i--) {
    const g = groups[i];
    const p = groups[i - 1];
    const last = p[p.length - 1];
    if (
      g.length === 1 &&
      p.length < opt.maxWords &&
      g[0].seg === last.seg &&
      g[0].start - last.end <= opt.gap &&
      !endsPhrase(last.text) &&
      charsOf([...p, g[0]]) <= opt.maxChars
    ) {
      p.push(g[0]);
      groups.splice(i, 1);
    }
  }
  return groups;
}

/** Xuất các dòng HTML. */
export function renderLines(groups, opt = DEFAULTS) {
  return groups.map((g, gi) => {
    const start = g[0].start;
    const next = groups[gi + 1];
    let end = g[g.length - 1].end + 0.3;
    if (next) end = Math.min(end, next[0].start - 0.02);
    end = Math.max(end, start + 0.4);
    const inner = g
      .map((w) => {
        const tag = w.key ? "b" : "span";
        const p = typeof w.p === "number" && w.p < opt.doubt ? ` data-p="${w.p}"` : "";
        return `<${tag} data-s="${t2(w.start)}"${p}>${esc(w.text)}</${tag}>`;
      })
      .join(" ");
    return `          <p class="cg" data-s="${t2(start)}" data-e="${t2(end)}">${inner}</p>`;
  });
}

/** Thay khối phụ đề trong HTML (dùng hàm thay thế: chữ "$&", "$1" trong lời không làm hỏng file). */
export function applyCaptions(html, lines) {
  const re = /(<!-- PHU-DE:BAT-DAU -->)[\s\S]*?(\n[ \t]*<!-- PHU-DE:KET-THUC -->)/;
  if (!re.test(html)) throw new Error("Không thấy dấu PHU-DE:BAT-DAU / PHU-DE:KET-THUC trong captions.html");
  return html.replace(re, (_m, a, b) => a + (lines.length ? "\n" + lines.join("\n") : "") + b);
}

export function buildCaptions(data, keyList = [], opt = {}) {
  const o = { ...DEFAULTS, ...opt };
  const words = collectWords(data);
  const allKeys = [...(Array.isArray(data && data.tu_khoa) ? data.tu_khoa : []), ...keyList];
  markKeywords(words, allKeys, o);
  const groups = words.length ? groupWords(words, o) : [];
  return { words, groups, lines: renderLines(groups, o) };
}

// ---------------- dòng lệnh ----------------
function main(argv) {
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
  if (!argv.length || argv.includes("-h") || argv.includes("--help")) {
    console.log('Cách dùng: node tools/nap-phu-de.mjs <file.json> [--tu-khoa "a, b"] [--toi-da 4] [--ky-tu 15]');
    return argv.length ? 0 : 1;
  }
  const opt = (name, def) => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
  };
  const o = { maxWords: Number(opt("--toi-da", DEFAULTS.maxWords)), maxChars: Number(opt("--ky-tu", DEFAULTS.maxChars)) };
  if (!(o.maxWords >= 1) || !(o.maxChars >= 4)) {
    console.error("Lỗi: --toi-da phải ≥ 1 và --ky-tu phải ≥ 4.");
    return 2;
  }
  let data;
  try {
    data = JSON.parse(readFileSync(resolve(argv[0]), "utf8"));
  } catch (e) {
    console.error("Lỗi: không đọc được file lời chép: " + e.message);
    return 2;
  }
  const keys = String(opt("--tu-khoa", "")).split(",").filter((s) => s.trim());
  const { words, groups, lines } = buildCaptions(data, keys, o);
  const capPath = join(ROOT, "compositions/captions.html");
  writeFileSync(capPath, applyCaptions(readFileSync(capPath, "utf8"), lines));
  if (!words.length) {
    console.warn("Cảnh báo: lời chép không có từ nào hợp lệ — đã để trống phụ đề.");
    return 0;
  }
  console.log(`Đã nạp ${words.length} từ thành ${groups.length} nhóm phụ đề vào compositions/captions.html`);
  console.log(`Từ khoá tô màu nhấn: ${words.filter((w) => w.key).length} từ`);
  const doubt = words.filter((w) => typeof w.p === "number" && w.p < DEFAULTS.doubt);
  if (doubt.length) {
    console.log("Nên nghe lại các từ máy chép chưa chắc:");
    doubt.forEach((w) => console.log(`  ${t2(w.start)}s  "${w.text}"  (độ chắc ${w.p})`));
  }
  const last = groups[groups.length - 1];
  console.log(`Phụ đề kết thúc lúc ${t2(last[last.length - 1].end)}s.`);
  return 0;
}

// so đường thật (thư mục tạm của macOS là liên kết /var → /private/var)
if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
