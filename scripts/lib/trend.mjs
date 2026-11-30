// Cổng trend: quyết một ứng viên trend có được đặt thành clip lẻ hay không.
// Luật nằm ở đây, không nằm trong lời skill, để mọi lần quét cho cùng một kết quả.
// Asia/Ho_Chi_Minh là UTC+7 cố định, không DST. Chỉ dùng số học UTC nên không phụ thuộc múi giờ máy.

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const NGAY = 86400000;

/** Ngưỡng và giới hạn. Đổi số ở đây, không rải ra skill. */
export const NGUONG_DIEM = 7; // "chỉ khi trend thật mạnh" (chủ kênh chốt 30/11/2026)
export const TOI_DA_MOI_LAN = 2; // mỗi lần quét đặt nhiều nhất bấy nhiêu clip
export const TOI_DA_30_NGAY = 4; // 30 ngày gần nhất đặt nhiều nhất bấy nhiêu clip trend
export const TOI_DA_7_NGAY = 2; // mỗi 7 ngày liên tiếp nhiều nhất bấy nhiêu clip lẻ
export const CHO_QUAY_NGAY = 2; // ngày đăng sớm nhất = hôm nay + bấy nhiêu (chủ kênh còn kịp quay)
export const HAN_NHIET_NGAY = 7; // không còn chỗ trong bấy nhiêu ngày thì trend nguội, bỏ

export function ngayCong(ngay, n) {
  return ymd(new Date(Date.parse(`${ngay}T00:00:00Z`) + n * NGAY));
}

function laNgay(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

/** Bỏ dấu, bỏ ký tự không phải chữ/số, về chữ thường: "#Đổi Nghề" và "doi-nghe" thành cùng một khoá. */
export function chuanHoa(s) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, (c) => (c === "đ" ? "d" : "D"))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function nguyen(v, min, max) {
  const n = Number(v);
  if (!Number.isInteger(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/** Điểm nóng (0–3) chỉ từ bằng chứng đếm được, không từ cảm nhận. */
export function diemNong(bang_chung) {
  const clip = Number(bang_chung?.clip_7_ngay);
  const xem = Number(bang_chung?.xem_trung_binh);
  if (!Number.isFinite(clip) || !Number.isFinite(xem) || clip < 0 || xem < 0) return 0;
  if (clip >= 10 && xem >= 150000) return 3;
  if (clip >= 5 && xem >= 50000) return 2;
  if (clip >= 3 && xem >= 20000) return 1;
  return 0;
}

/**
 * Điểm một ứng viên. `ngach` 0–3 và `lam_duoc` 0–2 do vai quét tự cho (kèm lý do),
 * `khop_so_lieu` = clip cùng kiểu của kênh mình từng giữ chân tốt.
 */
export function diemTrend(uv) {
  const nong = diemNong(uv?.bang_chung);
  const ngach = nguyen(uv?.ngach, 0, 3);
  const lam_duoc = nguyen(uv?.lam_duoc, 0, 2);
  const khop = uv?.khop_so_lieu === true ? 1 : 0;
  return { diem: nong + ngach + lam_duoc + khop, nong, ngach, lam_duoc, khop };
}

function viPham(uv, d) {
  if (Array.isArray(uv?.rui_ro) && uv.rui_ro.length > 0) return "rui_ro";
  if (d.nong < 2) return "chua_nong";
  if (d.ngach < 2) return "lech_ngach";
  if (d.lam_duoc < 2) return "kho_quay";
  if (d.diem < NGUONG_DIEM) return "diem_thap";
  return null;
}

/**
 * Thêm `ngay` vào `daCo` có làm một cửa sổ 7 ngày nào vượt TOI_DA_7_NGAY không.
 * Xét đủ bảy cửa sổ chứa `ngay` (bắt đầu từ ngay−6 tới ngay).
 */
function quaDayTrongTuan(ngay, daCo) {
  for (let lui = 0; lui < 7; lui++) {
    const dau = Date.parse(`${ngayCong(ngay, -lui)}T00:00:00Z`);
    let n = 1; // chính ngày đang xét
    for (const x of daCo) {
      const t = Date.parse(`${x}T00:00:00Z`);
      if (t >= dau && t < dau + 7 * NGAY) n++;
    }
    if (n > TOI_DA_7_NGAY) return true;
  }
  return false;
}

/** Ngày đăng gần nhất còn nhận được một clip lẻ, hay null khi hết chỗ trong HAN_NHIET_NGAY ngày. */
export function ngayDangTrend({ hom_nay, post_days, holidays, da_co_clip_le }) {
  const days = Array.isArray(post_days) && post_days.length ? post_days : [1, 2, 3, 4, 5];
  const nghi = new Set(Array.isArray(holidays) ? holidays : []);
  const daCo = (Array.isArray(da_co_clip_le) ? da_co_clip_le : []).filter(laNgay);
  for (let i = CHO_QUAY_NGAY; i <= HAN_NHIET_NGAY; i++) {
    const ngay = ngayCong(hom_nay, i);
    const thu = new Date(Date.parse(`${ngay}T00:00:00Z`)).getUTCDay();
    if (!days.includes(thu) || nghi.has(ngay) || daCo.includes(ngay)) continue;
    if (quaDayTrongTuan(ngay, daCo)) continue;
    return ngay;
  }
  return null;
}

/**
 * Cổng chính. Trả {dat, bo}: `dat` là các trend được đặt thành clip lẻ (có `ngay_dang`, `han_quay`),
 * `bo` là các trend bị loại kèm `ly_do`. Không bao giờ ném vì một ứng viên xấu: ứng viên xấu bị loại.
 */
export function chonTrend(input) {
  if (!laNgay(input?.hom_nay)) throw new Error(`hom_nay phải là YYYY-MM-DD (nhận "${input?.hom_nay}")`);
  const hom_nay = input.hom_nay;
  const daQuet = Array.isArray(input.da_quet) ? input.da_quet : [];
  const gan = daQuet.filter((r) => laNgay(r?.ngay) && Date.parse(`${r.ngay}T00:00:00Z`) > Date.parse(`${hom_nay}T00:00:00Z`) - 30 * NGAY);
  const daDung = new Set();
  for (const r of gan) {
    daDung.add(chuanHoa(r?.hashtag));
    daDung.add(chuanHoa(r?.chu_de));
  }
  daDung.delete("");
  const daDat = gan.filter((r) => String(r?.quyet ?? "").trim() === "Đặt clip").length;
  const conLai = Math.max(0, Math.min(TOI_DA_MOI_LAN, TOI_DA_30_NGAY - daDat));

  const dat = [];
  const bo = [];
  const xet = [];
  const trongLuot = new Set();
  for (const uv of Array.isArray(input.ung_vien) ? input.ung_vien : []) {
    const d = diemTrend(uv);
    const khoaH = chuanHoa(uv?.hashtag);
    const khoaC = chuanHoa(uv?.chu_de);
    const ten = uv?.hashtag || uv?.chu_de || "(không tên)";
    if (!khoaH && !khoaC) { bo.push({ ...uv, diem: d.diem, ly_do: "thieu_ten" }); continue; }
    if ((khoaH && daDung.has(khoaH)) || (khoaC && daDung.has(khoaC))) { bo.push({ ...uv, diem: d.diem, ly_do: "trung_30_ngay" }); continue; }
    const loi = viPham(uv, d);
    if (loi) { bo.push({ ...uv, diem: d.diem, ly_do: loi }); continue; }
    xet.push({ uv, d, ten, khoaH, khoaC });
  }
  // Sắp theo điểm TRƯỚC khi lọc trùng trong lượt, để hai trend cùng chủ đề thì ứng viên mạnh hơn thắng.
  xet.sort((a, b) => b.d.diem - a.d.diem || (a.ten < b.ten ? -1 : a.ten > b.ten ? 1 : 0));
  const conXet = [];
  for (const x of xet) {
    if ((x.khoaH && trongLuot.has(x.khoaH)) || (x.khoaC && trongLuot.has(x.khoaC))) {
      bo.push({ ...x.uv, diem: x.d.diem, ly_do: "trung_trong_luot" });
      continue;
    }
    if (x.khoaH) trongLuot.add(x.khoaH);
    if (x.khoaC) trongLuot.add(x.khoaC);
    conXet.push(x);
  }

  const ngayDat = [...(Array.isArray(input.ngay_da_co_clip_le) ? input.ngay_da_co_clip_le : [])].filter(laNgay);
  for (const x of conXet) {
    if (dat.length >= conLai) { bo.push({ ...x.uv, diem: x.d.diem, ly_do: daDat >= TOI_DA_30_NGAY ? "qua_nhieu_30_ngay" : "du_so_moi_lan" }); continue; }
    const ngay_dang = ngayDangTrend({ hom_nay, post_days: input.post_days, holidays: input.holidays, da_co_clip_le: ngayDat });
    if (!ngay_dang) { bo.push({ ...x.uv, diem: x.d.diem, ly_do: "het_nhiet" }); continue; }
    ngayDat.push(ngay_dang);
    dat.push({ ...x.uv, diem: x.d.diem, chi_tiet: x.d, ngay_dang, han_quay: ngayCong(ngay_dang, -1) });
  }
  return { hom_nay, da_dat_30_ngay: daDat, con_lai: conLai, dat, bo };
}

export const LY_DO = {
  thieu_ten: "ứng viên không có hashtag lẫn chủ đề",
  trung_30_ngay: "đã quét hoặc đã đặt trend này trong 30 ngày qua",
  trung_trong_luot: "trùng một ứng viên khác trong cùng lần quét",
  rui_ro: "có rủi ro (quy định công ty, nhạc bản quyền, nội dung nhạy cảm)",
  chua_nong: "bằng chứng chưa đủ nóng",
  lech_ngach: "lệch ngách của kênh",
  kho_quay: "không quay được bằng điện thoại trong vài phút",
  diem_thap: `tổng điểm dưới ${NGUONG_DIEM}`,
  du_so_moi_lan: `đã đủ ${TOI_DA_MOI_LAN} clip trend trong lần quét này`,
  qua_nhieu_30_ngay: `đã đủ ${TOI_DA_30_NGAY} clip trend trong 30 ngày`,
  het_nhiet: `không còn ngày đăng trống trong ${HAN_NHIET_NGAY} ngày tới, trend sẽ nguội`,
};
