// Kênh giấu mặt (`giai_doan` = an_danh) có thể có ngày dự kiến lộ mặt: `kenh.json.lo_dien_du_kien` = "YYYY-MM-DD".
// Tới tháng chứa ngày đó, kế hoạch có một clip lộ diện đúng ngày. Cổng chỉ báo; đổi `giai_doan` là việc của chủ kênh.

const laNgay = (s) => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** @param {{giai_doan: string, kenh: object|null, thang: string}} v  thang = "YYYY-MM" đang soạn kế hoạch */
export function xetLoDien({ giai_doan, kenh, thang }) {
  const loi = [];
  if (!["an_danh", "lo_dien"].includes(giai_doan)) loi.push("giai_doan phải là an_danh hoặc lo_dien");
  if (typeof thang !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(thang)) loi.push("thang phải có dạng YYYY-MM");
  const ngay = kenh?.lo_dien_du_kien ?? "";
  if (ngay !== "" && !laNgay(ngay)) loi.push("kenh.json.lo_dien_du_kien phải là ngày có thật dạng YYYY-MM-DD (hoặc để trống)");
  if (loi.length) return { ok: false, loi };

  const khong = { ok: true, can_clip: false, ngay: ngay || null, qua_han: false, nhac: null, hoi: null };
  if (giai_doan === "lo_dien") return khong;
  if (ngay === "") return { ...khong, hoi: "Kênh đang giấu mặt và chưa có ngày dự kiến lộ mặt. Bạn dự kiến lộ mặt khoảng ngày nào? (chưa biết thì để trống, em hỏi lại ở kế hoạch tháng sau)" };
  const thangNgay = ngay.slice(0, 7);
  if (thangNgay < thang) return { ...khong, qua_han: true, hoi: `Ngày dự kiến lộ mặt ${ngay} đã qua mà kênh vẫn giấu mặt. Bạn dời sang ngày nào, hay đã sẵn sàng lộ mặt?` };
  if (thangNgay > thang) return khong;
  return {
    ...khong,
    can_clip: true,
    nhac: `Clip lộ diện ngày ${ngay}: trước ngày này bạn đổi giai_doan sang lo_dien ở tab Cấu hình, và làm lại bước quy định công ty (lộ mặt là lộ danh tính).`,
  };
}
