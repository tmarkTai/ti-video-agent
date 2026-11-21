import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadConfig } from "./lib/config.mjs";
import { run, parseArgs, isMain } from "./lib/media.mjs";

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
export function mergeTokens(tokens) {
  const words = [];
  let cur = null;
  for (const t of tokens ?? []) {
    if (isSpecial(t.text)) continue;
    const startsWord = /^\s/.test(t.text) || !cur;
    const txt = t.text.trim();
    if (!txt) continue;
    const from = t.offsets.from / 1000, to = t.offsets.to / 1000;
    if (startsWord) {
      cur = { start: from, end: to, text: txt, p: t.p };
      words.push(cur);
    } else {
      cur.text += txt;
      cur.end = to;
      cur.p = Math.min(cur.p, t.p);
    }
  }
  return words;
}

export async function meanVolumeDb(wav) {
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", wav, "-af", "volumedetect", "-f", "null", "-"]);
  const m = /mean_volume:\s*(-?[\d.]+|-inf)\s*dB/.exec(stderr);
  if (!m) return -Infinity;
  return m[1] === "-inf" ? -Infinity : Number(m[1]);
}

export async function runWhisper(wav, modelPath, prompt) {
  const tmp = mkdtempSync(join(tmpdir(), "whisper-"));
  try {
    const prefix = join(tmp, "out");
    const promptArgs = prompt ? ["--prompt", prompt] : [];
    await run("whisper-cli", ["-l", "vi", "-m", modelPath, ...promptArgs, "-ojf", "-of", prefix, wav]);
    return JSON.parse(readFileSync(prefix + ".json", "utf8"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export function buildTranscript(whisperJson) {
  const segments = [];
  const lowConfidence = [];
  for (const s of whisperJson?.transcription ?? []) {
    const text = String(s.text ?? "").trim();
    if (!text || isHallucination(text)) continue;
    const words = mergeTokens(s.tokens);
    segments.push({ start: s.offsets.from / 1000, end: s.offsets.to / 1000, text, words });
    for (const w of words) if (w.p < LOW_CONFIDENCE_P) lowConfidence.push({ start: w.start, end: w.end, text: w.text });
  }
  return { segments, lowConfidence, text: segments.map((s) => s.text).join(" "), language: "vi" };
}

const wordCount = (t) => t.segments.reduce((a, s) => a + s.words.length, 0);

/** Bỏ khỏi bản chạy-có-prompt: đoạn chỉ lặp lại từ vựng gợi ý, và đoạn lặp liền kề y hệt (giữ một). */
export function cleanPromptRun(t, vocabulary) {
  const vocab = normalizeText(vocabulary || "");
  const segments = [];
  let prev = null;
  for (const s of t.segments) {
    const n = normalizeText(s.text);
    const drop = !n || (vocab && vocab.includes(n)) || n === prev;
    prev = n;
    if (!drop) segments.push(s);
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

export async function transcribe(dir, { config, whisper } = {}) {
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
  const call = whisper ?? ((w, o) => runWhisper(w, config.modelPath, o.prompt));
  const plain = buildTranscript(await call(wav, { prompt: "" }));
  if (!prompt) return save(plain);
  // Gợi ý từ vựng đôi khi làm whisper sụp (mất lời, hoặc ảo giác theo câu gợi ý): chạy cả hai, giữ bản tốt hơn.
  return save(pickBetter(plain, buildTranscript(await call(wav, { prompt })), prompt));
}

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (!positional[0]) { console.error("Cách dùng: transcribe.mjs <thư mục inbox> [--config <path>]"); process.exit(2); }
  const config = loadConfig(typeof flags.config === "string" ? flags.config : undefined);
  const t = await transcribe(positional[0], { config });
  console.log(JSON.stringify({ segments: t.segments.length, text: t.text.slice(0, 80) }));
}
