/**
 * Loại chuyện và mốc của kênh (cổng quyết, skill không tự liệt kê).
 *
 *   node scripts/chien-luoc.mjs --kenh <docsDir>/kenh.json
 *
 * In một dòng JSON: {ok, nguon: "kenh"|"mau", loai_chuyen: [{so, ten, vi_du?}], moc: [...], tin_vui: [so…], mac_dinh, cau}.
 * `nguon` = "mau": kênh chưa khai `chien_luoc`, đang dùng bộ mẫu của kênh tư vấn viên. `mac_dinh` = số ghi khi không rõ loại.
 * `cau` = câu liệt kê "1 …, 2 …" để chép nguyên. Không có file kenh.json → bộ mẫu. Thoát 1: sai cách dùng, file hỏng, hoặc khai sai.
 */
import { existsSync, readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { docChienLuoc } from "./lib/chien-luoc.mjs";

if (isMain(import.meta.url)) {
  const { flags } = parseArgs(process.argv.slice(2));
  if (typeof flags.kenh !== "string") { console.error("Cách dùng: chien-luoc.mjs --kenh <docsDir>/kenh.json"); process.exit(1); }
  let r;
  try {
    r = docChienLuoc(existsSync(flags.kenh) ? JSON.parse(readFileSync(flags.kenh, "utf8")) : null);
  } catch (e) { console.error(`Lỗi: không đọc được ${flags.kenh}: ${e.message}`); process.exit(1); }
  if (!r.ok) { console.error(`Lỗi: ${r.loi.join("; ")}`); process.exit(1); }
  process.stdout.write(`${JSON.stringify(r)}\n`);
}
