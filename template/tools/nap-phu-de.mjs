#!/usr/bin/env node
// Nạp lời chép (transcript) vào phụ đề của clip.
//
//   node tools/nap-phu-de.mjs data/phu-de.json
//   node tools/nap-phu-de.mjs data/phu-de.json --tu-khoa "học lại, 90 ngày" --toi-da 4 --ky-tu 15 --gap 0.35
//
// File vào:
//   { "tu_khoa": ["học lại", "90 ngày"],            <- không bắt buộc
//     "cum": ["chịu khổ"],                          <- không bắt buộc: cụm không được cắt đôi (thêm vào danh sách từ ghép có sẵn)
//     "segments": [ { "start": 3.3, "end": 5.9, "text": "...",
//                     "words": [ { "start": 3.3, "end": 3.6, "text": "Bốn", "p": 0.98 }, ... ] } ] }
// Thời gian tính bằng giây, tính từ đầu clip.
//
// Kết quả: viết lại khối giữa <!-- PHU-DE:BAT-DAU --> và <!-- PHU-DE:KET-THUC -->
// trong compositions/captions.html. Mỗi nhóm là một dòng <p class="cg">, từ khoá là <b>.
// Lời chép rỗng → khối phụ đề rỗng (không bao giờ để sót phụ đề mẫu), thoát 0 kèm cảnh báo.
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { titleEnd as titleEndOf } from "./nap-cat.mjs";

// gap: chỗ nghỉ dài hơn ngần này (giây) mới tách nhóm (khoảng lặng giả ngắn hơn của máy chép không tách);
// joinGap: hai nhóm cách nhau dưới ngần này thì nối liền (không có khung trống); singleReach: chữ lẻ chỉ gộp sang nhóm cách ≤ ngần này.
export const DEFAULTS = { maxWords: 4, maxChars: 15, gap: 0.35, phraseGap: 0.6, doubt: 0.6, joinGap: 0.3, singleReach: 1.0, titleEnd: null };

/** Từ ghép hay gặp trong lời kể: không cắt đôi giữa hai chữ (cộng với `cum` của file và từ khoá). */
export const COMPOUNDS = [
  "điện thoại", "bây giờ", "mọi người", "gia đình", "tài chính", "con đường", "cố gắng", "vượt qua", "tiêu cực", "bỏ cuộc",
  "chịu khổ", "tốt nghiệp", "việc làm", "công việc", "thời gian", "cảm xúc", "tâm sự", "chia sẻ", "ghi âm", "dung lượng",
  "thay đổi", "đơn giản", "nương tựa", "cuộc sống", "kinh doanh", "tiền bạc", "trả nợ", "hôm nay", "ngày mai",
  "hôm qua", "buổi sáng", "buổi tối", "bạn bè", "vợ chồng", "con cái", "ba mẹ", "bố mẹ", "cha mẹ", "anh chị", "người lạ",
  "người ta", "chúng ta", "chúng tôi", "chúng mình", "các bạn", "cả nhà", "mắc cười", "thật sự", "có thể", "không thể",
  "bởi vì", "tại vì", "cho nên", "nhưng mà", "vì vậy", "thế nào", "như thế", "bao nhiêu", "bao giờ", "lúc nào", "tại sao",
  "cái gì", "điều gì", "ở đâu", "đâu đó", "một mình", "đúng không", "tự ti", "tự tin", "nói chuyện", "thất nghiệp",
  "đi làm", "học hành", "sức khoẻ", "sức khỏe", "bệnh viện", "ngân hàng", "khó khăn", "hạnh phúc", "buồn bã", "lo lắng",
  "sợ hãi", "xấu hổ", "nghề nghiệp", "nghề mới", "thu nhập", "chi tiêu", "tiết kiệm", "đầu tư", "mục tiêu", "kế hoạch",
  "hết sức", "rất là", "tất cả", "mỗi ngày", "ngày nào", "năm nay", "tháng này", "thời điểm", "lúc này", "kể từ",
];

const PUNCT = /[.,!?;:…"“”'‘’«»()\[\]—–-]/g;
export const norm = (s) => String(s).normalize("NFC").toLowerCase().replace(PUNCT, "").trim();
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const t2 = (n) => (Math.round(n * 100) / 100).toFixed(2);
// câu kết thúc bằng dấu câu (có thể theo sau là dấu đóng ngoặc/ngoặc kép)
export const endsPhrase = (t) => /[.,!?;:…—–]["”’»)\]]*$/.test(t);

// thời gian hợp lệ: số hữu hạn (hoặc chuỗi số); null/""/chữ → NaN để bị loại
const toTime = (v) => (typeof v === "number" || (typeof v === "string" && v.trim() !== "") ? Number(v) : NaN);

/** Gom, lọc và sắp xếp từ. `titleEnd`: bỏ từ kết thúc trước lúc thẻ tiêu đề tắt, từ vắt qua thì dời điểm đầu tới đó. */
export function collectWords(data, { titleEnd = null } = {}) {
  const words = [];
  (data && Array.isArray(data.segments) ? data.segments : []).forEach((seg, si) => {
    (seg && Array.isArray(seg.words) ? seg.words : []).forEach((w) => {
      const text = String((w && w.text) || "").normalize("NFC").trim();
      const start = toTime(w && w.start);
      const end = toTime(w && w.end);
      if (!text || !Number.isFinite(start) || !Number.isFinite(end) || end < start) return;
      if (Number.isFinite(titleEnd) && end <= titleEnd + 1e-9) return;
      const s0 = Number.isFinite(titleEnd) ? Math.max(start, titleEnd) : start;
      words.push({ text, start: s0, end, p: w.p, seg: si, key: false });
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

/** Đánh dấu chỗ nối giữa hai chữ của một từ ghép (COMPOUNDS + `cum`): w.glue = true nghĩa là không nên ngắt TRƯỚC w. */
export function markCompounds(words, extra = []) {
  const pairs = new Set();
  for (const c of [...COMPOUNDS, ...extra]) {
    const t = norm(c).split(/\s+/).filter(Boolean);
    for (let i = 1; i < t.length; i++) pairs.add(`${t[i - 1]} ${t[i]}`);
  }
  words.forEach((w, i) => {
    const prev = words[i - 1];
    w.glue = !!prev && prev.seg === w.seg && !endsPhrase(prev.text) && pairs.has(`${norm(prev.text)} ${norm(w.text)}`);
  });
  return words;
}

const COST = { group: 10, single: 30, compound: 50, phrase: 100 };

/** Chia một đoạn chảy liền (cùng đoạn, không dấu câu, chỗ nghỉ ≤ gap) thành nhóm vừa sức chứa, ít nhóm, không cắt giữa cụm. */
function splitRun(run, opt) {
  const n = run.length;
  const fits = (i, j) => j - i === 1 || (j - i <= opt.maxWords && charsOf(run.slice(i, j)) <= opt.maxChars);
  const breakCost = (j) => { // ngắt trước run[j]
    const w = run[j];
    return (w.phrase && run[j - 1].phrase === w.phrase ? COST.phrase : 0) + (w.glue ? COST.compound : 0);
  };
  const best = new Array(n + 1).fill(Infinity);
  const from = new Array(n + 1).fill(-1);
  best[0] = 0;
  for (let j = 1; j <= n; j++) {
    for (let i = j - 1; i >= 0 && j - i <= Math.max(1, opt.maxWords); i--) {
      if (!fits(i, j) || best[i] === Infinity) continue;
      const c = best[i] + COST.group + (j - i === 1 && n > 1 ? COST.single : 0) + (i > 0 ? breakCost(i) : 0);
      if (c < best[j]) { best[j] = c; from[j] = i; }
    }
  }
  const groups = [];
  for (let j = n; j > 0; j = from[j]) groups.unshift(run.slice(from[j], j));
  return groups;
}

/** Chia nhóm 2–4 từ: ngắt ở dấu câu, ranh giới đoạn, chỗ nghỉ > gap; trong mỗi đoạn chảy liền thì chia theo cụm (splitRun). */
export function groupWords(words, opt = DEFAULTS) {
  opt = { ...DEFAULTS, ...opt };
  const runs = [];
  words.forEach((w, i) => {
    const prev = words[i - 1];
    const flows = prev && w.seg === prev.seg && w.start - prev.end <= opt.gap && !endsPhrase(prev.text);
    if (flows) runs.at(-1).push(w);
    else runs.push([w]);
  });
  const groups = runs.flatMap((r) => splitRun(r, opt));

  // không để nhóm một chữ: gộp sang nhóm bên cạnh khi còn chỗ, hoặc mượn một chữ của nhóm bên cạnh (không cắt cụm, không qua dấu câu)
  const fits = (g) => g.length <= opt.maxWords && charsOf(g) <= opt.maxChars;
  const near = (a, b) => b[0].start - a[a.length - 1].end <= opt.singleReach;
  const cuts = (w) => w.glue || (w.phrase && w.phraseIdx > 0);
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (g.length !== 1 || groups.length === 1) continue;
    const p = groups[i - 1];
    const q = groups[i + 1];
    const w = g[0];
    const tryPrev = () => p && near(p, g) && fits([...p, w]) && (p.push(w), groups.splice(i, 1), i--, true);
    const tryNext = () => q && near(g, q) && fits([w, ...q]) && (q.unshift(w), groups.splice(i, 1), i--, true);
    const pl = p && p[p.length - 1];
    const stealPrev = () => p && p.length >= 3 && near(p, g) && !endsPhrase(pl.text) && !cuts(w) && !cuts(pl) && fits([pl, w]) && (g.unshift(p.pop()), true);
    const stealNext = () => q && q.length >= 3 && near(g, q) && !endsPhrase(w.text) && !cuts(q[1]) && fits([w, q[0]]) && (g.push(q.shift()), true);
    // chữ mở câu (nhóm trước hết câu) đi với nhóm sau; chữ kết câu đi với nhóm trước; giữa câu: nhóm trước rồi nhóm sau
    const order = p && endsPhrase(p[p.length - 1].text) && !endsPhrase(w.text) ? [tryNext, stealNext, tryPrev, stealPrev]
      : endsPhrase(w.text) ? [tryPrev, stealPrev, tryNext, stealNext] : [tryPrev, tryNext, stealPrev, stealNext];
    order.some((f) => f());
  }
  return groups;
}

/** Xuất các dòng HTML. */
export function renderLines(groups, opt = DEFAULTS) {
  opt = { ...DEFAULTS, ...opt };
  return groups.map((g, gi) => {
    const start = Number.isFinite(opt.titleEnd) ? Math.max(g[0].start, opt.titleEnd) : g[0].start;
    const next = groups[gi + 1];
    let end = Math.max(g[g.length - 1].end + 0.3, start + 0.4);
    if (next) {
      const ns = next[0].start;
      if (ns - end < opt.joinGap) end = ns; // khoảng trống ngắn: nối liền, không có khung trống giữa hai nhóm
      end = Math.min(end, ns);
    }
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
  const words = collectWords(data, { titleEnd: o.titleEnd });
  const allKeys = [...(Array.isArray(data && data.tu_khoa) ? data.tu_khoa : []), ...keyList];
  markKeywords(words, allKeys, o);
  markCompounds(words, Array.isArray(data && data.cum) ? data.cum : []);
  const groups = words.length ? groupWords(words, o) : [];
  return { words, groups, lines: renderLines(groups, o) };
}

// ---------------- dòng lệnh ----------------
function main(argv) {
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
  if (!argv.length || argv.includes("-h") || argv.includes("--help")) {
    console.log('Cách dùng: node tools/nap-phu-de.mjs <file.json> [--tu-khoa "a, b"] [--toi-da 4] [--ky-tu 15] [--gap 0.35]');
    return argv.length ? 0 : 1;
  }
  const opt = (name, def) => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
  };
  const o = { maxWords: Number(opt("--toi-da", DEFAULTS.maxWords)), maxChars: Number(opt("--ky-tu", DEFAULTS.maxChars)), gap: Number(opt("--gap", DEFAULTS.gap)) };
  if (!(o.maxWords >= 1) || !(o.maxChars >= 4) || !(o.gap >= 0)) {
    console.error("Lỗi: --toi-da phải ≥ 1, --ky-tu phải ≥ 4 và --gap phải là số giây ≥ 0.");
    return 2;
  }
  // thẻ tiêu đề: phụ đề không bao giờ bắt đầu trước lúc thẻ tắt (title.end trong data/cat.json, bỏ trống = start + 2,8 s)
  const catPath = join(ROOT, "data/cat.json");
  if (existsSync(catPath)) {
    try {
      const t = JSON.parse(readFileSync(catPath, "utf8")).title;
      const te = t ? titleEndOf(t) : null;
      if (Number.isFinite(te)) o.titleEnd = te;
    } catch (e) {
      console.error("Lỗi: không đọc được data/cat.json: " + e.message);
      return 2;
    }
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
  if (Number.isFinite(o.titleEnd)) console.log(`Phụ đề bắt đầu từ ${t2(o.titleEnd)}s (thẻ tiêu đề tắt).`);
  const singles = groups.filter((g) => g.length === 1);
  if (singles.length) {
    console.log(`Còn ${singles.length} nhóm một chữ (không gộp được mà không cắt cụm hay vượt --ky-tu): xem lại, chia lại câu trong file nếu cần:`);
    singles.forEach((g) => console.log(`  ${t2(g[0].start)}s  "${g[0].text}"`));
  }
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
