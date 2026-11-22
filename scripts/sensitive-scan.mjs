/**
 * Quét lời nói, phụ đề, tiêu đề/caption tìm từ nhạy cảm với nền tảng (danh sách do kênh/nền tảng cung cấp, không có sẵn từ nào).
 *
 *   node scripts/sensitive-scan.mjs <transcript.json | thư mục chứa transcript.json> [--list <json>] [--captions <html|json>]
 *        [--text "<tiêu đề hoặc caption>"] [--config p]
 *
 * Danh sách: [{"tier":"A|B|C","category":"…","patterns":["cụm chữ thường có dấu"],"note":"…","action":"canh_bao|de_nghi_che|chi_ghi_chu","loose":false}].
 * --list (hoặc `sensitiveList` trong config.json, bỏ qua nếu còn PLACEHOLDER). Khớp theo CHUỖI TỪ nguyên vẹn (NFC, chữ thường, bỏ dấu câu),
 * trong một câu hoặc xuyên hai câu khi khe < 0,6 s; không bao giờ khớp một phần của từ; cụm dài nhất thắng; `loose: true` cho phép
 * chữ chép không dấu. Mỗi hit: {tier, category, pattern, action, note, start, end, words, context, source: transcript|caption|text}
 * (start = từ đầu − 0,05 s, end = từ cuối + 0,08 s, kẹp trong [0, độ dài file]; null với source text).
 * In {hits, counts:{A,B,C}}; thoát 0 kể cả có hit (hit là dữ liệu), 1 khi sai cách dùng/không đọc được file.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseArgs, isMain, probe } from "./lib/media.mjs";
import { loadConfig } from "./lib/config.mjs";
import { readList, scan } from "./lib/sensitive.mjs";

export { scan, readList };

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const usage = (m) => { console.error(`${m ? `${m}\n` : ""}Cách dùng: sensitive-scan.mjs <transcript.json | thư mục> [--list <json>] [--captions <html|json>] [--text "<chữ>"] [--config p]`); process.exit(1); };
  const input = positional[0];
  if (!input) usage();
  try {
    let listPath = typeof flags.list === "string" ? flags.list : undefined;
    if (!listPath) {
      try {
        const c = loadConfig(typeof flags.config === "string" ? flags.config : undefined);
        if (typeof c.sensitiveList === "string" && !c.sensitiveList.includes("PLACEHOLDER")) listPath = c.sensitiveList;
      } catch {}
    }
    if (!listPath) usage("Thiếu danh sách từ nhạy cảm: truyền --list <json> hoặc đặt sensitiveList trong config.json");
    const list = readList(listPath);
    if (!existsSync(input)) throw new Error(`Không thấy ${input}`);
    const isDir = statSync(input).isDirectory();
    const tfile = isDir ? join(input, "transcript.json") : input;
    if (!existsSync(tfile)) throw new Error(`Không thấy bản chép lời: ${tfile}`);
    let transcript;
    try { transcript = JSON.parse(readFileSync(tfile, "utf8")); } catch (e) { throw new Error(`Bản chép lời không đọc được (${tfile}): ${e.message}`); }
    let duration;
    if (isDir) {
      for (const n of ["voice.wav", "audio.wav"]) {
        if (existsSync(join(input, n))) { try { const d = (await probe(join(input, n))).duration; if (d > 0) { duration = d; break; } } catch {} }
      }
    }
    const captions = typeof flags.captions === "string" ? readFileSync(flags.captions, "utf8") : undefined;
    const text = typeof flags.text === "string" ? flags.text : undefined;
    const r = scan({ transcript, captions, text }, list, duration ? { duration } : {});
    process.stdout.write(`${JSON.stringify(r)}\n`);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
}
