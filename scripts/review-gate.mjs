/**
 * Cửa chặn trước khi đăng: file này có được đăng không (theo review.json và hợp đồng dữ liệu)?
 *
 *   node scripts/review-gate.mjs <thư mục dự án> --file <mp4> [--accepted <json|@file>]
 *
 * --accepted: bản ghi chủ kênh đã Duyệt (Điều phối đọc từ tab Nhật ký): {"sha256":"<sha256 bản nháp>","flags":[4,7]}.
 * In một dòng JSON {ok, reason, message?}. Thoát 0 khi được đăng, 3 khi bị chặn, 1 khi sai cách dùng/thiếu file.
 * reason: ok | khong_co_review | review_hong | khong_dat | chap_nhan_khong_khop | thieu_final | final_khong_dat |
 *   final_sai_file | final_sai_sha256 | dau_du_an_lech | thoi_luong_lech | review_cu_hon_file.
 */
import { readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { checkReviewGate } from "./lib/review-gate.mjs";

export { checkReviewGate };

export function readJsonArg(v) {
  if (typeof v !== "string") return null;
  return JSON.parse(v.startsWith("@") ? readFileSync(v.slice(1), "utf8") : v);
}

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const usage = (m) => { console.error(`${m ? `${m}\n` : ""}Cách dùng: review-gate.mjs <thư mục dự án> --file <mp4> [--accepted <json|@file>]`); process.exit(1); };
  if (!positional[0] || typeof flags.file !== "string") usage();
  let r;
  try {
    r = await checkReviewGate({ projectDir: positional[0], file: flags.file, accepted: readJsonArg(flags.accepted) });
  } catch (e) {
    usage(`Lỗi: ${e.message}`);
  }
  process.stdout.write(`${JSON.stringify(r)}\n`);
  process.exit(r.ok ? 0 : 3);
}
