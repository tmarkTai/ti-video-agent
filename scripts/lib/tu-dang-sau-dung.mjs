// Tự đăng sau khi dựng (khoá `tu_dang_sau_dung` ở tab Cấu hình, mặc định tắt, chỉ chủ kênh đổi).
// Bật: clip chỉ có cờ nhẹ (CO_TU_DUYET) không dừng hỏi chủ kênh ở bước duyệt clip; đăng xong thì báo.
// Cờ 1, 2, 3, 4, 5, cờ 9 và mẫu đầu tiên của một kiểu vẫn luôn dừng hỏi.
// Mời bật: khi chủ kênh đã Duyệt ngay SO_CLIP_MOI_HOI clip liền nhau ở bước duyệt clip (Sửa/Bỏ thì đếm lại).

/** Cờ được tự duyệt khi khoá bật (chủ kênh chốt 07/12/2026). 6 = kịch bản khác kế hoạch (clip quay tự do, clip phát sinh);
 * 7 = chép lời có chỗ nghe không rõ; 8 = Kiểm duyệt không chắc, hoặc hình cho biết nhà, nơi làm. Đổi danh sách thì sửa ở đây. */
export const CO_TU_DUYET = Object.freeze([6, 7, 8]);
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

  const bat = k === "bật";
  const dem = chuoi(nhat_ky);
  const lanHoi = nhat_ky.map((d) => d && d["Việc"]).lastIndexOf(VIEC_MOI);
  const tuLanHoi = lanHoi < 0 ? dem : Math.min(dem, chuoi(nhat_ky, lanHoi + 1));
  const nen_hoi = !bat && dem >= SO_CLIP_MOI_HOI && tuLanHoi >= SO_CLIP_MOI_HOI;

  let tu_duyet = false, ly_do;
  const nang = co.filter((c) => !CO_TU_DUYET.includes(c));
  if (!bat) ly_do = "tu_dang_sau_dung đang tắt: hỏi chủ kênh như thường";
  else if (!co.length) ly_do = "clip không có cờ: không cần tự duyệt";
  else if (mau_dau) ly_do = "mẫu đầu tiên của một kiểu: luôn hỏi chủ kênh";
  else if (nang.length) ly_do = `có ${nang.map((c) => `cờ ${c}`).join(", ")}: luôn hỏi chủ kênh`;
  else { tu_duyet = true; ly_do = `chỉ có ${co.map((c) => `cờ ${c}`).join(", ")}: tự duyệt theo tu_dang_sau_dung`; }

  return {
    ok: true, tu_duyet, ly_do, dem, nen_hoi, viec_moi: VIEC_MOI,
    cau_hoi: nen_hoi ? `${dem} clip liền bạn duyệt ngay, không sửa. Muốn clip dựng xong tự đăng luôn rồi báo lại (clip lộ tên công ty, lộ mặt, biển số, từ nhạy cảm và mẫu mới vẫn hỏi bạn) thì đổi tu_dang_sau_dung thành bật ở tab Cấu hình. Chưa muốn thì để nguyên; em hỏi lại sau ${SO_CLIP_MOI_HOI} clip nữa.` : null,
  };
}
