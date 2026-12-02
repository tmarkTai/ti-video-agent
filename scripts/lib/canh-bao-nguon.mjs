// Cổng cảnh báo thiếu nguồn: clip đã duyệt nào đăng trong ≤ 3 ngày (hoặc đã quá ngày) mà chưa có nguồn dựng.
// Luật nằm ở đây, không nằm trong lời skill, để mọi lần chạy cho cùng một kết quả.
// Asia/Ho_Chi_Minh là UTC+7 cố định, không DST. Chỉ dùng số học UTC nên không phụ thuộc múi giờ máy.
//
// Vì sao có cổng này: chủ kênh muốn "luôn được nhắc clip nào sắp tới cần source quay — còn 3 ngày nữa
// mà chưa có source dựng thì cần làm gấp". Điều phối gửi kết quả ở lượt 08:00, mỗi sáng tới khi đủ nguồn
// hoặc chủ kênh chọn Bỏ/Dùng luôn ở tab Nguyên liệu.
//
// Đầu vào (Điều phối chép từ Sheet, giữ nguyên tên cột):
//   hom_nay      "YYYY-MM-DD" giờ Việt Nam.
//   ke_hoach     [{"Mã","Ngày đăng","Giờ","Tiêu đề vàng","Cảnh cần quay","Duyệt"}] mọi dòng `Kế hoạch tháng`, mọi tháng
//                (cần đủ để đánh số "Clip N" theo thứ tự lên sóng, như scripts/so-clip.mjs).
//   tien_do      [{"Mã","Trạng thái","Trạng thái trước"}] các dòng `Tiến độ`.
//   clip_tho     ["<mã>", ...] mã đã có clip thô gán (có trong `canh.json.assigned` của một thư mục `_inbox`). Tuỳ chọn.
//   nguyen_lieu  [{"Mã","STT","Loại","Cần gì","Trạng thái","Anh quyết","Đóng"}] các dòng tab `Nguyên liệu`.
//                `Đóng` = true khi dòng đã đóng bằng `Nhật ký` (`<mã>#<STT> bỏ, kế hoạch đã sửa` hay
//                `<mã>#<STT> không thu lại: cat`); không có thì cổng xét theo `Trạng thái` (`Đã có`, `Dùng luôn` = đóng).
//
// Ra: { hom_nay, den_ngay, canh_bao:[{ma, so_clip, tieu_de, ngay_dang, con_ngay, qua_han, can:[...], dong}], tin, bo_qua }
// `dong` là câu gửi chủ kênh, không mã file, không mã clip. `tin` = TIEU_DE_KHOI + các `dong`, rỗng khi không có gì.

import { ngayCong } from "./trend.mjs";
import { STATUSES } from "./state.mjs";
import { clipNumbersDetailed } from "./schedule.mjs";

const NGAY = 86400000;
const VN_OFFSET_MS = 7 * 3600000;

/** Ngưỡng: đăng trong bấy nhiêu ngày nữa mà chưa có nguồn thì cảnh báo. Đổi số ở đây, không rải ra skill. */
export const SO_NGAY_CANH_BAO = 3;
export const TIEU_DE_KHOI = `[WARNING] Còn ≤${SO_NGAY_CANH_BAO} ngày mà chưa có nguồn dựng — cần làm gấp:`;

const THU = ["Chủ nhật", "thứ Hai", "thứ Ba", "thứ Tư", "thứ Năm", "thứ Sáu", "thứ Bảy"];
const LOAI_NGUON = new Set(["Quay", "Thu âm"]);
const ANH_DA_QUYET = new Set(["Bỏ", "Dùng luôn"]);
const TRANG_THAI_DONG = new Set(["Đã có", "Dùng luôn"]);
const I_DA_DUYET = STATUSES.indexOf("Đã duyệt");
const I_CO_CLIP_THO = STATUSES.indexOf("Có clip thô");

function laNgay(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

function cachNgay(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / NGAY);
}

/** Hôm nay theo giờ Việt Nam từ một mốc thời gian (mặc định đồng hồ máy). */
export function homNayVN(now = Date.now()) {
  return new Date(now + VN_OFFSET_MS).toISOString().slice(0, 10);
}

const o = (r, k) => String(r?.[k] ?? "").trim();

/** Bỏ mã clip, mã dòng, tên file khỏi một câu; gọn khoảng trắng. */
export function lamSach(s) {
  return String(s ?? "")
    .replace(/\S+\.(mp4|mov|m4v|m4a|wav|mp3|aac|json|txt|jpe?g|png|heic)\b/gi, " ")
    .replace(/\bIMG_\S+/g, " ")
    .replace(/\b\d{4}-[0-9A-Za-z]{1,4}(#\d+)?\b(?!-)/g, " ")
    .replace(/#\d+/g, " ")
    .replace(/\s+([,.;:)])/g, "$1")
    .replace(/\(\s*\)/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s·:;,-]+|[\s·:;,-]+$/g, "")
    .trim();
}

/** "Cần gì" của một dòng nguyên liệu thành vế dễ hiểu: "quay …" / "thu âm …". */
function vecCan(loai, canGi) {
  let s = String(canGi ?? "").trim();
  // Dòng do Điều phối mở có dạng "CLIP <mã> · THU ÂM LẠI · <tên clip>: <nội dung>".
  const m = s.match(/^CLIP\s+\S+\s*·\s*([^·]+?)\s*·\s*(.*)$/i);
  let nhan = "";
  if (m) {
    nhan = m[1].trim().toLowerCase();
    s = m[2];
    const hai = s.indexOf(":");
    if (hai !== -1 && s.slice(hai + 1).trim()) s = s.slice(hai + 1);
  }
  s = lamSach(s) || lamSach(nhan);
  if (!s) s = loai === "Thu âm" ? "lời theo kịch bản" : "cảnh theo kế hoạch";
  if (loai === "Thu âm") return /^thu\b/i.test(s) ? s : `thu âm ${s}`;
  return /^quay\b/i.test(s) ? s : `quay ${s}`;
}

function vecKeHoach(canhCanQuay) {
  const s = lamSach(canhCanQuay);
  if (!s) return "quay/thu nguồn cho clip (chưa có clip thô nào)";
  return /^(quay|thu)\b/i.test(s) ? s : `quay/thu: ${s}`;
}

function ngayDep(ngay) {
  const d = new Date(Date.parse(`${ngay}T00:00:00Z`));
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function veDang(ngay, con_ngay) {
  const thu = THU[new Date(Date.parse(`${ngay}T00:00:00Z`)).getUTCDay()];
  if (con_ngay === 0) return `đăng hôm nay, ${ngayDep(ngay)}`;
  if (con_ngay < 0) return `đăng ${thu}, ${ngayDep(ngay)} (trễ ${-con_ngay} ngày)`;
  return `đăng ${thu}, ${ngayDep(ngay)} (còn ${con_ngay} ngày)`;
}

/** Trạng thái để xét: dòng `Chờ anh`/`Lỗi` xét theo `Trạng thái trước`. */
function trangThaiXet(td) {
  if (!td) return "";
  const t = o(td, "Trạng thái");
  return t === "Chờ anh" || t === "Lỗi" ? o(td, "Trạng thái trước") : t;
}

export function canhBaoNguon({ hom_nay, ke_hoach = [], tien_do = [], clip_tho = [], nguyen_lieu = [] } = {}) {
  if (!laNgay(hom_nay)) throw new Error(`canhBaoNguon cần hom_nay dạng YYYY-MM-DD (nhận "${hom_nay}")`);
  const den_ngay = ngayCong(hom_nay, SO_NGAY_CANH_BAO);

  const kh = Array.isArray(ke_hoach) ? ke_hoach : [];
  const { so, bo_qua: bq } = clipNumbersDetailed(kh);
  const bo_qua = bq.map((b) => ({ ma: b.code, ly_do: b.ly_do }));

  const tdTheoMa = new Map();
  for (const r of Array.isArray(tien_do) ? tien_do : []) {
    const ma = o(r, "Mã");
    if (ma && !tdTheoMa.has(ma)) tdTheoMa.set(ma, r);
  }
  const coClipTho = new Set((Array.isArray(clip_tho) ? clip_tho : []).map((x) => String(x).trim()));
  const nlTheoMa = new Map();
  for (const r of Array.isArray(nguyen_lieu) ? nguyen_lieu : []) {
    const ma = o(r, "Mã");
    if (!ma) continue;
    if (!nlTheoMa.has(ma)) nlTheoMa.set(ma, []);
    nlTheoMa.get(ma).push(r);
  }

  const canh_bao = [];
  const da_xet = new Set();
  for (const r of kh) {
    const ma = o(r, "Mã");
    if (!ma || da_xet.has(ma) || !so[ma]) continue; // dòng Bỏ, ngày hỏng, mã trùng: so-clip đã loại
    da_xet.add(ma);
    const ngay_dang = o(r, "Ngày đăng");
    const con_ngay = cachNgay(hom_nay, ngay_dang);
    if (con_ngay > SO_NGAY_CANH_BAO) continue;

    // Đã duyệt: ô Duyệt = Duyệt, hoặc Tiến độ đã từ `Đã duyệt` trở đi (clip trend không cần ô Duyệt).
    const td = tdTheoMa.get(ma);
    const tt = trangThaiXet(td);
    if (o(td, "Trạng thái") === "Đã đăng" || tt === "Đã đăng") continue;
    const iTt = STATUSES.indexOf(tt);
    const daDuyet = o(r, "Duyệt") === "Duyệt" || iTt >= I_DA_DUYET;
    if (!daDuyet) continue;

    const coNguon = coClipTho.has(ma) || iTt >= I_CO_CLIP_THO;
    const mo = (nlTheoMa.get(ma) ?? []).filter(
      (n) => LOAI_NGUON.has(o(n, "Loại")) && n["Đóng"] !== true && !TRANG_THAI_DONG.has(o(n, "Trạng thái")),
    );
    const chuaQuyet = mo.filter((n) => !ANH_DA_QUYET.has(o(n, "Anh quyết")));
    // Mọi dòng mở đã được anh chọn Bỏ hoặc Dùng luôn: việc đã ở phía Biên kịch/Điều phối, không nhắc anh.
    if (mo.length > 0 && chuaQuyet.length === 0) continue;
    if (coNguon && chuaQuyet.length === 0) continue;

    const can = chuaQuyet.length
      ? [...chuaQuyet]
          .sort((a, b) => Number(o(a, "STT")) - Number(o(b, "STT")))
          .map((n) => vecCan(o(n, "Loại"), o(n, "Cần gì")))
      : [vecKeHoach(o(r, "Cảnh cần quay"))];
    const tieu_de = lamSach(o(r, "Tiêu đề vàng")) || "(chưa có tiêu đề)";
    const qua_han = con_ngay < 0;
    const dong = `${qua_han ? "QUÁ HẠN · " : ""}Clip ${so[ma]} · ${tieu_de} · ${veDang(ngay_dang, con_ngay)} · cần ${can.join("; ")}`;
    canh_bao.push({ ma, so_clip: so[ma], tieu_de, ngay_dang, gio: o(r, "Giờ") || "00:00", con_ngay, qua_han, can, dong });
  }

  canh_bao.sort((a, b) => {
    if (a.ngay_dang !== b.ngay_dang) return a.ngay_dang < b.ngay_dang ? -1 : 1;
    if (a.gio !== b.gio) return a.gio.padStart(5, "0") < b.gio.padStart(5, "0") ? -1 : 1;
    return a.so_clip - b.so_clip;
  });
  for (const c of canh_bao) delete c.gio;

  const tin = canh_bao.length ? [TIEU_DE_KHOI, ...canh_bao.map((c) => c.dong)].join("\n") : "";
  return { hom_nay, den_ngay, canh_bao, tin, bo_qua };
}
