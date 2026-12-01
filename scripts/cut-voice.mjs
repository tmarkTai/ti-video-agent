/**
 * Dựng MỘT file lời đã cắt cho clip (và chuẩn bị nhạc nền).
 *
 *   node scripts/cut-voice.mjs <thư mục inbox> --keep <json|@file> --out <wav> [--bo <json|@file>] [--clamp <start,end>] [--join-pause <giây>] [--no-snap] [--no-loudnorm] [--config p]
 *        [--music <mp3> --length <giây> --out-music <mp3>]
 *   node scripts/cut-voice.mjs --music <mp3> --length <giây> --out-music <mp3>        (chỉ chuẩn bị nhạc)
 *
 * --keep: [{start,end,inbox?,bo?}] giây của voice.wav (inbox riêng cho đoạn lấy từ thư mục khác: đường dẫn hoặc tên thư mục
 *   cùng cấp). --bo: các khoảng bỏ khỏi lời (câu chủ kênh bảo bỏ), đoạn còn lại ≤ 0,1 s bị bỏ. --clamp: kẹp đoạn giữ vào [start,end].
 * --join-pause: khoảng nghỉ tối thiểu ở mỗi chỗ nối hai đoạn không liền nhau (mặc định 0 = không chèn). Tính cả phần lặng sẵn có ở hai
 *   mép (dưới −38 dBFS); thiếu thì chèn lặng, hai mép mờ 10 ms; đoạn trước có `pauseAfter`. Dựng: 0,4 cho `loai` tam_su, 0,24 cho loại khác.
 * Điểm cắt (E3): mỗi mép đoạn tự dời về khoảng lặng gần nhất trong ±0,25 s theo dạng sóng voice.wav (dưới −38 dBFS, ≥ 20 ms; không có thì
 *   chỗ trũng sâu ≥ 12 dB), để không cắt giữa chữ, không lọt đuôi chữ kề. Mép do --bo tạo ra chỉ dời ra xa câu bị bỏ; mép đầu/cuối file và
 *   hai đoạn liền nhau giữ đúng chỗ nối. Đoạn đã dời có `snap: {in?, out?}` (giây); `snap.khong_lang` liệt kê mép nằm giữa tiếng mà không
 *   tìm được chỗ lặng (nghe lại chỗ đó). --no-snap: cắt đúng mốc đưa vào.
 * Cắt chính xác từng mẫu, 48 kHz mono PCM16, chỗ nối chéo mờ 10 ms theo công suất đều (không "tách"), mờ 5 ms ở hai đầu file,
 * rồi chuẩn hoá loudnorm I=-16/TP=-2/LRA=11 (chuẩn lời −16 LUFS, --no-loudnorm để bỏ). Độ dài file = tổng các đoạn + phần lặng chèn, nên `at` khớp timeline.
 * --music: lặp nếu ngắn hơn --length, cắt đúng độ dài, không đổi mức (khuôn đặt level_db).
 * In {out, duration (đo trên file đã ghi), expectedDuration (tổng các đoạn + lặng chèn), lufs (đo trên file đã ghi, khi có loudnorm),
 * pieces:[{in,out,at,pauseAfter?,snap?,inbox?}], snap:{radius,moved,khong_lang}, music?:{out,duration}, gop?, chong?}. Mọi đoạn keep/bo
 * phải là số hợp lệ 0 ≤ start < end nằm trong file; sai thì thoát 1. Hai đoạn keep liền nhau cùng nguồn mà chồng nhau được gộp thành
 * một (`gop`: [{keep:[i,…], start, end}]); đoạn cùng nguồn không liền nhau mà chồng lên đoạn đã dùng thì bị cắt phần chồng để không
 * lặp tiếng (`chong`: [{keep, start, end, voi, bo_ca_doan?}]) — ghi `log`, không phải lỗi. Từ chối --out/--out-music trong Drive/CloudStorage. Thoát 0; 1 khi lỗi/sai đối số.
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
    console.error(`${m ? `${m}\n` : ""}Cách dùng: cut-voice.mjs <thư mục inbox> --keep <json|@file> --out <wav> [--bo <json|@file>] [--clamp s,e] [--join-pause giây] [--no-snap] [--no-loudnorm] [--music <mp3> --length <giây> --out-music <mp3>]`);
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
      const joinPause = flags["join-pause"] === undefined ? 0 : Number(flags["join-pause"]);
      if (!(Number.isFinite(joinPause) && joinPause >= 0)) usage("--join-pause phải là số giây ≥ 0");
      const clamp = typeof flags.clamp === "string" ? (([start, end]) => ({ start, end }))(flags.clamp.split(",").map(Number)) : undefined;
      Object.assign(result, await cutVoice({
        inbox: positional[0], keep: jsonArg(flags.keep), out: flags.out,
        bo: typeof flags.bo === "string" ? jsonArg(flags.bo) : [], clamp, loudnorm: flags["no-loudnorm"] !== true, joinPause, forbid, snap: flags["no-snap"] !== true,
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
