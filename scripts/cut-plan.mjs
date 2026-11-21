import { join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { run, probe, parseArgs, isMain } from "./lib/media.mjs";
import { detectSpeech, planCutsFromSpeech, PRESETS } from "./lib/silence.mjs";

/** Kế hoạch cắt khoảng lặng cho một thư mục inbox, đo từ voice.wav (không dùng mốc từ của whisper). */
export async function cutPlan(dir, mode = "gon", { runner = run } = {}) {
  if (!PRESETS[mode]) throw new Error(`Chế độ không hợp lệ: "${mode}" (chỉ nhận ${Object.keys(PRESETS).join(" hoặc ")}).`);
  const wav = join(resolve(dir), "voice.wav");
  if (!existsSync(wav)) {
    throw Object.assign(new Error(`Chưa có ${wav}: clip không có lời hoặc chưa chạy clean-voice, nên không có gì để cắt.`), { code: "NO_VOICE" });
  }
  const duration = Math.round((await probe(wav)).duration * 1000) / 1000;
  const speech = await detectSpeech(wav, { runner });
  const { keep, removedSeconds } = planCutsFromSpeech(speech, mode, duration);
  return { keep, removedSeconds, duration };
}

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (!positional[0] || typeof flags.mode !== "string") {
    console.error("Cách dùng: cut-plan.mjs <thư mục inbox> --mode gon|tam_su\nMã thoát: 0 = xong; 2 = sai cách dùng; 3 = không có voice.wav (clip không lời hoặc chưa chạy clean-voice).");
    process.exit(2);
  }
  try {
    console.log(JSON.stringify(await cutPlan(positional[0], flags.mode)));
  } catch (e) {
    if (e.code !== "NO_VOICE") throw e;
    console.error(e.message);
    process.exit(3);
  }
}
