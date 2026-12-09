/**
 * Tự đăng sau khi dựng (cổng quyết, Điều phối không tự cho clip qua bước duyệt).
 *
 *   node scripts/tu-dang-sau-dung.mjs --in <file.json>
 *
 * <file.json> = {"khoa": "<tu_dang_sau_dung ở tab Cấu hình>", "nhat_ky": [mọi dòng tab Nhật ký, đúng thứ tự, tên cột làm khoá],
 *                "co": [số cờ của review.json], "mau_dau": true|false}
 * In một dòng JSON: {ok, tu_duyet, tu_xu_ly, ly_do, dem, nen_hoi, cau_hoi, viec_moi}.
 *   tu_duyet = true: clip được coi như chủ kênh đã Duyệt ở bước duyệt clip (khoá bật hay trống, không dính quy định cứng).
 *   tu_xu_ly = [cờ]: cờ quy định cứng (1, 2, 4, 9): Điều phối giao sửa cho an toàn rồi kiểm lại, không hỏi chủ kênh.
 *   nen_hoi = true: gửi `cau_hoi` cho chủ kênh và nối một dòng Nhật ký có Việc = `viec_moi`.
 * Thoát 1: sai cách dùng, file hỏng, dữ liệu sai dạng.
 */
import { readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { xetTuDang } from "./lib/tu-dang-sau-dung.mjs";

if (isMain(import.meta.url)) {
  const { flags } = parseArgs(process.argv.slice(2));
  if (typeof flags.in !== "string") { console.error("Cách dùng: tu-dang-sau-dung.mjs --in <file.json>"); process.exit(1); }
  let r;
  try { r = xetTuDang(JSON.parse(readFileSync(flags.in, "utf8"))); } catch (e) { console.error(`Lỗi: không đọc được ${flags.in}: ${e.message}`); process.exit(1); }
  if (!r.ok) { console.error(`Lỗi: ${r.loi.join("; ")}`); process.exit(1); }
  process.stdout.write(`${JSON.stringify(r)}\n`);
}
