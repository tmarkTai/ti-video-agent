/**
 * Kiểm phụ đề khớp tiếng ở tối đa 5 điểm đo tại ĐẦU ĐOẠN TIẾNG của media/loi.wav: mỗi đoạn có tiếng (detectSpeech, tách ở khoảng lặng
 * ≥ 0,25 s) mở đầu bằng một onset; onset dời tới chỗ tiếng nói lên (bỏ tiếng hít hơi nhỏ trước câu). Mỗi onset được so với nhóm phụ đề
 * (compositions/captions.html) bắt đầu gần nó nhất, trong khoảng lặng ngay trước hoặc trong chính đoạn tiếng đó. Bỏ onset trước khi
 * thẻ tiêu đề tắt (data/cat.json `title`), onset không có nhóm để so, và onset đang nằm dưới một nhóm hiện từ trước chỗ ngừng.
 *
 *   node scripts/caption-sync-check.mjs <thư mục dự án> [--voice <wav>] [--captions <html>]
 *
 * In một dòng JSON {ok, tolerance, coverage, measurable, maxAbsOffset, titleEnd, nguong_lang_db, spots:[{index,start,text,onset,offset,state}], bo_qua:{n, onsets}, groups}.
 * nguong_lang_db: ngưỡng lặng đã dùng để tách đoạn tiếng (−38 dBFS; lời nền ồn không có chỗ nào dưới −38 thì thử ngưỡng cao dần theo
 * nền ồn của chính file, tới khi đo được ≥ 50% điểm). Đo ở ngưỡng nâng mà có điểm som/tre thì có thêm kiem_tay:[{start, onset, offset,
 * state}]: điểm đó có thể là tiếng ồn ngay trước lời, phải nghe/xem dạng sóng lại trước khi coi là phụ đề lệch.
 * bo_qua: onset không đo vì một nhóm hiện từ trước chỗ ngừng còn hiện qua nó (m-3); n lớn thì kiểm tay các onset đó.
 * state: khop | som (hiện sớm, offset âm) | tre (trễ sau onset, offset dương; chỉ khi chính onset đó đo được) | khong_do_duoc
 * (thiếu điểm đo: nhóm rải đều để kiểm tay, onset/offset null) | khong_co_tieng. coverage = số điểm đo được / 5 (ít nhóm hơn thì / số
 * nhóm). ok khi không điểm đo được nào lệch quá 0,25 s VÀ coverage ≥ 0,5. Thoát 0 khi ok, 3 khi không ok, 1 khi thiếu file/đối số.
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
