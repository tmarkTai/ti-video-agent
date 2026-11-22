/**
 * Kiểm phụ đề khớp tiếng ở 5 điểm (đầu, 25%, 50%, 75%, cuối): so giờ bắt đầu nhóm phụ đề trong compositions/captions.html
 * với ONSET (lúc bắt đầu mỗi đoạn có tiếng, detectSpeech tách ở khoảng lặng ≥ 0,25 s) trên media/loi.wav.
 *
 *   node scripts/caption-sync-check.mjs <thư mục dự án> [--voice <wav>] [--captions <html>]
 *
 * In một dòng JSON {ok, tolerance, coverage, measurable, maxAbsOffset, spots:[{index,start,text,offset,state}], groups}.
 * state: khop | som (hiện sớm, offset âm) | tre (trễ sau onset, offset dương) | khong_do_duoc (giữa tiếng liền một mạch, xa
 * mọi onset: không có gì để so) | khong_co_tieng. coverage = tỷ lệ điểm đo được. ok khi không điểm đo được nào lệch quá 0,25 s
 * VÀ coverage ≥ 0,5 (không đủ điểm đo được thì không coi là khớp). Thoát 0 khi ok, 3 khi không ok, 1 khi thiếu file/đối số.
 */
import { parseArgs, isMain } from "./lib/media.mjs";
import { checkCaptionSync } from "./lib/caption-sync.mjs";

export { checkCaptionSync };

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (!positional[0]) { console.error("Cách dùng: caption-sync-check.mjs <thư mục dự án> [--voice <wav>] [--captions <html>]"); process.exit(1); }
  let r;
  try {
    r = await checkCaptionSync(positional[0], {
      ...(typeof flags.voice === "string" ? { voice: flags.voice } : {}),
      ...(typeof flags.captions === "string" ? { captions: flags.captions } : {}),
    });
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
  process.stdout.write(`${JSON.stringify(r)}\n`);
  process.exit(r.ok ? 0 : 3);
}
