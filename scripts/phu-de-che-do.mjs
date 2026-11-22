/**
 * Cách làm phụ đề khi dựng (I-2): dự án đã dựng giữ công cụ và giờ phụ đề, trừ khi lời cắt lại, Sửa chạm phụ đề, hay chưa có phụ đề.
 *
 *   node scripts/phu-de-che-do.mjs <P> [--sua-phu-de]          in {che_do: giu|nap_lai|moi, ly_do, cong_cu, gap}
 *   node scripts/phu-de-che-do.mjs <P> --ghi [--gap 0.35] [--cu]  ghi dấu data/phu-de-nguon.json sau khi nạp phụ đề
 *
 * Thoát 0 xong; 1 sai cách dùng hoặc lỗi.
 */
import { parseArgs, isMain } from "./lib/media.mjs";
import { captionMode, writeCaptionMark, MARK } from "./lib/phu-de-che-do.mjs";

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const P = positional[0];
  if (!P) { console.error("Cách dùng: phu-de-che-do.mjs <P> [--sua-phu-de] | <P> --ghi [--gap <giây>] [--cu]"); process.exit(1); }
  try {
    if (flags.ghi === true) {
      const gap = typeof flags.gap === "string" ? Number(flags.gap) : null;
      if (gap !== null && !(gap > 0)) throw new Error(`--gap không hợp lệ: ${flags.gap}`);
      writeCaptionMark(P, flags.cu === true ? { congCu: "cu", gap, dtw: false } : { gap });
      process.stdout.write(`${JSON.stringify({ ok: true, ghi: MARK })}\n`);
    } else process.stdout.write(`${JSON.stringify(captionMode(P, { suaPhuDe: flags["sua-phu-de"] === true }))}\n`);
  } catch (e) { console.error(`Lỗi: ${e.message}`); process.exit(1); }
}
