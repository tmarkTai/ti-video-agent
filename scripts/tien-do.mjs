/**
 * Dòng tiến độ cho một ngày đăng.
 *
 *   node scripts/tien-do.mjs <tien-do.json> --ngay <YYYY-MM-DD> --kenh <docsDir>/kenh.json
 *
 * <tien-do.json> = mảng các dòng tab `Tiến độ nghề` chép từ Sheet (tên cột làm khoá).
 * In {text, row, canh_bao}; text null khi chưa có dòng nào tới ngày đăng hay kenh.json chưa có mau_tien_do.
 * Cảnh báo dòng sai ra stderr. Thoát 0 xong; 1 sai cách dùng hoặc lỗi đọc file.
 */
import { readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { dongTienDo } from "./lib/tien-do.mjs";

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const f = positional[0];
  if (!f || typeof flags.ngay !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(flags.ngay)) {
    console.error("Cách dùng: tien-do.mjs <tien-do.json> --ngay <YYYY-MM-DD> [--kenh <kenh.json>]");
    process.exit(1);
  }
  try {
    const rows = JSON.parse(readFileSync(f, "utf8"));
    const kenh = typeof flags.kenh === "string" ? JSON.parse(readFileSync(flags.kenh, "utf8")) : {};
    const r = dongTienDo(rows, flags.ngay, kenh.mau_tien_do);
    for (const c of r.canh_bao) console.error(`Cảnh báo: ${c}`);
    process.stdout.write(`${JSON.stringify(r)}\n`);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
}
