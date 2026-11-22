/**
 * Dựng MỘT file lời đã cắt cho clip (và chuẩn bị nhạc nền).
 *
 *   node scripts/cut-voice.mjs <thư mục inbox> --keep <json|@file> --out <wav> [--bo <json|@file>] [--clamp <start,end>] [--no-loudnorm] [--config p]
 *        [--music <mp3> --length <giây> --out-music <mp3>]
 *   node scripts/cut-voice.mjs --music <mp3> --length <giây> --out-music <mp3>        (chỉ chuẩn bị nhạc)
 *
 * --keep: [{start,end,inbox?,bo?}] giây của voice.wav (inbox riêng cho đoạn lấy từ thư mục khác: đường dẫn hoặc tên thư mục
 *   cùng cấp). --bo: các khoảng bỏ khỏi lời (câu chủ kênh bảo bỏ), đoạn còn lại ≤ 0,1 s bị bỏ. --clamp: kẹp đoạn giữ vào [start,end].
 * Cắt chính xác từng mẫu, 48 kHz mono PCM16, chỗ nối chéo mờ 10 ms theo công suất đều (không "tách"), mờ 5 ms ở hai đầu file,
 * rồi chuẩn hoá loudnorm I=-16/TP=-2/LRA=11 (--no-loudnorm để bỏ). Độ dài file = tổng các đoạn, nên `at` khớp timeline.
 * --music: lặp nếu ngắn hơn --length, cắt đúng độ dài, không đổi mức (khuôn đặt level_db).
 * In {out, duration (đo trên file đã ghi), expectedDuration (tổng các đoạn), pieces:[{in,out,at,inbox?}], music?:{out,duration}}. Mọi đoạn keep/bo
 * phải là số hợp lệ 0 ≤ start < end nằm trong file, keep không chồng nhau; sai thì thoát 1. Từ chối --out/--out-music trong Drive/CloudStorage. Thoát 0; 1 khi lỗi/sai đối số.
 */
import { readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { loadConfig } from "./lib/config.mjs";
import { cutVoice, prepareMusic, subtractRanges, buildKeep, mixPieces } from "./lib/cut-voice.mjs";

export { cutVoice, prepareMusic, subtractRanges, buildKeep, mixPieces };

const jsonArg = (v) => JSON.parse(v.startsWith("@") ? readFileSync(v.slice(1), "utf8") : v);

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const usage = (m) => {
    console.error(`${m ? `${m}\n` : ""}Cách dùng: cut-voice.mjs <thư mục inbox> --keep <json|@file> --out <wav> [--bo <json|@file>] [--clamp s,e] [--no-loudnorm] [--music <mp3> --length <giây> --out-music <mp3>]`);
    process.exit(1);
  };
  const wantVoice = flags.keep !== undefined || flags.out !== undefined || positional[0] !== undefined;
  const wantMusic = flags.music !== undefined;
  if (!wantVoice && !wantMusic) usage();
  try {
    const result = {};
    let forbid = [];
    try { const c = loadConfig(typeof flags.config === "string" ? flags.config : undefined); forbid = [c.driveMedia, c.docsDir].filter((x) => typeof x === "string" && !x.includes("PLACEHOLDER")); } catch {}
    if (wantVoice) {
      if (!positional[0] || typeof flags.keep !== "string" || typeof flags.out !== "string") usage("Cần đủ <thư mục inbox>, --keep và --out");
      const clamp = typeof flags.clamp === "string" ? (([start, end]) => ({ start, end }))(flags.clamp.split(",").map(Number)) : undefined;
      Object.assign(result, await cutVoice({
        inbox: positional[0], keep: jsonArg(flags.keep), out: flags.out,
        bo: typeof flags.bo === "string" ? jsonArg(flags.bo) : [], clamp, loudnorm: flags["no-loudnorm"] !== true, forbid,
      }));
    }
    if (wantMusic) {
      if (typeof flags.music !== "string" || typeof flags["out-music"] !== "string" || typeof flags.length !== "string") usage("Nhạc cần đủ --music, --length và --out-music");
      result.music = await prepareMusic({ music: flags.music, length: Number(flags.length), out: flags["out-music"], forbid });
    }
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
}
