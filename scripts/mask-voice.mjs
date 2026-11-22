/**
 * Che một đoạn lời bằng hiệu ứng âm thanh (hoặc hạ tiếng, hoặc cắt bỏ).
 *
 *   node scripts/mask-voice.mjs <voice.wav> --ranges <json|@file> --out <wav> [--mode beep|tone_down|cut] [--sfx <wav|mp3>] [--config p]
 *
 * --ranges: [{start,end}] giây của voice.wav (thường lấy từ hit của sensitive-scan); phải hữu hạn, start < end, nằm trong file; chồng nhau thì gộp.
 *  beep (mặc định): im lời trong khoảng (mờ 15 ms hai mép) và trộn một hiệu ứng nhẹ cùng độ dài (blip sine ~1 kHz tạo bằng ffmpeg, mờ 10 ms,
 *    mức = mức lời xung quanh − 6 dB; không chói như tiếng bíp truyền hình). --sfx dùng file của chủ kênh (lặp/cắt đúng độ dài, cùng mức).
 *  tone_down: chỉ hạ 30 dB có mờ mép, không hiệu ứng.
 *  cut: bỏ hẳn khoảng; in `removed` và `pieces:[{in,out,at}]` để dời phụ đề (shift-times.mjs hoặc remapTime).
 * Ra 48 kHz mono, độ dài giữ nguyên với beep/tone_down. Ghi nguyên tử; từ chối --out trong Drive/CloudStorage hoặc trùng file lời.
 * In {out, mode, ranges (đã gộp), duration, effect?, removed?, pieces?}. Thoát 0; 1 khi lỗi/sai đối số.
 */
import { readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { loadConfig } from "./lib/config.mjs";
import { maskVoice, mergeRanges } from "./lib/mask-voice.mjs";

export { maskVoice, mergeRanges };

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const usage = (m) => { console.error(`${m ? `${m}\n` : ""}Cách dùng: mask-voice.mjs <voice.wav> --ranges <json|@file> --out <wav> [--mode beep|tone_down|cut] [--sfx <wav|mp3>]`); process.exit(1); };
  if (!positional[0] || typeof flags.ranges !== "string" || typeof flags.out !== "string") usage();
  try {
    let forbid = [];
    try { const c = loadConfig(typeof flags.config === "string" ? flags.config : undefined); forbid = [c.driveMedia, c.docsDir].filter((x) => typeof x === "string" && !x.includes("PLACEHOLDER")); } catch {}
    const ranges = JSON.parse(flags.ranges.startsWith("@") ? readFileSync(flags.ranges.slice(1), "utf8") : flags.ranges);
    const r = await maskVoice({ voice: positional[0], ranges, out: flags.out, mode: typeof flags.mode === "string" ? flags.mode : "beep", sfx: typeof flags.sfx === "string" ? flags.sfx : undefined, forbid });
    process.stdout.write(`${JSON.stringify(r)}\n`);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
}
