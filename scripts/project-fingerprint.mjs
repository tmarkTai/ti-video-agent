/**
 * Dấu dự án (mã băm các đầu vào của dự án clip) theo hợp đồng dữ liệu.
 *
 *   node scripts/project-fingerprint.mjs <thư mục dự án> [--quick]
 *
 * In một dòng JSON {fingerprint, quick, parts}. `fingerprint` = mã băm NỘI DUNG của data/cat.json, data/kenh.json, index.html,
 * style.css, compositions/*.html, assets/** và mọi file trong media/ (không tính renders/, cache, lịch sử, review.json).
 * `quick` = biến thể nhanh cũ (tên + cỡ media): chỉ để kiểm sơ bộ, không so với `fingerprint`. --quick chỉ tính `quick`
 * (in {quick, parts}, không có `fingerprint`). Thoát 0; 1 khi thiếu đối số hoặc dự án thiếu file.
 */
import { existsSync, statSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { projectFingerprint } from "./lib/project-fingerprint.mjs";

export { projectFingerprint };

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const dir = positional[0];
  if (!dir) { console.error("Cách dùng: project-fingerprint.mjs <thư mục dự án> [--quick]"); process.exit(1); }
  try {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`Không thấy thư mục dự án: ${dir}`);
    process.stdout.write(`${JSON.stringify(projectFingerprint(dir, { quickOnly: flags.quick === true }))}\n`);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
}
