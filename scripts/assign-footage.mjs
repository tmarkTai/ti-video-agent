/**
 * Đọc/ghi `canh.json.assigned` của thư mục clip thô trong <workDir>/_inbox/ (quyết định clip thô mới hay cũ).
 *
 *   node scripts/assign-footage.mjs <thư mục inbox> --code <YYMM-NN> [--reassign <mã cũ>]
 *   node scripts/assign-footage.mjs <thư mục inbox | thư mục _inbox> --status
 *
 * --code: ghi assigned {code, at} nguyên tử, giữ nguyên các trường khác của canh.json. Không bao giờ xoá/đổi gán sẵn có:
 *   cùng mã → không đổi gì; mã khác → thoát 3 (kèm assigned hiện tại) trừ khi --reassign đúng bằng mã cũ.
 *   Cần canh.json đã có (Phân cảnh ghi trước); không tạo canh.json mới.
 * --status: in {dir, name, hasMeta, hasCanh, assigned, isNew}; nếu đường dẫn là cả thư mục _inbox (không có meta.json)
 *   thì in {dirs:[…]} cho mọi thư mục con có meta.json. isNew = có meta.json và chưa có assigned.
 * Thoát 0 xong; 3 bị từ chối vì đã gán; 1 sai cách dùng hoặc lỗi.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs, isMain } from "./lib/media.mjs";
import { assignFootage, footageStatus, listInbox } from "./lib/assign-footage.mjs";

export { assignFootage, footageStatus, listInbox };

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const dir = positional[0];
  const usage = (m) => { console.error(`${m ? `${m}\n` : ""}Cách dùng: assign-footage.mjs <thư mục inbox> --code <YYMM-NN> [--reassign <mã cũ>] | --status`); process.exit(1); };
  if (!dir) usage();
  if (!existsSync(dir)) usage(`Không thấy thư mục: ${dir}`);
  try {
    if (flags.status === true) {
      const out = existsSync(join(dir, "meta.json")) || existsSync(join(dir, "canh.json")) ? footageStatus(dir) : { dirs: listInbox(dir) };
      process.stdout.write(`${JSON.stringify(out)}\n`);
    } else if (typeof flags.code === "string") {
      const r = assignFootage(dir, { code: flags.code, reassign: typeof flags.reassign === "string" ? flags.reassign : undefined });
      process.stdout.write(`${JSON.stringify({ ok: true, ...r })}\n`);
    } else usage();
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.stdout.write(`${JSON.stringify({ ok: false, message: e.message, ...(e.assigned ? { assigned: e.assigned } : {}) })}\n`);
    process.exit(e.exitCode === 3 ? 3 : 1);
  }
}
