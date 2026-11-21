/**
 * Kiểm phụ đề khớp tiếng ở 5 điểm (đầu, 25%, 50%, 75%, cuối): so giờ bắt đầu nhóm phụ đề trong compositions/captions.html
 * với các đoạn có tiếng đo (detectSpeech) trên media/loi.wav.
 *
 *   node scripts/caption-sync-check.mjs <thư mục dự án> [--voice <wav>] [--captions <html>]
 *
 * In một dòng JSON {ok, tolerance, maxAbsOffset, spots:[{index,start,text,offset,state}], groups}. offset (giây): 0 = trong tiếng,
 * âm = phụ đề hiện SỚM trước lời, dương = trễ. ok khi mọi |offset| ≤ 0,25. Thoát 0 khi ok, 3 khi lệch, 1 khi thiếu file/đối số.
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
