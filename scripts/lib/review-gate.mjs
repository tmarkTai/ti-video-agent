import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { probe } from "./media.mjs";
import { projectFingerprint } from "./project-fingerprint.mjs";
import { sha256File } from "./result-file.mjs";

export const DURATION_TOLERANCE = 0.05;
const CLOCK_SLACK_MS = 1000;

const HEX64 = /^[0-9a-f]{64}$/;
const FUTURE_SLACK_MS = 60000;
const isFlag = (n) => Number.isInteger(n) && n >= 1 && n <= 9; // tám cờ an toàn + cờ 9 (từ nhạy cảm với nền tảng)
/** Danh sách cờ (số 1–9 hoặc {flag}) -> mảng số sắp xếp bỏ trùng; null nếu có phần tử sai dạng. */
const flagList = (flags) => {
  if (!Array.isArray(flags)) return null;
  const nums = flags.map((f) => (f !== null && typeof f === "object" ? f.flag : f));
  return nums.every(isFlag) ? [...new Set(nums)].sort((a, b) => a - b) : null;
};
const no = (reason, message, details) => ({ ok: false, reason, message, ...(details ? { details } : {}) });

/**
 * File `file` có được đăng không? Theo hợp đồng ("review.json"):
 *  1. review.json có và đọc được;
 *  2. `pass` = true, hoặc `accepted` ({sha256, flags}, bản ghi chủ kênh Duyệt do Điều phối đọc từ Nhật ký) có sha256 đúng
 *     sha256 bản nháp trong review.json và đúng danh sách cờ của nó;
 *  3. review.final có: pass = true (= không cờ nào của final.flags là mới so với bản nháp và final.technical đạt; cổng kiểm
 *     lại cả hai khi có; kiểm đầy đủ so từng lần thấy cờ: số + chỗ/giờ, `sameFlagInstance`), file = file này, sha256 = mã băm của file; chế độ "nhanh": final.inputs = review.inputs =
 *     dấu dự án hiện tại; thời lượng thật của file lệch final.duration (và review.duration khi nhanh) ≤ 0,05 s;
 *  4. lần kiểm (final.checkedAt) không cũ hơn lần sửa file cuối.
 * Fail closed: review.json phải có `sha256` 64 hex, mọi cờ phải là số nguyên 1–9, `final.mode` là nhanh|day_du, `checkedAt` là
 * ngày hợp lệ không ở tương lai; `accepted` phải là object {sha256 (64 hex), flags (mảng cờ), finalSha256? (nếu có phải đúng mã
 * băm của file)}. Không phụ thuộc nền tảng: dùng cùng lời gọi cho TikTok và Facebook.
 * Trả {ok:true, reason:"ok"} hoặc {ok:false, reason, message}. Ném lỗi khi thiếu file/thư mục (lỗi dùng).
 */
export const AT_TOLERANCE = 1;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const str = (x) => (typeof x === "string" && x.trim() ? x.trim().normalize("NFC").toLowerCase() : null);
/** I-4: hai lần thấy cờ có phải cùng một chỗ không. Có `at` (giây): cùng số, lệch ≤ 1 s, và cùng `vat` khi cả hai ghi `vat`.
 * Không có `at` (cờ của chữ): cùng số, cùng `source`, cùng `pattern` (hay `match`). Không ghi chỗ → không bao giờ trùng. */
export function sameFlagInstance(a, b) {
  if (!isObj(a) || !isObj(b) || a.flag !== b.flag) return false;
  const hasAt = (x) => x.at !== undefined && x.at !== null;
  if ((hasAt(a) && !Number.isFinite(a.at)) || (hasAt(b) && !Number.isFinite(b.at))) return false;   // `at` sai dạng: không đoán chỗ
  if (Number.isFinite(a.at) || Number.isFinite(b.at)) {
    if (!Number.isFinite(a.at) || !Number.isFinite(b.at) || Math.abs(a.at - b.at) > AT_TOLERANCE) return false;
    const va = str(a.vat), vb = str(b.vat);
    return !(va && vb && va !== vb);
  }
  const ta = str(a.pattern) ?? str(a.match), tb = str(b.pattern) ?? str(b.match);
  const sa = str(a.source), sb = str(b.source);
  return Boolean(ta && tb && ta === tb && sa && sb && sa === sb);
}
/** Cờ bản cuối chưa có ở bản nháp. `mode` "nhanh" (bản cuối chép cờ bản nháp): so theo số. Mọi chế độ khác (kiểm đầy đủ, hay
 * không ghi chế độ): so từng lần thấy (số + chỗ/giờ, `sameFlagInstance`); một số trơn không có chỗ là cờ mới. null = sai dạng. */
export function newFinalFlags({ draftFlags = [], finalFlags = [], mode } = {}) {
  const d = flagList(draftFlags), f = flagList(finalFlags);
  if (d === null || f === null) return null;
  if (mode === "nhanh") return f.filter((x) => !d.includes(x));
  return finalFlags.filter((x) => !draftFlags.some((y) => sameFlagInstance(x, y)));
}
/** m-5 + I-4: `final.pass` = không cờ nào của bản cuối là mới so với bản nháp (chủ kênh đã xét), **và** kỹ thuật bản cuối đạt.
 * Kiểm đầy đủ (`mode` "day_du"): cùng số mà khác chỗ (giây lệch > 1 s, khác vật, khác chữ) là cờ mới. */
export function finalPass({ draftFlags = [], finalFlags = [], technicalOk, mode } = {}) {
  const moi = newFinalFlags({ draftFlags, finalFlags, mode });
  return technicalOk === true && moi !== null && moi.length === 0;
}

export async function checkReviewGate({ projectDir, file, accepted = null, probeDuration = async (f) => (await probe(f)).duration }) {
  if (!projectDir || !existsSync(projectDir)) throw new Error(`Không thấy thư mục dự án: ${projectDir}`);
  if (!file || !existsSync(file) || !statSync(file).isFile()) throw new Error(`Không thấy file cần kiểm: ${file}`);
  const reviewPath = resolve(projectDir, "review.json");
  if (!existsSync(reviewPath)) return no("khong_co_review", "Chưa có review.json: cần Kiểm duyệt");
  let rv;
  try { rv = JSON.parse(readFileSync(reviewPath, "utf8")); } catch (e) { return no("review_hong", `review.json không đọc được: ${e.message}`); }
  if (!rv || typeof rv !== "object" || Array.isArray(rv)) return no("review_hong", "review.json không phải object JSON");
  if (typeof rv.sha256 !== "string" || !HEX64.test(rv.sha256)) return no("review_hong", "review.json thiếu sha256 (64 ký tự hex) của bản nháp đã kiểm");
  const reviewFlags = flagList(rv.flags ?? []);
  if (reviewFlags === null) return no("review_hong", "review.json có cờ không phải số nguyên 1–9");
  if (rv.technical && rv.technical.ok === false) return no("khong_dat", "review.json: kiểm kỹ thuật không đạt (technical.ok = false)");

  if (rv.pass !== true) {
    if (accepted === null || accepted === undefined) return no("khong_dat", `review.json không đạt (cờ: ${JSON.stringify(reviewFlags)}); cần chủ kênh Duyệt (anh_quyet kiem_duyet) đúng sha256 bản nháp và đúng cờ`);
    const acceptedFlags = accepted && typeof accepted === "object" && !Array.isArray(accepted) ? flagList(accepted.flags) : null;
    if (acceptedFlags === null || typeof accepted.sha256 !== "string" || !HEX64.test(accepted.sha256)) {
      return no("chap_nhan_hong", "Bản ghi chủ kênh Duyệt phải là object {sha256 (64 hex), flags: [số nguyên 1–9]}");
    }
    if (accepted.finalSha256 !== undefined && (typeof accepted.finalSha256 !== "string" || !HEX64.test(accepted.finalSha256))) {
      return no("chap_nhan_hong", "finalSha256 trong bản ghi chủ kênh Duyệt phải là 64 ký tự hex");
    }
    const same = accepted.sha256 === rv.sha256 && JSON.stringify(acceptedFlags) === JSON.stringify(reviewFlags);
    if (!same) return no("chap_nhan_khong_khop", "Bản ghi chủ kênh Duyệt không khớp sha256 bản nháp hoặc danh sách cờ trong review.json", { reviewSha256: rv.sha256, reviewFlags });
  }

  const fin = rv.final;
  if (!fin || typeof fin !== "object") return no("thieu_final", "review.json chưa có kết quả kiểm bản cuối (final)");
  if (fin.pass !== true) return no("final_khong_dat", "Bản cuối chưa đạt kiểm (final.pass khác true)");
  if (fin.technical && fin.technical.ok === false) return no("final_khong_dat", "Bản cuối: kiểm kỹ thuật không đạt (final.technical.ok = false)");
  if (fin.mode !== "nhanh" && fin.mode !== "day_du") return no("review_hong", `final.mode phải là "nhanh" hoặc "day_du" (nhận ${JSON.stringify(fin.mode)})`);
  if (fin.flags !== undefined) {
    if (flagList(fin.flags) === null) return no("review_hong", "final.flags có cờ không phải số nguyên 1–9");
    const moi = newFinalFlags({ draftFlags: rv.flags ?? [], finalFlags: fin.flags, mode: fin.mode });
    if (moi.length) return no("final_co_moi", `Bản cuối có cờ không có ở bản nháp (${JSON.stringify(moi)}; kiểm đầy đủ: cùng số mà khác chỗ là cờ mới): final.pass phải là false, cần chủ kênh xét lại`, { moi });
  }
  if (typeof fin.file !== "string" || !fin.file || resolve(projectDir, fin.file) !== resolve(file)) return no("final_sai_file", `final.file (${fin.file}) không phải file này (${resolve(file)})`);
  const sha = sha256File(file);
  if (accepted && typeof accepted === "object" && accepted.finalSha256 !== undefined && accepted.finalSha256 !== sha) {
    return no("chap_nhan_khong_khop", "finalSha256 trong bản ghi chủ kênh Duyệt không phải mã băm của file đang đăng", { actual: sha, accepted: accepted.finalSha256 });
  }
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
  if (!Number.isFinite(checkedAt)) return no("review_hong", "review.json không có checkedAt hợp lệ");
  if (checkedAt > Date.now() + FUTURE_SLACK_MS) return no("review_hong", "checkedAt nằm ở tương lai: không thể coi là đã kiểm");
  if (statSync(file).mtimeMs > checkedAt + CLOCK_SLACK_MS) return no("review_cu_hon_file", "File được sửa sau lần kiểm: cần Kiểm duyệt lại");
  return { ok: true, reason: "ok" };
}
