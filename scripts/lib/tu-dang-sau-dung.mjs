// Tự đăng sau khi dựng (khoá `tu_dang_sau_dung` ở tab Cấu hình, chỉ chủ kênh đổi; trống = bật từ 08/12/2026).
// Bật: clip dựng xong là coi như chủ kênh đã Duyệt (kể cả mẫu đầu tiên); đăng xong thì báo.
// Cờ dính quy định cứng (CO_TU_XU_LY) không hỏi chủ kênh mà cũng không tự duyệt: Điều phối giao sửa cho an toàn
// (cắt cảnh, bỏ câu, viết lại chữ, che tiếng theo luật nền tảng) rồi kiểm lại.
// Tắt: hỏi chủ kênh như cũ. Mời bật: khi chủ kênh đã Duyệt ngay SO_CLIP_MOI_HOI clip liền nhau (Sửa/Bỏ thì đếm lại).

/** Cờ được tự duyệt khi khoá bật (chủ kênh chốt 08/12/2026: "dựng xong là duyệt", không che mặt). 3 = mặt chủ kênh;
 * 5 = giọng AI (bật nhãn AI); 6 = kịch bản khác kế hoạch; 7 = chép lời có chỗ nghe không rõ; 8 = Kiểm duyệt không chắc. */
export const CO_TU_DUYET = Object.freeze([3, 5, 6, 7, 8]);
/** Cờ dính quy định cứng (số thu nhập, lời hứa, lời mời; tài liệu nội bộ; thông tin khách, thông tin con; từ vi phạm luật nền tảng):
 * tự xử lý cho an toàn, không hỏi chủ kênh, không bao giờ dùng khối che hình. */
export const CO_TU_XU_LY = Object.freeze([1, 2, 4, 9]);
/** Nguồn ghi vào Nhật ký khi Điều phối ghi anh_quyet Duyệt thay chủ kênh. */
export const NGUON_TU_DUYET = "nguon: tu_dang_sau_dung (anh chốt 08/12/2026: dựng xong là duyệt)";
export const SO_CLIP_MOI_HOI = 10;
const VIEC_MOI = "moi_tu_dang_sau_dung";

const laDuyetClip = (d) => d && d["Việc"] === "anh_quyet" && String(d["Ghi chú"] ?? "").trimStart().startsWith("kiem_duyet");
const laBanCat = (d) => /-fb$/.test(String(d["Mã"] ?? "").trim());

/** Đếm chuỗi Duyệt liền nhau ở cuối danh sách (theo thứ tự dòng Nhật ký). `tu` = chỉ số dòng bắt đầu xét. */
function chuoi(nhatKy, tu = 0) {
  let n = 0;
  for (const d of nhatKy.slice(tu)) {
    if (!laDuyetClip(d)) continue;
    const kq = String(d["Kết quả"] ?? "").trim();
    if (kq === "Duyệt") { if (!laBanCat(d)) n += 1; } else if (kq === "Sửa" || kq === "Bỏ") n = 0;
  }
  return n;
}

export function demDuyetDe(nhatKy) {
  return Array.isArray(nhatKy) ? chuoi(nhatKy) : 0;
}

/**
 * @param {{khoa: string, nhat_ky: object[], co: number[], mau_dau?: boolean}} v
 *   khoa = giá trị `tu_dang_sau_dung` ở tab Cấu hình ("bật", "tắt" hay trống); nhat_ky = mọi dòng tab Nhật ký theo thứ tự;
 *   co = số cờ của review.json của clip đang xét ([] khi chỉ hỏi có nên mời); mau_dau = clip là mẫu đầu tiên của một kiểu.
 */
export function xetTuDang({ khoa, nhat_ky, co, mau_dau = false } = {}) {
  const loi = [];
  const k = String(khoa ?? "").trim();
  if (!["bật", "tắt", ""].includes(k)) loi.push("tu_dang_sau_dung phải là bật hoặc tắt");
  if (!Array.isArray(nhat_ky)) loi.push("nhat_ky phải là mảng các dòng tab Nhật ký");
  if (!Array.isArray(co) || co.some((c) => !Number.isInteger(c) || c < 1 || c > 9)) loi.push("co phải là mảng số cờ 1–9");
  if (loi.length) return { ok: false, loi };

  const bat = k !== "tắt";
  const dem = chuoi(nhat_ky);
  const lanHoi = nhat_ky.map((d) => d && d["Việc"]).lastIndexOf(VIEC_MOI);
  const tuLanHoi = lanHoi < 0 ? dem : Math.min(dem, chuoi(nhat_ky, lanHoi + 1));
  const nen_hoi = !bat && dem >= SO_CLIP_MOI_HOI && tuLanHoi >= SO_CLIP_MOI_HOI;

  let tu_duyet = false, ly_do;
  const tu_xu_ly = bat ? [...new Set(co)].filter((c) => CO_TU_XU_LY.includes(c)).sort((a, b) => a - b) : [];
  const nhan = (ds) => ds.map((c) => `cờ ${c}`).join(", ");
  if (!bat) ly_do = "tu_dang_sau_dung đang tắt: hỏi chủ kênh như thường";
  else if (tu_xu_ly.length) ly_do = `có ${nhan(tu_xu_ly)} (quy định cứng): tự sửa cho an toàn rồi kiểm lại, không hỏi chủ kênh`;
  else if (!co.length && !mau_dau) ly_do = "clip không có cờ: không cần tự duyệt";
  else { tu_duyet = true; ly_do = `${mau_dau ? "mẫu đầu tiên của một kiểu, " : ""}${co.length ? nhan(co) : "không cờ"}: dựng xong là duyệt (tu_dang_sau_dung)`; }

  return {
    ok: true, tu_duyet, tu_xu_ly, ly_do, dem, nen_hoi, viec_moi: VIEC_MOI,
    cau_hoi: nen_hoi ? `${dem} clip liền bạn duyệt ngay, không sửa. Muốn clip dựng xong tự đăng luôn rồi báo lại (chỗ dính quy định cứng thì em tự sửa cho an toàn) thì đổi tu_dang_sau_dung thành bật ở tab Cấu hình. Chưa muốn thì để nguyên; em hỏi lại sau ${SO_CLIP_MOI_HOI} clip nữa.` : null,
  };
}
