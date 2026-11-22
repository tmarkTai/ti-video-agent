/**
 * Cửa chặn trước khi đăng: file này có được đăng không (theo review.json và hợp đồng dữ liệu)? Cùng một lời gọi cho mọi nền tảng
 * (TikTok, Facebook, bước nào đăng cũng phải qua đây).
 *
 *   node scripts/review-gate.mjs <thư mục dự án> --file <mp4> [--accepted <json|@file>] [--platform tiktok|facebook]
 *
 * --accepted: bản ghi chủ kênh đã Duyệt (Điều phối đọc từ tab Nhật ký): {"sha256":"<review.json.sha256>","flags":[4,7]} (sha256 64 hex,
 *   flags là số nguyên 1–9, gồm cờ 9 từ nhạy cảm; có thể thêm "finalSha256" thì phải đúng mã băm của file). --platform chỉ được ghi lại trong kết quả.
 * In một dòng JSON {ok, reason, message?, platform?}. Thoát 0 khi được đăng, 3 khi bị chặn (kể cả --accepted không đọc được),
 * 1 khi sai cách dùng/thiếu file.
 * reason: ok | khong_co_review | review_hong | khong_dat | chap_nhan_hong | chap_nhan_khong_khop | thieu_final | final_khong_dat |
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
  const usage = (m) => { console.error(`${m ? `${m}\n` : ""}Cách dùng: review-gate.mjs <thư mục dự án> --file <mp4> [--accepted <json|@file>] [--platform tiktok|facebook]`); process.exit(1); };
  if (!positional[0] || typeof flags.file !== "string") usage();
  if (flags.platform !== undefined && !["tiktok", "facebook"].includes(flags.platform)) usage("--platform chỉ nhận tiktok hoặc facebook");
  let accepted = null;
  let bad = null;
  if (flags.accepted !== undefined) {
    try { accepted = readJsonArg(flags.accepted); } catch (e) { bad = { ok: false, reason: "chap_nhan_hong", message: `--accepted không đọc được: ${e.message}` }; }
  }
  let r = bad;
  if (!r) {
    try {
      r = await checkReviewGate({ projectDir: positional[0], file: flags.file, accepted });
    } catch (e) {
      usage(`Lỗi: ${e.message}`);
    }
  }
  if (flags.platform) r = { ...r, platform: flags.platform };
  process.stdout.write(`${JSON.stringify(r)}\n`);
  process.exit(r.ok ? 0 : 3);
}
