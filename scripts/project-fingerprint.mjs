/**
 * Dấu dự án (mã băm các đầu vào của dự án clip) theo hợp đồng dữ liệu.
 *
 *   node scripts/project-fingerprint.mjs <thư mục dự án> [--deep]
 *
 * In một dòng JSON {fingerprint, parts[, deepFingerprint]}. `fingerprint` bằng đúng lệnh trong hợp đồng
 * (cat.json, kenh.json, index.html, compositions/*.html, danh sách media kèm cỡ); không tính renders/, cache, lịch sử.
 * --deep: thêm mã băm nội dung media. Thoát 0; 1 khi thiếu đối số hoặc dự án thiếu file.
 */
import { existsSync, statSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { projectFingerprint } from "./lib/project-fingerprint.mjs";

export { projectFingerprint };

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const dir = positional[0];
  if (!dir) { console.error("Cách dùng: project-fingerprint.mjs <thư mục dự án> [--deep]"); process.exit(1); }
  try {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`Không thấy thư mục dự án: ${dir}`);
    process.stdout.write(`${JSON.stringify(projectFingerprint(dir, { deep: flags.deep === true }))}\n`);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
}
