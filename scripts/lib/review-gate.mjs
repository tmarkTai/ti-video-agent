import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { probe } from "./media.mjs";
import { projectFingerprint } from "./project-fingerprint.mjs";
import { sha256File } from "./result-file.mjs";

export const DURATION_TOLERANCE = 0.05;
const CLOCK_SLACK_MS = 1000;

const flagList = (flags) => [...new Set((flags ?? []).map((f) => (typeof f === "number" ? f : f?.flag)))].filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
const no = (reason, message, details) => ({ ok: false, reason, message, ...(details ? { details } : {}) });

/**
 * File `file` có được đăng không? Theo hợp đồng ("review.json"):
 *  1. review.json có và đọc được;
 *  2. `pass` = true, hoặc `accepted` ({sha256, flags}, bản ghi chủ kênh Duyệt do Điều phối đọc từ Nhật ký) có sha256 đúng
 *     sha256 bản nháp trong review.json và đúng danh sách cờ của nó;
 *  3. review.final có: pass = true, file = file này, sha256 = mã băm của file; chế độ "nhanh": final.inputs = review.inputs =
 *     dấu dự án hiện tại; thời lượng thật của file lệch final.duration (và review.duration khi nhanh) ≤ 0,05 s;
 *  4. lần kiểm (final.checkedAt) không cũ hơn lần sửa file cuối.
 * Trả {ok:true, reason:"ok"} hoặc {ok:false, reason, message}. Ném lỗi khi thiếu file/thư mục (lỗi dùng).
 */
export async function checkReviewGate({ projectDir, file, accepted = null, probeDuration = async (f) => (await probe(f)).duration }) {
  if (!projectDir || !existsSync(projectDir)) throw new Error(`Không thấy thư mục dự án: ${projectDir}`);
  if (!file || !existsSync(file) || !statSync(file).isFile()) throw new Error(`Không thấy file cần kiểm: ${file}`);
  const reviewPath = resolve(projectDir, "review.json");
  if (!existsSync(reviewPath)) return no("khong_co_review", "Chưa có review.json: cần Kiểm duyệt");
  let rv;
  try { rv = JSON.parse(readFileSync(reviewPath, "utf8")); } catch (e) { return no("review_hong", `review.json không đọc được: ${e.message}`); }
  if (!rv || typeof rv !== "object") return no("review_hong", "review.json không phải object JSON");

  if (rv.pass !== true) {
    if (!accepted) return no("khong_dat", `review.json không đạt (cờ: ${JSON.stringify(flagList(rv.flags))}); cần chủ kênh Duyệt (anh_quyet kiem_duyet) đúng sha256 bản nháp và đúng cờ`);
    const same = accepted.sha256 === rv.sha256 && JSON.stringify(flagList(accepted.flags)) === JSON.stringify(flagList(rv.flags));
    if (!same) return no("chap_nhan_khong_khop", "Bản ghi chủ kênh Duyệt không khớp sha256 bản nháp hoặc danh sách cờ trong review.json", { reviewSha256: rv.sha256, reviewFlags: flagList(rv.flags) });
  }

  const fin = rv.final;
  if (!fin || typeof fin !== "object") return no("thieu_final", "review.json chưa có kết quả kiểm bản cuối (final)");
  if (fin.pass !== true) return no("final_khong_dat", "Bản cuối chưa đạt kiểm (final.pass khác true)");
  if (!fin.file || resolve(fin.file) !== resolve(file)) return no("final_sai_file", `final.file (${fin.file}) không phải file này (${resolve(file)})`);
  const sha = sha256File(file);
  if (fin.sha256 !== sha) return no("final_sai_sha256", "Mã băm của file khác final.sha256: file đã đổi sau lúc kiểm", { actual: sha, recorded: fin.sha256 });

  const fast = fin.mode === "nhanh";
  if (fast) {
    const current = projectFingerprint(projectDir).fingerprint;
    if (!(fin.inputs === rv.inputs && rv.inputs === current)) {
      return no("dau_du_an_lech", "Kiểm nhanh cần inputs của bản cuối = inputs của bản nháp = dấu dự án hiện tại", { final: fin.inputs, review: rv.inputs, current });
    }
    if (!Number.isFinite(fin.duration) || !Number.isFinite(rv.duration) || Math.abs(fin.duration - rv.duration) > DURATION_TOLERANCE) {
      return no("thoi_luong_lech", `Thời lượng bản cuối (${fin.duration}) và bản nháp (${rv.duration}) lệch quá ${DURATION_TOLERANCE} s`);
    }
  }
  const actual = await probeDuration(file);
  if (!Number.isFinite(fin.duration) || !Number.isFinite(actual) || Math.abs(actual - fin.duration) > DURATION_TOLERANCE) {
    return no("thoi_luong_lech", `Thời lượng thật của file (${actual}) lệch final.duration (${fin.duration}) quá ${DURATION_TOLERANCE} s`);
  }

  const checkedAt = Date.parse(fin.checkedAt ?? rv.checkedAt);
  if (!Number.isFinite(checkedAt)) return no("review_cu_hon_file", "review.json không có checkedAt hợp lệ");
  if (statSync(file).mtimeMs > checkedAt + CLOCK_SLACK_MS) return no("review_cu_hon_file", "File được sửa sau lần kiểm: cần Kiểm duyệt lại");
  return { ok: true, reason: "ok" };
}
