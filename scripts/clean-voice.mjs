import { readFileSync, existsSync, statSync, mkdtempSync, rmSync, copyFileSync, renameSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, basename, extname } from "node:path";
import { loadConfig } from "./lib/config.mjs";
import { run, parseArgs, isMain } from "./lib/media.mjs";
import { meanVolumeDb, SPEECH_MIN_MEAN_DB } from "./transcribe.mjs";

export const VOICE_FILTER =
  "highpass=f=80,afftdn=nr=8:nf=-35,acompressor=threshold=-20dB:ratio=3:attack=10:release=180:makeup=3,loudnorm=I=-14:TP=-1.5:LRA=9";

/** Đối số cho `uvx` chạy demucs (cpu bắt buộc; --segment 7 để đỡ tốn RAM). */
export function demucsArgs(input, outDir) {
  return ["--python", "3.12", "--with", "torch<2.6", "--with", "torchaudio<2.6", "--with", "soundfile",
    "demucs", "-d", "cpu", "--two-stems", "vocals", "-n", "htdemucs", "--segment", "7", "-o", outDir, input];
}

/** Chạy demucs thật; trả đường dẫn vocals.wav. */
export async function runDemucs(input, outDir) {
  await run("uvx", demucsArgs(input, outDir), { timeout: 60 * 60 * 1000 });
  const vocals = join(outDir, "htdemucs", basename(input, extname(input)), "vocals.wav");
  if (!existsSync(vocals)) throw new Error(`demucs không tạo ra ${vocals}`);
  return vocals;
}

const ffmpeg = (args) => run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);

/** Nguồn âm thanh gốc của thư mục inbox: proxy.mp4, hoặc file gốc trong meta.json (clip chỉ có âm thanh). */
function sourceOf(dir, meta) {
  const proxy = join(dir, "proxy.mp4");
  if (existsSync(proxy)) return proxy;
  if (meta.source && existsSync(meta.source)) return meta.source;
  return join(dir, "audio.wav"); // dự phòng: 16 kHz, chất lượng thấp hơn
}

/** Xoá .part của chính tiến trình này (nếu dư) và .part của tiến trình khác đã quá 1 giờ (lần chạy hỏng). */
function sweepStaleParts(dir, own) {
  rmSync(own, { force: true });
  for (const name of readdirSync(dir)) {
    if (!/^voice\.wav(\.\d+)?\.part$/.test(name)) continue;
    const p = join(dir, name);
    try { if (Date.now() - statSync(p).mtimeMs > 3600 * 1000) rmSync(p, { force: true }); } catch { /* đã bị xoá */ }
  }
}

export async function cleanVoice(dir, { config, demucs = runDemucs, afterCopy } = {}) {
  dir = resolve(dir);
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  const voice = join(dir, "voice.wav");
  const part = `${voice}.${process.pid}.part`; // tên riêng theo tiến trình: hai lần chạy cùng lúc không đạp nhau
  sweepStaleParts(dir, part);
  // Không có lời: xoá voice.wav cũ (nếu có) để cut-plan không dùng nhầm.
  const noSpeech = () => { rmSync(voice, { force: true }); return { skipped: "no_speech" }; };
  if (!meta.hasAudio) return noSpeech();
  // Đã chép lời mà không có lời nào (nhạc/ồn to nhưng không có tiếng nói) -> không tách giọng.
  const tr = join(dir, "transcript.json");
  if (existsSync(tr)) {
    try { if (JSON.parse(readFileSync(tr, "utf8")).segments?.length === 0) return noSpeech(); } catch { /* bỏ qua */ }
  }
  const src = sourceOf(dir, meta);
  if (existsSync(voice) && statSync(voice).mtimeMs > statSync(src).mtimeMs) {
    return { skipped: "up_to_date", voice };
  }
  const tmp = mkdtempSync(join(tmpdir(), "cleanvoice-"));
  try {
    const raw = join(tmp, "raw.wav");
    await ffmpeg(["-i", src, "-vn", "-ac", "1", "-ar", "48000", raw]);
    if ((await meanVolumeDb(raw)) < SPEECH_MIN_MEAN_DB) return noSpeech();
    const outDir = join(tmp, "demucs");
    const vocals = await demucs(raw, outDir);
    const tmpVoice = join(tmp, "voice.wav");
    await ffmpeg(["-i", vocals, "-af", VOICE_FILTER, "-ac", "1", "-ar", "48000", tmpVoice]);
    copyFileSync(tmpVoice, part);
    if (afterCopy) await afterCopy(part);
    renameSync(part, voice); // ghi nguyên tử: voice.wav không bao giờ dở dang
    return { voice };
  } finally {
    rmSync(part, { force: true });
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (!positional[0]) { console.error("Cách dùng: clean-voice.mjs <thư mục inbox> [--config <path>]"); process.exit(2); }
  const config = loadConfig(typeof flags.config === "string" ? flags.config : undefined);
  console.log(JSON.stringify(await cleanVoice(positional[0], { config })));
}
