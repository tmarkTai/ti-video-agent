import { join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { run, probe, parseArgs, isMain } from "./lib/media.mjs";
import { detectSpeech, planCutsFromSpeech, capLongPauses, PRESETS, MAX_PAUSE, NEAR_SILENCE_BELOW } from "./lib/silence.mjs";
import { decode, SAMPLE_RATE, QUIET_DB } from "./lib/cut-voice.mjs";

/**
 * Kế hoạch cắt khoảng lặng cho một thư mục inbox, đo từ voice.wav (không dùng mốc từ của whisper). Sau đó (E3) mọi khoảng gần như lặng
 * dài hơn 1,5 s còn nằm trong đoạn giữ (hơi thở, lách cách nhỏ làm silencedetect tưởng có tiếng) bị rút về `keepGap` của chế độ;
 * "gần như lặng" = cửa sổ 10 ms thấp hơn mức lời to (phân vị 95) ≥ 22 dB, và không cao hơn −38 dBFS + 22; riêng chữ nói nhỏ ở mép
 * câu (cao hơn nền của khoảng lặng > 6 dB suốt ≥ 0,15 s, bắt đầu trong 0,3 s từ mép giáp lời to) không bị rút. Trả {keep, removedSeconds,
 * duration, capped:[{start,end}], cap}. `cap: false` (CLI `--no-cap`) bỏ bước rút đó.
 */
export async function cutPlan(dir, mode = "gon", { runner = run, cap = true } = {}) {
  if (!PRESETS[mode]) throw new Error(`Chế độ không hợp lệ: "${mode}" (chỉ nhận ${Object.keys(PRESETS).join(" hoặc ")}).`);
  const wav = join(resolve(dir), "voice.wav");
  if (!existsSync(wav)) {
    const cv = fileURLToPath(new URL("./clean-voice.mjs", import.meta.url));
    throw Object.assign(new Error(`Chưa có ${wav}: clip không có lời hoặc chưa chạy clean-voice, nên không có gì để cắt. Clip có lời thì chạy: node "${cv}" "${resolve(dir)}"`), { code: "NO_VOICE" });
  }
  const duration = Math.round((await probe(wav)).duration * 1000) / 1000;
  const speech = await detectSpeech(wav, { runner });
  const planned = planCutsFromSpeech(speech, mode, duration);
  // Fix I3: cap = false (--no-cap) giữ cách cắt trước Task 21 cho dự án đã dựng (loi-cat.json không có `rutLang`)
  if (!planned.keep.length || !cap) return { ...planned, duration, capped: [], cap };
  const src = decode(wav), W = Math.round(0.01 * SAMPLE_RATE), dbs = [];
  for (let k = 0; (k + 1) * W <= src.length; k++) { let x = 0; for (let i = k * W; i < (k + 1) * W; i++) x += src[i] * src[i]; dbs.push(10 * Math.log10(x / W + 1e-12)); }
  const ref = [...dbs].sort((a, b) => a - b)[Math.floor(0.95 * (dbs.length - 1))];
  const threshold = Math.min(ref - NEAR_SILENCE_BELOW, QUIET_DB + NEAR_SILENCE_BELOW);
  const { keep, capped } = capLongPauses(planned.keep, dbs, { threshold, maxPause: MAX_PAUSE, keepGap: PRESETS[mode].keepGap });
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  const removedSeconds = r6(Math.max(0, keep.at(-1).end - keep[0].start - keep.reduce((a, s) => a + (s.end - s.start), 0)));
  return { keep, removedSeconds, duration, capped, cap };
}

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (!positional[0] || typeof flags.mode !== "string") {
    console.error("Cách dùng: cut-plan.mjs <thư mục inbox> --mode gon|tam_su [--no-cap]\n--no-cap: không rút khoảng gần như lặng > 1,5 s (dự án dựng trước khi có luật này).\nMã thoát: 0 = xong; 2 = sai cách dùng; 3 = không có voice.wav (clip không lời hoặc chưa chạy clean-voice).");
    process.exit(2);
  }
  try {
    console.log(JSON.stringify(await cutPlan(positional[0], flags.mode, { cap: flags["no-cap"] !== true })));
  } catch (e) {
    if (e.code !== "NO_VOICE") throw e;
    console.error(e.message);
    process.exit(3);
  }
}
