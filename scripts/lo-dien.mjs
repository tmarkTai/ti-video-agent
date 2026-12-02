/**
 * Clip lộ diện của kênh giấu mặt (cổng quyết, Biên kịch không tự đặt ngày).
 *
 *   node scripts/lo-dien.mjs --kenh <docsDir>/kenh.json --thang YYYY-MM --giai-doan an_danh|lo_dien
 *
 * In một dòng JSON: {ok, can_clip, ngay, qua_han, nhac, hoi}. `can_clip` = true: tháng đang soạn phải có một clip lộ diện đúng `ngay`.
 * `hoi` khác null: câu cần hỏi chủ kênh (chưa có ngày, hoặc ngày đã qua). Không có file kenh.json = chưa có ngày.
 * Thoát 1: sai cách dùng, file hỏng, ngày hay tháng sai dạng.
 */
import { existsSync, readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { xetLoDien } from "./lib/lo-dien.mjs";

if (isMain(import.meta.url)) {
  const { flags } = parseArgs(process.argv.slice(2));
  const s = (k) => (typeof flags[k] === "string" ? flags[k] : null);
  if (!s("kenh") || !s("thang") || !s("giai-doan")) { console.error("Cách dùng: lo-dien.mjs --kenh <docsDir>/kenh.json --thang YYYY-MM --giai-doan an_danh|lo_dien"); process.exit(1); }
  let r;
  try {
    r = xetLoDien({ giai_doan: s("giai-doan"), kenh: existsSync(s("kenh")) ? JSON.parse(readFileSync(s("kenh"), "utf8")) : null, thang: s("thang") });
  } catch (e) { console.error(`Lỗi: không đọc được ${s("kenh")}: ${e.message}`); process.exit(1); }
  if (!r.ok) { console.error(`Lỗi: ${r.loi.join("; ")}`); process.exit(1); }
  process.stdout.write(`${JSON.stringify(r)}\n`);
}
