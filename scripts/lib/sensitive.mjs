import { readFileSync } from "node:fs";

export const GAP_ACROSS_SEGMENTS = 0.6; // nối hai câu liền nhau khi khe giữa từ cuối và từ đầu < 0,6 s
export const PAD_BEFORE = 0.05;
export const PAD_AFTER = 0.08;
const CONTEXT_WORDS = 5; // mỗi phía
const TIERS = ["A", "B", "C"];
const ACTIONS = ["canh_bao", "de_nghi_che", "chi_ghi_chu"];
const r3 = (x) => Math.round(x * 1000) / 1000;

/**
 * Chuẩn một từ để so khớp: NFC, chữ thường, bỏ mọi ký tự không phải chữ/số (dấu câu). `loose`: bỏ cả dấu thanh/mũ và đổi đ → d.
 * Chuỗi rỗng nghĩa là "không phải từ" (chỉ có dấu câu).
 */
export function normalizeWord(w, { loose = false } = {}) {
  let s = String(w ?? "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  if (loose) s = s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").normalize("NFC").replace(/[^\p{L}\p{N}]/gu, "");
  return s;
}

const tokensOf = (phrase, loose) => String(phrase).split(/\s+/).map((t) => normalizeWord(t, { loose })).filter(Boolean);

/**
 * Nạp và kiểm danh sách từ nhạy cảm: [{tier:"A|B|C", category, patterns:[…], note?, action, loose?}].
 * Trả mảng đã chuẩn hoá (thêm `tokens` cho từng pattern). Ném lỗi tiếng Việt khi sai dạng.
 */
export function loadList(raw) {
  if (!Array.isArray(raw)) throw new Error("Danh sách từ nhạy cảm phải là một mảng JSON");
  // Mục có `giai_doan` là nhóm từ cấm theo giai đoạn (cờ 1, flags.mjs scanText), không phải từ nhạy cảm (cờ 9).
  return raw.map((e, i) => [e, i]).filter(([e]) => !(e && typeof e === "object" && typeof e.giai_doan === "string")).map(([e, i]) => {
    const w = `Mục ${i + 1} của danh sách từ nhạy cảm`;
    if (!e || typeof e !== "object") throw new Error(`${w}: phải là object`);
    if (!TIERS.includes(e.tier)) throw new Error(`${w}: tier phải là A, B hoặc C (nhận ${JSON.stringify(e.tier)})`);
    if (!ACTIONS.includes(e.action)) throw new Error(`${w}: action phải là ${ACTIONS.join(", ")} (nhận ${JSON.stringify(e.action)})`);
    if (!Array.isArray(e.patterns) || !e.patterns.length) throw new Error(`${w}: patterns phải là mảng không rỗng`);
    const loose = e.loose === true;
    const patterns = e.patterns.map((p) => {
      const tokens = typeof p === "string" ? tokensOf(p, loose) : [];
      if (!tokens.length) throw new Error(`${w}: pattern ${JSON.stringify(p)} không có chữ nào để so khớp`);
      return { text: p, tokens };
    });
    return { tier: e.tier, category: String(e.category ?? ""), note: String(e.note ?? ""), action: e.action, loose, patterns };
  });
}

export function readList(file) {
  let raw;
  try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw new Error(`Không đọc được danh sách từ nhạy cảm ${file}: ${e.message}`); }
  return loadList(raw);
}

/** Danh sách từ phẳng: [{text, start, end, seg}] — từ có mốc theo bản chép; câu không có mốc từng từ thì chia đều thời gian trong câu. */
function flatten(segments) {
  const out = [];
  (Array.isArray(segments) ? segments : []).forEach((s, seg) => {
    if (!s || typeof s !== "object") return;
    const words = Array.isArray(s.words) && s.words.length ? s.words : null;
    if (words) {
      for (const w of words) if (w && typeof w.text === "string" && normalizeWord(w.text) !== "" && Number.isFinite(w.start) && Number.isFinite(w.end)) out.push({ text: w.text, start: w.start, end: w.end, seg });
      return;
    }
    const toks = String(s.text ?? "").split(/\s+/).filter((t) => normalizeWord(t) !== "");
    if (!toks.length) return;
    const a = Number.isFinite(s.start) ? s.start : null;
    const b = Number.isFinite(s.end) ? s.end : a;
    toks.forEach((t, i) => {
      const step = a === null ? 0 : (b - a) / toks.length;
      out.push({ text: t, start: a === null ? null : a + i * step, end: a === null ? null : a + (i + 1) * step, seg });
    });
  });
  return out;
}

function matchAt(flat, i, tokens, getNorm) {
  for (let k = 0; k < tokens.length; k++) {
    const w = flat[i + k];
    if (!w || getNorm(w) !== tokens[k]) return false;
    if (k > 0) {
      const prev = flat[i + k - 1];
      if (w.seg !== prev.seg) {
        if (prev.end === null || w.start === null) return false;
        if (!(w.start - prev.end < GAP_ACROSS_SEGMENTS)) return false;
      }
    }
  }
  return true;
}

function findHits(flat, list, source, { duration = Infinity } = {}) {
  const raw = [];
  const normal = flat.map((w) => normalizeWord(w.text));
  const looseN = flat.map((w) => normalizeWord(w.text, { loose: true }));
  for (const e of list) {
    for (const p of e.patterns) {
      const n = p.tokens.length;
      for (let i = 0; i + n <= flat.length; i++) {
        if (!matchAt(flat, i, p.tokens, (w) => (e.loose ? looseN : normal)[flat.indexOf(w)])) continue;
        raw.push({ e, p, i, j: i + n - 1 });
      }
    }
  }
  // cụm dài nhất thắng: bỏ hit nằm trọn trong một hit khác dài hơn
  const kept = raw.filter((a) => !raw.some((b) => b !== a && b.i <= a.i && b.j >= a.j && (b.j - b.i) > (a.j - a.i)));
  const seen = new Set();
  const hits = [];
  for (const { e, p, i, j } of kept) {
    const key = `${e.category}|${i}|${j}`; // hai pattern chuẩn hoá về cùng chuỗi chỉ ra một hit (giữ pattern đứng trước)
    if (seen.has(key)) continue;
    seen.add(key);
    const first = flat[i];
    const last = flat[j];
    const timed = first.start !== null && last.end !== null;
    const lo = Math.max(0, i - CONTEXT_WORDS);
    const hi = Math.min(flat.length - 1, j + CONTEXT_WORDS);
    hits.push({
      tier: e.tier, category: e.category, pattern: p.text, action: e.action, note: e.note,
      start: timed ? r3(Math.max(0, first.start - PAD_BEFORE)) : null,
      end: timed ? r3(Math.min(duration, last.end + PAD_AFTER)) : null,
      words: flat.slice(i, j + 1).map((w) => w.text),
      context: flat.slice(lo, hi + 1).map((w) => w.text).join(" "),
      source,
      ...(e.loose ? { loose: true } : {}),
    });
  }
  return hits;
}

const countsOf = (hits) => hits.reduce((c, h) => { c[h.tier]++; return c; }, { A: 0, B: 0, C: 0 });
const byTime = (a, b) => (a.start === null) - (b.start === null) || (a.start ?? 0) - (b.start ?? 0);
const result = (hits) => { hits.sort(byTime); return { hits, counts: countsOf(hits) }; };

/** Quét bản chép lời ({segments:[{start,end,text,words:[{start,end,text}]}]}). Không bao giờ ném lỗi vì dữ liệu rỗng/thiếu. */
export function scanTranscript(transcript, list, opts = {}) {
  return result(findHits(flatten(transcript?.segments), list, "transcript", opts));
}

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ");

/** Các nhóm phụ đề của compositions/captions.html: [{start, end, text}]. */
export function captionGroupsFromHtml(html) {
  return [...String(html).matchAll(/<p class="cg" data-s="([\d.]+)"(?:\s+data-e="([\d.]+)")?[^>]*>(.*?)<\/p>/gs)]
    .map((m) => ({ start: Number(m[1]), end: m[2] === undefined ? Number(m[1]) + 1 : Number(m[2]), text: decode(m[3].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() }));
}

/** Quét phụ đề: HTML (nhóm cg, mốc từng từ chia đều trong nhóm) hoặc phu-de.json ({segments:[…]}, có mốc từng từ thì dùng). */
export function scanCaptionGroups(input, list, opts = {}) {
  let segments;
  if (typeof input === "string") {
    const t = input.trim();
    if (t.startsWith("{") || t.startsWith("[")) {
      let j;
      try { j = JSON.parse(t); } catch { j = null; }
      segments = Array.isArray(j) ? j : j?.segments;
    } else segments = captionGroupsFromHtml(input);
  } else segments = Array.isArray(input) ? input : input?.segments;
  return result(findHits(flatten(segments), list, "caption", opts));
}

/** Quét một chuỗi chữ (tiêu đề, caption): không có mốc thời gian. */
export function scanText(text, list) {
  return result(findHits(flatten([{ text: String(text ?? "") }]), list, "text"));
}

/** Quét tất cả nguồn đưa vào ({transcript, captions, text}); gộp hit, cộng counts. */
export function scan({ transcript, captions, text } = {}, list, opts = {}) {
  const hits = [];
  if (transcript !== undefined) hits.push(...scanTranscript(transcript, list, opts).hits);
  if (captions !== undefined) hits.push(...scanCaptionGroups(captions, list, opts).hits);
  if (text !== undefined) hits.push(...scanText(text, list).hits);
  return result(hits);
}

// ---------- che chữ trong phụ đề ----------

const DEFAULT_MASK = { sep: " ", suffix: "…" };

function styleOf(maskStyle) {
  if (maskStyle === undefined || maskStyle === "first_letters") return { kind: "letters", ...DEFAULT_MASK };
  if (maskStyle === "stars") return { kind: "stars" };
  if (maskStyle && typeof maskStyle === "object") return { kind: "letters", ...DEFAULT_MASK, ...maskStyle };
  throw new Error(`maskStyle không hợp lệ: ${JSON.stringify(maskStyle)} (first_letters, stars, hoặc {sep, suffix})`);
}

/**
 * Che cụm trong chữ phụ đề: mỗi từ chỉ còn chữ cái đầu, nối bằng `sep` rồi thêm `suffix` (mặc định " " và "…": "nợ xấu" → "n x…").
 * `hit` = {pattern, words, loose?} của sensitive-scan. Giữ nguyên chữ HOA của chữ cái đầu, dấu câu liền sau cụm và phần còn lại.
 * Cụm bị tách qua hai nhóm phụ đề: nhóm kết thúc bằng phần ĐẦU của cụm che phần đó; nhóm bắt đầu bằng phần CUỐI của cụm che phần đó
 * (`partial: false` để tắt). `html: true` giữ thẻ (che từng từ trong thẻ). Không thấy cụm thì trả nguyên văn (đã chuẩn NFC).
 */
export function maskCaptionText(text, hit, { maskStyle, partial = true, html = false } = {}) {
  const style = styleOf(maskStyle);
  const src = String(text ?? "").normalize("NFC");
  const loose = hit?.loose === true;
  const ptoks = tokensOf(hit?.pattern ?? (hit?.words ?? []).join(" "), loose);
  if (!ptoks.length) return src;

  // token = đoạn chữ liền nhau (ngoài thẻ HTML); core = từ chữ/số đầu tới chữ/số cuối của token
  const toks = [];
  const re = html ? /<[^>]*>|[^\s<]+/g : /\S+/g;
  for (const m of src.matchAll(re)) {
    if (html && m[0].startsWith("<")) continue;
    const c = /[\p{L}\p{N}]/u.exec(m[0]);
    if (!c) continue;
    const lastIdx = [...m[0]].length - [...m[0]].reverse().findIndex((ch) => /[\p{L}\p{N}]/u.test(ch));
    const chars = [...m[0]];
    const startChar = chars.findIndex((ch) => /[\p{L}\p{N}]/u.test(ch));
    const core = chars.slice(startChar, lastIdx).join("");
    const startOffset = m.index + chars.slice(0, startChar).join("").length;
    toks.push({ norm: normalizeWord(core, { loose }), core, start: startOffset, end: startOffset + core.length });
  }
  const n = ptoks.length;
  const spans = []; // [from, to) chỉ số token cần che
  const eq = (i, k) => toks[i] && toks[i].norm === ptoks[k];
  for (let i = 0; i + n <= toks.length; i++) {
    let ok = true;
    for (let k = 0; k < n && ok; k++) ok = eq(i + k, k);
    if (ok) { spans.push([i, i + n]); i += n - 1; }
  }
  if (partial && n > 1) {
    const covered = (i) => spans.some(([a, b]) => i >= a && i < b);
    for (let k = n - 1; k >= 1; k--) { // phần đầu k từ của cụm nằm ở cuối nhóm
      const from = toks.length - k;
      if (from < 0 || covered(from)) continue;
      if (Array.from({ length: k }, (_, q) => eq(from + q, q)).every(Boolean)) { spans.push([from, toks.length]); break; }
    }
    for (let k = n - 1; k >= 1; k--) { // phần cuối k từ của cụm nằm ở đầu nhóm
      if (k > toks.length || covered(0)) continue;
      if (Array.from({ length: k }, (_, q) => eq(q, n - k + q)).every(Boolean)) { spans.push([0, k]); break; }
    }
  }
  if (!spans.length) return src;
  spans.sort((a, b) => b[0] - a[0]); // thay từ cuối về đầu để chỉ số không lệch
  let out = src;
  for (const [a, b] of spans) {
    const group = toks.slice(a, b);
    const first = (t) => [...t.core][0];
    if (html) {
      for (let q = group.length - 1; q >= 0; q--) {
        const t = group[q];
        const rep = style.kind === "stars" ? "***" : first(t) + (q === group.length - 1 ? style.suffix : "");
        out = out.slice(0, t.start) + rep + out.slice(t.end);
      }
    } else {
      const rep = style.kind === "stars" ? "***" : group.map(first).join(style.sep) + style.suffix;
      out = out.slice(0, group[0].start) + rep + out.slice(group.at(-1).end);
    }
  }
  return out;
}

// ---------- quyết của chủ kênh (cờ 9) ----------

/** Hit có dừng clip (cờ 9 khi chưa quyết) không? Theo `action`, không theo tier: chỉ `chi_ghi_chu` là chỉ ghi log. */
export function stopsClip(hit) {
  return hit?.action !== "chi_ghi_chu";
}

/**
 * Kiểm duyệt: đối chiếu hit quét trên bản kiểm với `clip.json.nhay_cam` (quyết của chủ kênh), theo `pattern` + `source`, không theo giờ.
 * Trả mỗi hit kèm `kind`: `log` (chi_ghi_chu), `giu` (được giữ), `ky_thuat` (đã quyết cat/che mà còn nghe/thấy), `co9`; và `reason`.
 *  - Chữ (`source: text`: tiêu đề, caption, caption.txt, hashtag, bìa) dừng → luôn `co9` (chữ của Biên kịch; `giu` không áp, không giao Dựng).
 *  - Lời / phụ đề: với mỗi pattern, đếm riêng từng nguồn theo thứ tự thời gian; k ≤ số mục `giu` của pattern → `giu`;
 *    phần dư → `ky_thuat` khi pattern có mục `cat`/`che`/`thu_lai` (lỗi dựng, không hỏi lại chủ kênh), không thì `co9`.
 */
export function classifyReviewHits(hits, decisions = []) {
  const dec = Array.isArray(decisions) ? decisions : [];
  const count = (pattern, ...q) => dec.filter((d) => d?.pattern === pattern && q.includes(d?.quyet)).length;
  const seen = new Map();
  const order = (hits ?? []).map((h, i) => ({ h, i })).sort((a, b) => (a.h.start ?? 0) - (b.h.start ?? 0) || a.i - b.i);
  const out = new Array(order.length);
  for (const { h, i } of order) {
    let kind, reason;
    if (!stopsClip(h)) { kind = "log"; reason = "chỉ ghi chú"; }
    else if (h.source === "text") { kind = "co9"; reason = "chữ của Biên kịch (tiêu đề/caption/hashtag/bìa): giao Biên kịch viết lại; giu không áp cho chữ"; }
    else {
      const key = `${h.source}|${h.pattern}`, k = (seen.get(key) ?? 0) + 1;
      seen.set(key, k);
      if (k <= count(h.pattern, "giu")) { kind = "giu"; reason = `chủ kênh giữ (${k}/${count(h.pattern, "giu")})`; }
      else if (count(h.pattern, "cat", "che", "thu_lai") > 0) { kind = "ky_thuat"; reason = "chủ kênh đã quyết cắt/che/thu lại mà chữ gốc vẫn còn"; }
      else { kind = "co9"; reason = "chưa có quyết của chủ kênh"; }
    }
    out[i] = { ...h, kind, reason };
  }
  return out;
}
