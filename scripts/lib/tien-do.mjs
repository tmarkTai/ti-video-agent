/**
 * Dòng tiến độ nghề trên hình và bìa (hợp đồng, mục "Tab Tiến độ nghề").
 * Nguồn duy nhất: các dòng tab `Tiến độ nghề` {Ngày, Tháng, Hợp đồng, Hoa hồng, Ghi chú}.
 * Không có dòng nào tới ngày đăng → text null (không tự ghi "0").
 */
const KHOA = { thang: "Tháng", hop_dong: "Hợp đồng", hoa_hong: "Hoa hồng" };
const NGAY = /^\d{4}-\d{2}-\d{2}$/;

/** Điền mẫu; cụm (ngăn bằng " · ") có chỗ trống mà ô rỗng thì bỏ cả cụm. */
export function dienMau(mau, row) {
  return String(mau)
    .split(" · ")
    .map((cum) => {
      let thieu = false;
      const s = cum.replace(/\{(\w+)\}/g, (_, k) => {
        const v = row[KHOA[k] ?? k];
        if (v == null || String(v).trim() === "") { thieu = true; return ""; }
        return String(v).trim();
      });
      return thieu ? null : s;
    })
    .filter((c) => c != null && c.trim() !== "")
    .join(" · ");
}

export function dongTienDo(rows, ngayDang, mau) {
  const canh_bao = [];
  let chon = null;
  let ngayChon = null;
  (rows || []).forEach((r, i) => {
    const d = String(r?.["Ngày"] ?? "").trim();
    if (!NGAY.test(d)) { canh_bao.push(`dòng ${i + 1}: Ngày "${d}" không đúng dạng YYYY-MM-DD, bỏ qua`); return; }
    if (d > ngayDang) return;
    if (!chon || d >= ngayChon) { chon = r; ngayChon = d; }   // cùng ngày: dòng sau thắng
  });
  if (!chon || !mau) return { text: null, row: chon, canh_bao };
  const text = dienMau(mau, chon);
  return { text: text || null, row: chon, canh_bao };
}
