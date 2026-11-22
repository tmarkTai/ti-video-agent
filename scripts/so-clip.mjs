/**
 * Số Clip theo thứ tự lên sóng (E6, E9).
 *
 *   node scripts/so-clip.mjs <ke-hoach.json> [--code <mã>] [--kenh <docsDir>/kenh.json]
 *
 * <ke-hoach.json> = mảng các dòng `Kế hoạch tháng` (mọi tháng) {"Mã", "Ngày đăng", "Giờ", "Duyệt"} chép từ Sheet.
 * Không có --code: in {mã: số Clip}. Có --code: in {code, so_clip, NN (hai chữ số, cho thư mục gói đăng), tap, nhan}; `tap` theo
 * `kenh.json.moc_ngay` dạng {theo_so_clip: true, lech, tu_clip} (null khi chưa tới tu_clip hay kenh.json không dùng kiểu đó),
 * `nhan` = `nhan_tap` với {n} = tap. Thoát 0 xong; 3 mã không có trong kế hoạch (hay dòng Bỏ); 1 sai cách dùng hoặc lỗi.
 */
import { readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { clipNumbers, tapTheoSoClip } from "./lib/schedule.mjs";

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const f = positional[0];
  if (!f) { console.error("Cách dùng: so-clip.mjs <ke-hoach.json> [--code <mã>] [--kenh <kenh.json>]"); process.exit(1); }
  try {
    const so = clipNumbers(JSON.parse(readFileSync(f, "utf8")));
    if (typeof flags.code !== "string") { process.stdout.write(`${JSON.stringify(so)}\n`); process.exit(0); }
    const n = so[flags.code];
    if (!n) { console.error(`Mã ${flags.code} không có trong Kế hoạch tháng (hoặc dòng đã Bỏ)`); process.exit(3); }
    const kenh = typeof flags.kenh === "string" ? JSON.parse(readFileSync(flags.kenh, "utf8")) : {};
    const tap = tapTheoSoClip(n, kenh.moc_ngay);
    const nhan = tap != null && kenh.nhan_tap ? String(kenh.nhan_tap).split("{n}").join(String(tap)) : null;
    process.stdout.write(`${JSON.stringify({ code: flags.code, so_clip: n, NN: String(n).padStart(2, "0"), tap, nhan })}\n`);
  } catch (e) { console.error(`Lỗi: ${e.message}`); process.exit(1); }
}
