// Cổng Tin Facebook: quyết hôm nay chia sẻ Reel nào lên Tin của Trang.
// Luật nằm ở đây, không nằm trong lời skill, để mọi lần chạy cho cùng một kết quả.
// Asia/Ho_Chi_Minh là UTC+7 cố định, không DST. Chỉ dùng số học UTC nên không phụ thuộc múi giờ máy.
//
// Vì sao có cổng này: Facebook giao nhiệm vụ tuần cho Trang, trong đó có "Tạo 7 tin mới".
// Mỗi ngày kênh có một clip lên Reels, chia sẻ Reel đó lên Tin là vừa đủ 7 tin một tuần,
// lại kéo người xem Tin về chính clip. Chủ kênh chốt cách này 30/11/2026.

import { ngayCong } from "./trend.mjs";

const NGAY = 86400000;

/** Ngưỡng và giới hạn. Đổi số ở đây, không rải ra skill. */
export const SO_TIN_MOI_TUAN = 7; // nhiệm vụ tuần của Facebook
export const TOI_DA_TIN_MOI_NGAY = 2; // đăng dồn hơn mức này thì thành spam Tin
export const CACH_LAI_NGAY = 7; // một Reel đã lên Tin thì bấy nhiêu ngày sau mới được dùng lại
export const THU_BAT_DAU_TUAN = 0; // tuần nhiệm vụ Facebook bắt đầu Chủ nhật (0 = Chủ nhật)

function laNgay(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

function thu(ngay) {
  return new Date(Date.parse(`${ngay}T00:00:00Z`)).getUTCDay();
}

function cachNgay(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / NGAY);
}

/** Tuần nhiệm vụ chứa `hom_nay`: Chủ nhật tới thứ Bảy, như Bảng điều khiển của Facebook hiển thị. */
export function tuanFacebook(hom_nay) {
  if (!laNgay(hom_nay)) throw new Error(`tuanFacebook cần hom_nay dạng YYYY-MM-DD (nhận "${hom_nay}")`);
  const lui = (thu(hom_nay) - THU_BAT_DAU_TUAN + 7) % 7;
  const tu = ngayCong(hom_nay, -lui);
  return { tu, den: ngayCong(tu, 6) };
}

/** Lý do một Reel không được chọn, dịch sẵn ra chữ cho chủ kênh đọc. */
export const LY_DO = {
  thieu_ma: "thiếu mã clip",
  ngay_hong: "ngày đăng không đúng dạng YYYY-MM-DD",
  thieu_link: "chưa có link Reel trên Facebook",
  chua_len_song: "Reel chưa lên sóng nên chưa chia sẻ được",
  vua_len_tin: `Reel này vừa lên Tin trong ${CACH_LAI_NGAY} ngày gần đây`,
  du_ngay: `hôm nay đã đủ ${TOI_DA_TIN_MOI_NGAY} tin`,
  du_tuan: `tuần này đã đủ ${SO_TIN_MOI_TUAN} tin`,
};

/**
 * Số tin cần đăng hôm nay để cuối tuần vừa đủ, không dồn cục.
 * Còn thiếu bao nhiêu, còn mấy ngày: chia đều, nhưng không quá TOI_DA_TIN_MOI_NGAY một ngày.
 */
export function canHomNay({ con_thieu, con_ngay }) {
  if (!(con_thieu > 0) || !(con_ngay > 0)) return 0;
  return Math.min(TOI_DA_TIN_MOI_NGAY, Math.max(1, con_thieu - (con_ngay - 1)));
}

/**
 * Chọn Reel để chia sẻ lên Tin hôm nay.
 *
 * reel:        [{ ma, ngay_dang, link }]  Reel của kênh, ngay_dang là ngày Reel lên sóng Facebook.
 * tin_da_dang: [{ ma, ngay }]             những lần đã chia sẻ lên Tin trước đây.
 *
 * Trả về { hom_nay, tuan, da_co, con_thieu, con_ngay, can, dat, bo } — `dat` là thứ tự phải đăng.
 */
export function chonTin({ hom_nay, reel = [], tin_da_dang = [] }) {
  if (!laNgay(hom_nay)) throw new Error(`chonTin cần hom_nay dạng YYYY-MM-DD (nhận "${hom_nay}")`);
  const tuan = tuanFacebook(hom_nay);

  const tin = (Array.isArray(tin_da_dang) ? tin_da_dang : []).filter((t) => t && laNgay(t.ngay));
  const da_co = tin.filter((t) => t.ngay >= tuan.tu && t.ngay <= tuan.den).length;
  const da_co_hom_nay = tin.filter((t) => t.ngay === hom_nay).length;
  const con_thieu = Math.max(0, SO_TIN_MOI_TUAN - da_co);
  const con_ngay = cachNgay(hom_nay, tuan.den) + 1;
  const can = Math.max(0, canHomNay({ con_thieu, con_ngay }) - da_co_hom_nay);

  // Lần gần nhất mỗi mã lên Tin, để không dùng lại một Reel quá sớm.
  const lan_cuoi = new Map();
  for (const t of tin) {
    const ma = String(t.ma ?? "");
    if (!ma) continue;
    if (!lan_cuoi.has(ma) || lan_cuoi.get(ma) < t.ngay) lan_cuoi.set(ma, t.ngay);
  }

  const dat = [];
  const bo = [];
  const ung_vien = [];

  for (const r of Array.isArray(reel) ? reel : []) {
    const ma = String(r?.ma ?? "");
    if (!ma) { bo.push({ ma: r?.ma ?? "", ly_do: "thieu_ma" }); continue; }
    if (!laNgay(r.ngay_dang)) { bo.push({ ma, ly_do: "ngay_hong" }); continue; }
    if (!r.link) { bo.push({ ma, ly_do: "thieu_link" }); continue; }
    if (r.ngay_dang > hom_nay) { bo.push({ ma, ly_do: "chua_len_song" }); continue; }
    const cuoi = lan_cuoi.get(ma);
    if (cuoi && cachNgay(cuoi, hom_nay) < CACH_LAI_NGAY) { bo.push({ ma, ly_do: "vua_len_tin" }); continue; }
    ung_vien.push({ ma, ngay_dang: r.ngay_dang, link: r.link, lan_cuoi: cuoi ?? "" });
  }

  // Reel lên sóng hôm nay đi trước (Tin dẫn về clip mới), rồi tới Reel lâu chưa lên Tin nhất.
  ung_vien.sort((a, b) => {
    const moi = (x) => (x.ngay_dang === hom_nay ? 0 : 1);
    if (moi(a) !== moi(b)) return moi(a) - moi(b);
    if (a.lan_cuoi !== b.lan_cuoi) return a.lan_cuoi < b.lan_cuoi ? -1 : 1;
    return a.ngay_dang < b.ngay_dang ? -1 : 1;
  });

  for (const uv of ung_vien) {
    if (con_thieu === 0) { bo.push({ ma: uv.ma, ly_do: "du_tuan" }); continue; }
    if (dat.length >= can) { bo.push({ ma: uv.ma, ly_do: "du_ngay" }); continue; }
    dat.push({ ma: uv.ma, link: uv.link, ngay: hom_nay });
  }

  return { hom_nay, tuan, da_co, con_thieu, con_ngay, can, dat, bo };
}
