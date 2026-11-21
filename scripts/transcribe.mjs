import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadConfig } from "./lib/config.mjs";
import { run, parseArgs, isMain } from "./lib/media.mjs";
import { detectSpeech, alignWordsToSpeech } from "./lib/silence.mjs";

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
/** t_dtw của whisper.cpp trễ so với lúc bắt đầu phát âm (đo trên 03_LaChateau: 0,2-0,5 s). */
export const DTW_LEAD = 0.2;

export function mergeTokens(tokens, { dtw = false } = {}) {
  const words = [];
  let cur = null;
  for (const t of tokens ?? []) {
    if (isSpecial(t.text)) continue;
    const startsWord = /^\s/.test(t.text) || !cur;
    const txt = t.text.trim();
    if (!txt) continue;
    const from = t.offsets.from / 1000, to = t.offsets.to / 1000;
    const d = dtw && t.t_dtw >= 0 ? Math.max(0, Math.round((t.t_dtw / 100 - DTW_LEAD) * 1000) / 1000) : null; // t_dtw tính bằng centi giây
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

export function buildTranscript(whisperJson) {
  const segments = [];
  const lowConfidence = [];
  const dtw = (whisperJson?.transcription ?? []).some((s) => (s.tokens ?? []).some((t) => t.t_dtw >= 0));
  for (const s of whisperJson?.transcription ?? []) {
    const text = String(s.text ?? "").trim();
    if (!text || isHallucination(text)) continue;
    const words = mergeTokens(s.tokens, { dtw });
    let start = s.offsets.from / 1000, end = s.offsets.to / 1000;
    if (dtw && words.length) { start = words[0].start; end = words.at(-1).end; } // đoạn ôm trọn các từ: lọc theo start không làm rơi chữ đầu
    segments.push({ start, end, text, words });
    for (const w of words) if (w.p < LOW_CONFIDENCE_P) lowConfidence.push({ start: w.start, end: w.end, text: w.text });
  }
  return { segments, lowConfidence, text: segments.map((s) => s.text).join(" "), language: "vi", timing: dtw ? "dtw" : "token" };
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

/** Áp mốc theo đoạn có tiếng lên mọi từ của bản chép (đổi tại chỗ trên bản sao), cập nhật lowConfidence và mốc đoạn. */
export function alignTranscript(t, speech) {
  const flat = t.segments.flatMap((s) => s.words);
  if (!flat.length || !speech?.length) return t;
  const aligned = alignWordsToSpeech(flat, speech);
  let k = 0;
  const segments = t.segments.map((s) => {
    const words = s.words.map(() => ({ ...flat[k], ...aligned[k++] }));
    return { ...s, words, start: words.length ? Math.min(s.start, words[0].start) : s.start, end: words.length ? Math.max(s.end, words.at(-1).end) : s.end };
  });
  const lowConfidence = [];
  for (const s of segments) for (const w of s.words) if (w.p < LOW_CONFIDENCE_P) lowConfidence.push({ start: w.start, end: w.end, text: w.text });
  return { ...t, segments, lowConfidence };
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
  const empty = { segments: [], lowConfidence: [], text: "", language: "vi" };
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  const save = (t) => { writeFileSync(out, JSON.stringify(t, null, 2) + "\n"); return t; };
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
  // Mốc từ theo DTW chính xác hơn mốc token, nhưng -dtw buộc tắt flash attention (-nfa), và riêng việc đó làm whisper
  // sụp lời ở một số clip (đo thật: 64 -> 0 từ, 818 -> 545 từ). Nên luôn chạy bản thường làm chuẩn; chỉ dùng bản DTW khi
  // nó giữ >= 90% số từ, còn lại (hoặc DTW lỗi) giữ mốc token.
  const once = async (p) => {
    const ref = buildTranscript(await call(wav, { prompt: p, dtw: false }));
    try {
      const d = buildTranscript(await call(wav, { prompt: p, dtw: true }));
      if (d.timing === "dtw" && wordCount(d) >= 0.9 * wordCount(ref)) return d;
    } catch { /* DTW lỗi: giữ bản thường */ }
    return ref;
  };
  const plain = await once("");
  // Gợi ý từ vựng đôi khi làm whisper sụp (mất lời, hoặc ảo giác theo câu gợi ý): chạy cả hai, giữ bản tốt hơn.
  const chosen = prompt ? pickBetter(plain, await once(prompt), prompt) : plain;
  // Chỉnh mốc theo đoạn có tiếng: dùng voice.wav (sạch hơn, cùng trục thời gian) nếu có.
  const voice = join(dir, "voice.wav");
  const speechOf = detect ?? (async () => { try { return await detectSpeech(existsSync(voice) ? voice : wav); } catch { return []; } });
  return save(alignTranscript(chosen, await speechOf()));
}

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (!positional[0]) { console.error("Cách dùng: transcribe.mjs <thư mục inbox> [--config <path>]"); process.exit(2); }
  const config = loadConfig(typeof flags.config === "string" ? flags.config : undefined);
  const t = await transcribe(positional[0], { config });
  console.log(JSON.stringify({ segments: t.segments.length, text: t.text.slice(0, 80) }));
}
