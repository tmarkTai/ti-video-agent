import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync, renameSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { loadConfig } from "./lib/config.mjs";
import { run, parseArgs, isMain, probe } from "./lib/media.mjs";
import { isDrivePath } from "./lib/risk-frames.mjs";
import { detectSpeech, alignWordsToSpeechDetailed } from "./lib/silence.mjs";

/** Câu whisper hay "nghe thấy" khi không có lời (đã bỏ dấu, chữ thường). */
export const WHISPER_HALLUCINATIONS = [
  "hay subscribe cho kenh ghien mi go de khong bo lo nhung video hap dan",
  "cac ban hay dang ky kenh de ung ho kenh cua minh nhe",
  "subscribe cho kenh",
  "dang ky kenh",
  "dang ki kenh",
  "ghien mi go",
  "cam on cac ban da theo doi",
  "hen gap lai cac ban trong nhung video tiep theo",
];
export const SPEECH_MIN_MEAN_DB = -45;
export const LOW_CONFIDENCE_P = 0.5;

export function normalizeText(s) {
  return String(s).normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "d")
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Chỉ coi là ảo giác khi đoạn ngắn (<= 16 từ) và các câu ảo giác chiếm >= 60% đoạn; đoạn dài chứa câu đó vẫn là lời thật. */
export function isHallucination(text) {
  const n = normalizeText(text);
  if (!n || n.split(" ").length > 16) return false;
  const covered = WHISPER_HALLUCINATIONS.filter((h) => n.includes(h)).reduce((a, h) => a + h.length, 0);
  return covered >= n.length * 0.6;
}

const isSpecial = (t) => /^\s*\[_[^\]]*\]\s*$/.test(t);

/** Gộp token con thành từ: token bắt đầu bằng khoảng trắng mở từ mới; p của từ = min p các token. */
/** t_dtw của whisper.cpp trễ so với lúc bắt đầu phát âm (đo trên một clip thử: 0,2-0,5 s). */
export const DTW_LEAD = 0.2;

export function mergeTokens(tokens, { dtw = false, lead = DTW_LEAD } = {}) {
  const words = [];
  let cur = null;
  for (const t of tokens ?? []) {
    if (isSpecial(t.text)) continue;
    const startsWord = /^\s/.test(t.text) || !cur;
    const txt = t.text.trim();
    if (!txt) continue;
    const from = t.offsets.from / 1000, to = t.offsets.to / 1000;
    const d = dtw && t.t_dtw >= 0 ? Math.max(0, Math.round((t.t_dtw / 100 - lead) * 1000) / 1000) : null; // t_dtw tính bằng centi giây
    if (startsWord) {
      cur = { start: d ?? from, end: to, text: txt, p: t.p };
      words.push(cur);
    } else {
      cur.text += txt;
      cur.end = to;
      cur.p = Math.min(cur.p, t.p);
    }
  }
  if (dtw) {
    // mốc DTW chỉ cho điểm bắt đầu: kết thúc = đầu từ kế (tối đa 1 s), từ cuối lấy mốc token; đơn điệu, tối thiểu 0,08 s
    words.forEach((w, i) => {
      if (i > 0) w.start = Math.max(w.start, words[i - 1].start);
      const next = words[i + 1]?.start;
      w.end = next !== undefined ? Math.min(next, w.start + 1) : w.end;
      w.end = Math.max(w.end, w.start + 0.08);
    });
  }
  return words;
}

export async function meanVolumeDb(wav) {
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", wav, "-af", "volumedetect", "-f", "null", "-"]);
  const m = /mean_volume:\s*(-?[\d.]+|-inf)\s*dB/.exec(stderr);
  if (!m) return -Infinity;
  return m[1] === "-inf" ? -Infinity : Number(m[1]);
}

export async function runWhisper(wav, modelPath, prompt, { dtw = false } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "whisper-"));
  try {
    const prefix = join(tmp, "out");
    await run("whisper-cli", buildWhisperArgs(wav, modelPath, prompt, prefix, { dtw }), { timeout: 60 * 60 * 1000 });
    return JSON.parse(readFileSync(prefix + ".json", "utf8"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** opts.dtw: false ép dùng mốc token; opts.lead: độ trừ cho t_dtw (mặc định DTW_LEAD). */
export function buildTranscript(whisperJson, opts = {}) {
  const segments = [];
  const lowConfidence = [];
  const lead = opts.lead ?? DTW_LEAD;
  const dtw = opts.dtw !== false && (whisperJson?.transcription ?? []).some((s) => (s.tokens ?? []).some((t) => t.t_dtw >= 0));
  for (const s of whisperJson?.transcription ?? []) {
    const text = String(s.text ?? "").trim();
    if (!text || isHallucination(text)) continue;
    const words = mergeTokens(s.tokens, { dtw, lead });
    let start = s.offsets.from / 1000, end = s.offsets.to / 1000;
    if (dtw && words.length) { start = words[0].start; end = words.at(-1).end; } // đoạn ôm trọn các từ: lọc theo start không làm rơi chữ đầu
    segments.push({ start, end, text, words });
    for (const w of words) if (w.p < LOW_CONFIDENCE_P) lowConfidence.push({ start: w.start, end: w.end, text: w.text });
  }
  return { segments, lowConfidence, text: segments.map((s) => s.text).join(" "), language: "vi", timing: dtw ? "dtw" : "token", lead: dtw ? lead : null };
}

const DTW_PRESETS = new Set(["tiny", "tiny.en", "base", "base.en", "small", "small.en", "medium", "medium.en", "large.v1", "large.v2", "large.v3", "large.v3.turbo"]);

/** Tên preset -dtw của whisper.cpp suy ra từ tên file model (ggml-large-v3-turbo.bin -> large.v3.turbo); không biết thì null. */
export function dtwPresetFor(modelPath) {
  const name = String(modelPath).split("/").pop().replace(/^ggml-/, "").replace(/\.bin$/, "").replace(/-q\d.*$/, "").replace(/-/g, ".");
  return DTW_PRESETS.has(name) ? name : null;
}

export function buildWhisperArgs(wav, modelPath, prompt, outPrefix, { dtw = false } = {}) {
  const preset = dtw ? dtwPresetFor(modelPath) : null;
  return ["-l", "vi", "-m", modelPath, ...(prompt ? ["--prompt", prompt] : []),
    ...(preset ? ["-nfa", "-dtw", preset] : []), "-ojf", "-of", outPrefix, wav];
}

/** Áp mốc theo đoạn có tiếng lên mọi từ của bản chép (bản sao), cập nhật lowConfidence, mốc đoạn và ghi tóm tắt `alignment`. */
export function alignTranscript(t, speech, { duration } = {}) {
  const flat = t.segments.flatMap((s) => s.words);
  if (!flat.length || !speech?.length) return { ...t, alignment: { moved: 0, maxShift: 0, unplaced: 0 } };
  const r = alignWordsToSpeechDetailed(flat, speech, { duration: duration > 0 ? duration : Infinity });
  let k = 0;
  const segments = t.segments.map((s) => {
    const words = s.words.map(() => ({ ...flat[k], ...r.words[k++] }));
    return { ...s, words, start: words.length ? Math.min(s.start, words[0].start) : s.start, end: words.length ? Math.max(s.end, words.at(-1).end) : s.end };
  });
  const lowConfidence = [];
  for (const s of segments) for (const w of s.words) if (w.p < LOW_CONFIDENCE_P) lowConfidence.push({ start: w.start, end: w.end, text: w.text });
  return { ...t, segments, lowConfidence, alignment: { moved: r.moved, maxShift: r.maxShift, unplaced: r.unplaced } };
}

/**
 * Sai lệch giữa đầu mỗi đoạn tiếng (onset) và từ có start gần nhất, chỉ tính onset có từ trong 1 s.
 * Trả {median, p90, n} (giây, tuyệt đối); n = 0 thì median/p90 là null.
 */
export function scoreOnsets(words, onsets) {
  const starts = words.map((w) => w.start);
  const d = [];
  for (const o of onsets) {
    let best = Infinity;
    for (const x of starts) best = Math.min(best, Math.abs(x - o));
    if (best <= 1) d.push(best);
  }
  d.sort((x, y) => x - y);
  if (!d.length) return { median: null, p90: null, n: 0 };
  const q = (p) => Math.round(d[Math.min(d.length - 1, Math.floor(p * d.length))] * 1000) / 1000;
  return { median: q(0.5), p90: q(0.9), n: d.length };
}

export const LEAD_CANDIDATES = [0, 0.1, 0.2, 0.3];
export const DTW_MARGIN = 0.05;
export const MIN_ONSETS = 5;

const flatWords = (t) => t.segments.flatMap((s) => s.words);

/**
 * Chọn mốc từ cho một lần chép: ref = mốc token, dtwJson = đầu ra có t_dtw (hoặc null). Thử các độ lead, chấm theo đầu đoạn tiếng.
 * DTW chỉ thắng khi giữ >= 90% số từ VÀ khớp đầu đoạn tiếng hơn mốc token một biên; quá ít onset đo được thì chọn bản nhiều từ hơn.
 */
export function chooseTiming(ref, dtwJson, onsets) {
  if (!dtwJson) return ref;
  const cands = LEAD_CANDIDATES.map((lead) => buildTranscript(dtwJson, { lead })).filter((c) => c.timing === "dtw");
  if (!cands.length || wordCount(cands[0]) < 0.9 * wordCount(ref)) return ref;
  const refScore = scoreOnsets(flatWords(ref), onsets);
  const scored = cands.map((c) => ({ c, s: scoreOnsets(flatWords(c), onsets) }));
  if (refScore.n >= MIN_ONSETS && scored.every((x) => x.s.n >= MIN_ONSETS)) {
    const best = scored.reduce((b, x) => (x.s.median < b.s.median ? x : b));
    return best.s.median + DTW_MARGIN < refScore.median ? best.c : ref;
  }
  const dtw = scored.find((x) => x.c.lead === 0.2)?.c ?? cands[0];
  return wordCount(dtw) >= wordCount(ref) ? dtw : ref;
}

const wordCount = (t) => t.segments.reduce((a, s) => a + s.words.length, 0);

const tokens = (t) => normalizeText(t).split(" ").filter(Boolean);

/** Chuỗi token có ghép được hoàn toàn từ các cụm từ vựng (nguyên cụm, thứ tự bất kỳ, lặp được) không? */
function tiledByEntries(toks, entries) {
  const ok = new Array(toks.length + 1).fill(false);
  ok[0] = true;
  for (let i = 0; i < toks.length; i++) {
    if (!ok[i]) continue;
    for (const e of entries) {
      if (e.length && i + e.length <= toks.length && e.every((x, j) => toks[i + j] === x)) ok[i + e.length] = true;
    }
  }
  return ok[toks.length];
}

/**
 * Làm sạch bản chạy-có-prompt. Bỏ: (1) đoạn chỉ lặp lại từ vựng (ghép đủ từ các cụm nguyên, >= 3 từ, hoặc đúng cả từ vựng);
 * (2) vòng lặp trong một đoạn (>= 8 từ, tỉ lệ từ khác nhau < 0,3); (3) đoạn lặp liền kề y hệt; (4) đoạn >= 4 từ lặp từ 3 lần
 * (không liền kề) -> giữ lần đầu.
 */
export function cleanPromptRun(t, vocabulary) {
  const entries = String(vocabulary || "").split(/[,;\n]/).map(tokens).filter((e) => e.length);
  const whole = tokens(vocabulary || "").join(" ");
  const counts = new Map();
  for (const s of t.segments) { const n = normalizeText(s.text); counts.set(n, (counts.get(n) ?? 0) + 1); }
  const segments = [];
  const seen = new Set();
  let prev = null;
  for (const s of t.segments) {
    const n = normalizeText(s.text);
    const toks = n.split(" ").filter(Boolean);
    const echo = entries.length > 0 && toks.length > 0 && (n === whole || (toks.length >= 3 && tiledByEntries(toks, entries)));
    const loop = toks.length >= 8 && new Set(toks).size / toks.length < 0.3;
    const adjacent = n === prev;
    const repeated = toks.length >= 4 && counts.get(n) >= 3 && seen.has(n);
    prev = n;
    seen.add(n);
    if (!n || echo || loop || adjacent || repeated) continue;
    segments.push(s);
  }
  const lowConfidence = [];
  for (const s of segments) for (const w of s.words) if (w.p < LOW_CONFIDENCE_P) lowConfidence.push({ start: w.start, end: w.end, text: w.text });
  return { ...t, segments, lowConfidence, text: segments.map((s) => s.text).join(" ") };
}

/** Chọn bản nhiều từ hơn; chênh <= 10% thì chọn bản ít từ độ tin cậy thấp hơn (hoà hẳn -> bản có prompt). */
export function pickBetter(plain, withPrompt, vocabulary = "") {
  withPrompt = cleanPromptRun(withPrompt, vocabulary);
  const a = wordCount(plain), b = wordCount(withPrompt);
  if (a === 0) return plain; // không có lời thì gợi ý từ vựng chỉ có thể bịa ra lời
  if (Math.abs(a - b) <= 0.1 * Math.max(a, b)) {
    return withPrompt.lowConfidence.length <= plain.lowConfidence.length ? withPrompt : plain;
  }
  return b > a ? withPrompt : plain;
}

export async function transcribe(dir, { config, whisper, detect } = {}) {
  dir = resolve(dir);
  const out = join(dir, "transcript.json");
  const empty = { segments: [], lowConfidence: [], text: "", language: "vi", timing: "token", lead: null };
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  const save = (t) => { // ghi nguyên tử: bị ngắt giữa chừng thì transcript.json cũ còn nguyên
    const part = `${out}.${process.pid}.part`;
    writeFileSync(part, JSON.stringify(t, null, 2) + "\n");
    renameSync(part, out);
    return t;
  };
  if (!meta.hasAudio) return save(empty);
  // Luôn chép lời từ âm thanh gốc 16 kHz. Giọng đã tách nền (voice.wav) chỉ dùng cho tiếng cuối: đo thật cho thấy
  // whisper chạy trên giọng đã tách làm mất 80-100% lời ở nhiều clip (ảo giác "subscribe cho kênh...").
  const wav = join(dir, "audio.wav");
  if (!existsSync(wav)) {
    const src = join(dir, "proxy.mp4");
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", src, "-vn", "-ac", "1", "-ar", "16000", wav]);
  }
  if ((await meanVolumeDb(wav)) < SPEECH_MIN_MEAN_DB) return save(empty);
  const prompt = config?.vocabulary || "";
  const call = whisper ?? ((w, o) => runWhisper(w, config.modelPath, o.prompt, { dtw: o.dtw }));
  // Đoạn có tiếng đo từ voice.wav (sạch hơn, cùng trục thời gian) nếu có, không thì từ chính âm thanh đã chép.
  const voice = join(dir, "voice.wav");
  const speechOf = detect ?? (async () => { try { return await detectSpeech(existsSync(voice) ? voice : wav); } catch { return []; } });
  const speech = await speechOf();
  const onsets = speech.map((x) => x.start);
  // Mốc từ theo DTW chính xác hơn mốc token, nhưng -dtw buộc tắt flash attention (-nfa), và riêng việc đó làm whisper
  // sụp lời ở một số clip (đo thật: 64 -> 0 từ, 818 -> 545 từ). Nên luôn chạy bản thường làm chuẩn; bản DTW chỉ thắng khi
  // đo được là tốt hơn (chooseTiming), còn lại (hoặc DTW lỗi) giữ mốc token.
  const once = async (p) => {
    const ref = buildTranscript(await call(wav, { prompt: p, dtw: false }), { dtw: false });
    let dtwJson = null;
    try { dtwJson = await call(wav, { prompt: p, dtw: true }); } catch { /* DTW lỗi: giữ bản thường */ }
    return chooseTiming(ref, dtwJson, onsets);
  };
  const plain = await once("");
  // Gợi ý từ vựng đôi khi làm whisper sụp (mất lời, hoặc ảo giác theo câu gợi ý): chạy cả hai, giữ bản tốt hơn.
  const chosen = prompt ? pickBetter(plain, await once(prompt), prompt) : plain;
  const onsetError = scoreOnsets(flatWords(chosen), onsets);
  return save({ ...alignTranscript(chosen, speech, { duration: meta.duration }), onsetError });
}

/**
 * E2: chép lời một file đã cắt (ví dụ `media/loi.wav` của dự án) và lấy mốc từng chữ theo DTW, đường chuẩn để Dựng đặt giờ phụ đề.
 * Chuyển file sang 16 kHz mono trong thư mục tạm của máy (không bao giờ trong Drive), chạy whisper bản thường và bản DTW (không gợi ý
 * từ vựng, tránh chữ ảo theo gợi ý). Luôn chọn DTW (lead 0,2 s) trừ khi DTW lỗi hay làm sụp lời (< 90 % số từ bản thường): khi đó giữ
 * bản thường, `timing: "token"`, `dtw_loi` nói lý do. Mốc từ được chỉnh theo đoạn có tiếng đo trên chính file đó (alignTranscript).
 * `out`: ghi kết quả nguyên tử (từ chối đường dẫn trong Drive/CloudStorage). Trả {segments, lowConfidence, text, timing, lead, alignment,
 * onsetError, nguon, dtw_loi?}.
 */
export async function timeWav(wav, { config = {}, whisper, detect, out, forbid = [] } = {}) {
  if (!wav || !existsSync(wav)) throw new Error(`Không thấy file lời: ${wav}`);
  if (out && isDrivePath(out, forbid)) throw new Error(`Từ chối --out nằm trong Drive/CloudStorage: ${out}. Ghi vào thư mục dự án trong workDir.`);
  const tmp = mkdtempSync(join(tmpdir(), "loi-chep-"));
  try {
    const a16 = join(tmp, "audio.wav");
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-vn", "-ac", "1", "-ar", "16000", a16]);
    const call = whisper ?? ((w, o) => runWhisper(w, config.modelPath, o.prompt, { dtw: o.dtw }));
    const plain = buildTranscript(await call(a16, { prompt: "", dtw: false }), { dtw: false });
    let chosen = plain, dtw_loi = null;
    try {
      const d = buildTranscript(await call(a16, { prompt: "", dtw: true }), { lead: DTW_LEAD });
      if (d.timing !== "dtw") dtw_loi = "bản DTW không có mốc t_dtw (model không có preset DTW?)";
      else if (wordCount(d) < 0.9 * wordCount(plain)) dtw_loi = `bản DTW làm sụp lời: ${wordCount(d)}/${wordCount(plain)} từ (ít hơn 90 %)`;
      else chosen = d;
    } catch (e) { dtw_loi = `DTW lỗi: ${e.message}`; }
    const speech = await (detect ?? (async () => { try { return await detectSpeech(wav); } catch { return []; } }))();
    let duration;
    try { duration = (await probe(wav)).duration; } catch { duration = undefined; }
    const aligned = alignTranscript(chosen, speech, { duration });
    const res = { ...aligned, onsetError: scoreOnsets(flatWords(aligned), speech.map((x) => x.start)), nguon: wav, ...(dtw_loi ? { dtw_loi } : {}) };
    if (out) {
      mkdirSync(dirname(resolve(out)), { recursive: true });
      const part = `${out}.${process.pid}.part`;
      writeFileSync(part, JSON.stringify(res, null, 1) + "\n");
      renameSync(part, out);
    }
    return res;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const config = loadConfig(typeof flags.config === "string" ? flags.config : undefined);
  if (typeof flags.wav === "string") {
    if (typeof flags.out !== "string") { console.error("Cách dùng: transcribe.mjs --wav <file lời đã cắt> --out <json> [--config <path>]"); process.exit(2); }
    const forbid = [config.driveMedia, config.docsDir].filter((x) => typeof x === "string" && !x.includes("PLACEHOLDER"));
    try {
      const t = await timeWav(flags.wav, { config, out: flags.out, forbid });
      console.log(JSON.stringify({ out: flags.out, timing: t.timing, tu: wordCount(t), onsetError: t.onsetError, alignment: t.alignment, ...(t.dtw_loi ? { dtw_loi: t.dtw_loi } : {}) }));
    } catch (e) { console.error(`Lỗi: ${e.message}`); process.exit(1); }
  } else {
    if (!positional[0]) { console.error("Cách dùng: transcribe.mjs <thư mục inbox> [--config <path>]\n           transcribe.mjs --wav <file lời đã cắt> --out <json> [--config <path>]"); process.exit(2); }
    const t = await transcribe(positional[0], { config });
    console.log(JSON.stringify({ segments: t.segments.length, text: t.text.slice(0, 80) }));
  }
}
