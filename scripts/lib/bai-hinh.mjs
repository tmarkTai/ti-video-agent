// Cổng bài hình: quyết mỗi tuần đăng bài hình nào, ngày nào, bài nào gộp thành chuỗi ảnh.
// Luật nằm ở đây, không nằm trong lời skill, để mọi tuần cho cùng một kết quả.
// Asia/Ho_Chi_Minh là UTC+7 cố định, không DST. Chỉ dùng số học UTC nên không phụ thuộc múi giờ máy.
import { chuanHoa, ngayCong } from "./trend.mjs";

const NGAY = 86400000;

/** Ngưỡng và giới hạn. Đổi số ở đây, không rải ra skill. */
export const SO_BAI_MOI_TUAN = 7; // chủ kênh chốt 30/11/2026: mỗi ngày một bài hình
export const TOI_THIEU_CHUOI = 3; // chuỗi ảnh TikTok cần ít nhất bấy nhiêu bài liên quan
export const TOI_DA_CHUOI_TUAN = 3; // mỗi tuần nhiều nhất bấy nhiêu chuỗi TikTok
export const CACH_CHUOI_NGAY = 2; // hai chuỗi TikTok cách nhau ít nhất bấy nhiêu ngày
export const NGAY_SANG_GIAI_DOAN_2 = 30; // từ Ngày này của kênh mới được thêm chủ đề riêng
export const DAI_TOI_DA_CAU = 120; // câu trên hình dài hơn bấy nhiêu ký tự thì không đọc nổi
export const GIO_MAC_DINH = "08:00"; // bài hình đăng sáng, không chen giờ clip

/** Trạng thái một bài hình. Riêng với clip: bài hình không qua dựng phim. */
export const TRANG_THAI = ["Ý tưởng", "Chờ duyệt", "Đã duyệt", "Đang làm hình", "Chờ anh", "Sẵn sàng", "Đã hẹn Facebook", "Đã hẹn TikTok", "Đã đăng", "Lỗi"];

const CHO = "Chờ anh";
const LOI = "Lỗi";

/**
 * Bảng cạnh. "Chờ anh" và "Lỗi" tra theo `prev` (trạng thái ngay trước khi vào hai trạng thái đó).
 * Không đường nào từ trước "Đang làm hình" tới được bước đăng: hình chưa làm thì không đăng được.
 */
export const CANH = {
  "Ý tưởng": ["Chờ duyệt", LOI],
  "Chờ duyệt": ["Đã duyệt", "Ý tưởng", CHO, LOI],
  "Đã duyệt": ["Đang làm hình", CHO, LOI],
  "Đang làm hình": ["Sẵn sàng", CHO, LOI],
  "Sẵn sàng": ["Đã hẹn Facebook", CHO, LOI],
  "Đã hẹn Facebook": ["Đã hẹn TikTok", "Đã đăng", CHO, LOI],
  "Đã hẹn TikTok": ["Đã đăng", CHO, LOI],
  "Đã đăng": [LOI],
  [CHO]: {
    "Chờ duyệt": ["Chờ duyệt", "Đã duyệt", "Ý tưởng", LOI],
    "Đã duyệt": ["Đã duyệt", "Ý tưởng", LOI],
    "Đang làm hình": ["Đang làm hình", "Ý tưởng", "Sẵn sàng", LOI],
    "Sẵn sàng": ["Sẵn sàng", "Đã hẹn Facebook", LOI],
    "Đã hẹn Facebook": ["Đã hẹn Facebook", "Đã hẹn TikTok", "Đã đăng", LOI],
    "Đã hẹn TikTok": ["Đã hẹn TikTok", "Đã đăng", LOI],
  },
  [LOI]: Object.fromEntries(TRANG_THAI.filter((x) => x !== CHO && x !== LOI).map((p) => [p, [p]])),
};

function dich(from, prev) {
  const t = CANH[from];
  if (!t) return [];
  if (Array.isArray(t)) return t;
  return typeof prev === "string" && Object.hasOwn(t, prev) ? t[prev] : [];
}

/** prev bắt buộc khi `from` là "Chờ anh" hay "Lỗi". */
export function chuyenDuoc(from, to, prev) {
  if (!TRANG_THAI.includes(from) || !TRANG_THAI.includes(to)) return false;
  return dich(from, prev).includes(to);
}

function laNgay(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

function thu(ngay) {
  return new Date(Date.parse(`${ngay}T00:00:00Z`)).getUTCDay();
}

/**
 * Giai đoạn nội dung (chủ kênh chốt 30/11/2026):
 *   1 = chỉ trích quote từ clip đã có · 2 = thêm chủ đề riêng (kiến thức, đời sống, trend)
 *   3 = thêm bài từ bình luận người xem, CHỈ khi chủ kênh bật `giai_doan_3`.
 */
export function giaiDoan({ ngay, ngay_0, giai_doan_3 }) {
  if (!laNgay(ngay) || !laNgay(ngay_0)) throw new Error(`giaiDoan cần ngay và ngay_0 dạng YYYY-MM-DD (nhận "${ngay}", "${ngay_0}")`);
  const thu_ngay = Math.floor((Date.parse(`${ngay}T00:00:00Z`) - Date.parse(`${ngay_0}T00:00:00Z`)) / NGAY);
  if (giai_doan_3 === true) return 3;
  return thu_ngay >= NGAY_SANG_GIAI_DOAN_2 ? 2 : 1;
}

export const NGUON = {
  1: ["quote_clip"],
  2: ["quote_clip", "kien_thuc", "doi_song", "trend"],
  3: ["quote_clip", "kien_thuc", "doi_song", "trend", "binh_luan"],
};

export function nguonChoPhep(gd) {
  return NGUON[gd] ?? NGUON[1];
}

/** Bảy chỗ của tuần sau (thứ Hai tới Chủ nhật), bỏ ngày nghỉ. */
export function chiTuanSau({ hom_nay, gio, ngay_nghi }) {
  if (!laNgay(hom_nay)) throw new Error(`hom_nay phải là YYYY-MM-DD (nhận "${hom_nay}")`);
  const g = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(gio ?? "")) ? gio : GIO_MAC_DINH;
  const nghi = new Set(Array.isArray(ngay_nghi) ? ngay_nghi.filter(laNgay) : []);
  const t = thu(hom_nay);
  const toiThuHai = t === 1 ? 7 : (8 - t) % 7 || 7;
  const tu = ngayCong(hom_nay, toiThuHai);
  const cho = [];
  for (let i = 0; i < SO_BAI_MOI_TUAN; i++) {
    const ngay = ngayCong(tu, i);
    if (nghi.has(ngay)) continue;
    cho.push({ ngay, dang_luc: `${ngay}T${g}:00+07:00` });
  }
  return { tu, den: ngayCong(tu, SO_BAI_MOI_TUAN - 1), cho };
}

/** Lý do một bài không dùng được. Trả null khi bài sạch. */
export function viPhamBai(bai, gd) {
  if (Array.isArray(bai?.rui_ro) && bai.rui_ro.length > 0) return "rui_ro";
  const cau = String(bai?.cau ?? "").trim();
  if (!cau) return "thieu_cau";
  if (cau.length > DAI_TOI_DA_CAU) return "cau_qua_dai";
  const nguon = String(bai?.nguon ?? "").trim();
  if (!nguon) return "thieu_nguon";
  if (!nguonChoPhep(gd).includes(nguon)) return "lech_giai_doan";
  if (nguon === "quote_clip" && !String(bai?.ma_clip ?? "").trim()) return "thieu_ma_clip";
  if (nguon === "binh_luan" && !String(bai?.binh_luan ?? "").trim()) return "thieu_binh_luan";
  return null;
}

/**
 * Gộp các bài đã đặt thành chuỗi ảnh TikTok. Chỉ gộp bài cùng `chuoi`, đủ TOI_THIEU_CHUOI bài.
 * Chuỗi đăng vào ngày bài cuối của nó (lúc đó mọi hình đã làm xong).
 * Trả {chuoi: [{ten, ngay, bai:[...]}], bo: [{ten, ly_do}]}.
 */
export function gopChuoi(dat) {
  const nhom = new Map();
  for (const b of Array.isArray(dat) ? dat : []) {
    const khoa = chuanHoa(b?.chuoi);
    if (!khoa) continue;
    if (!nhom.has(khoa)) nhom.set(khoa, { ten: String(b.chuoi).trim(), bai: [] });
    nhom.get(khoa).bai.push(b);
  }
  const xet = [];
  const bo = [];
  for (const n of nhom.values()) {
    if (n.bai.length < TOI_THIEU_CHUOI) { bo.push({ ten: n.ten, ly_do: "chuoi_qua_it" }); continue; }
    const bai = [...n.bai].sort((a, b) => (a.ngay < b.ngay ? -1 : a.ngay > b.ngay ? 1 : 0));
    xet.push({ ten: n.ten, ngay: bai[bai.length - 1].ngay, bai });
  }
  xet.sort((a, b) => (a.ngay < b.ngay ? -1 : a.ngay > b.ngay ? 1 : a.ten < b.ten ? -1 : 1));
  const chuoi = [];
  for (const c of xet) {
    if (chuoi.length >= TOI_DA_CHUOI_TUAN) { bo.push({ ten: c.ten, ly_do: "du_chuoi_tuan" }); continue; }
    const truoc = chuoi[chuoi.length - 1];
    if (truoc && (Date.parse(`${c.ngay}T00:00:00Z`) - Date.parse(`${truoc.ngay}T00:00:00Z`)) / NGAY < CACH_CHUOI_NGAY) {
      bo.push({ ten: c.ten, ly_do: "chuoi_qua_gan" });
      continue;
    }
    chuoi.push(c);
  }
  return { chuoi, bo };
}

/**
 * Tuần này còn bài chưa xong thì chưa hỏi kích hoạt tuần sau.
 * Trả {duoc, ly_do, con_lai}: `con_lai` là các bài còn kẹt.
 */
export function kichHoatDuoc(bai_tuan_nay) {
  const xong = new Set(["Đã đăng", "Đã hẹn TikTok", "Đã hẹn Facebook", "Sẵn sàng"]);
  const con_lai = (Array.isArray(bai_tuan_nay) ? bai_tuan_nay : [])
    .filter((b) => !xong.has(String(b?.trang_thai ?? "").trim()))
    .map((b) => ({ ma: b?.ma ?? "(không mã)", trang_thai: b?.trang_thai ?? "" }));
  if (con_lai.length === 0) return { duoc: true, ly_do: null, con_lai: [] };
  return { duoc: false, ly_do: "tuan_nay_chua_xong", con_lai };
}

/**
 * Cổng chính: nhận ứng viên bài hình, trả tuần sau đăng bài nào ngày nào, chuỗi nào lên TikTok.
 * Không bao giờ ném vì một bài xấu: bài xấu bị loại kèm `ly_do`.
 */
export function chonTuan(input) {
  if (!laNgay(input?.hom_nay)) throw new Error(`hom_nay phải là YYYY-MM-DD (nhận "${input?.hom_nay}")`);
  const tuan = chiTuanSau({ hom_nay: input.hom_nay, gio: input.gio, ngay_nghi: input.ngay_nghi });
  const gd = giaiDoan({ ngay: tuan.tu, ngay_0: input.ngay_0 ?? tuan.tu, giai_doan_3: input.giai_doan_3 });

  const daDung = new Set();
  for (const r of Array.isArray(input.da_dang) ? input.da_dang : []) {
    const k = chuanHoa(r?.cau);
    if (k) daDung.add(k);
  }

  const sach = [];
  const bo = [];
  const trongTuan = new Set();
  for (const b of Array.isArray(input.ung_vien) ? input.ung_vien : []) {
    const loi = viPhamBai(b, gd);
    if (loi) { bo.push({ ...b, ly_do: loi }); continue; }
    const k = chuanHoa(b.cau);
    if (daDung.has(k)) { bo.push({ ...b, ly_do: "trung_bai_cu" }); continue; }
    if (trongTuan.has(k)) { bo.push({ ...b, ly_do: "trung_trong_tuan" }); continue; }
    trongTuan.add(k);
    sach.push(b);
  }

  const dat = [];
  for (const b of sach) {
    const cho = tuan.cho[dat.length];
    if (!cho) { bo.push({ ...b, ly_do: "du_bai_tuan" }); continue; }
    dat.push({ ...b, giai_doan: gd, ngay: cho.ngay, dang_luc: cho.dang_luc });
  }

  const g = gopChuoi(dat);
  const tenChuoi = new Set(g.chuoi.map((c) => chuanHoa(c.ten)));
  for (const b of dat) b.len_tiktok = tenChuoi.has(chuanHoa(b.chuoi));

  return {
    hom_nay: input.hom_nay,
    tuan: { tu: tuan.tu, den: tuan.den },
    giai_doan: gd,
    thieu: Math.max(0, tuan.cho.length - dat.length),
    dat,
    bo,
    chuoi: g.chuoi,
    chuoi_bo: g.bo,
  };
}

export const LY_DO = {
  rui_ro: "có rủi ro (quy định công ty, câu chữ về thu nhập, nội dung nhạy cảm)",
  thieu_cau: "bài không có câu để đặt lên hình",
  cau_qua_dai: `câu dài hơn ${DAI_TOI_DA_CAU} ký tự, đặt lên hình không ai đọc`,
  thieu_nguon: "bài không ghi nguồn nội dung",
  lech_giai_doan: "nguồn này chưa được dùng ở giai đoạn hiện tại",
  thieu_ma_clip: "trích quote từ clip nhưng không ghi mã clip",
  thieu_binh_luan: "bài từ bình luận nhưng không ghi bình luận gốc",
  trung_bai_cu: "câu này đã đăng rồi",
  trung_trong_tuan: "trùng một bài khác trong cùng tuần",
  du_bai_tuan: `đã đủ ${SO_BAI_MOI_TUAN} bài cho tuần`,
  chuoi_qua_it: `chuỗi chưa đủ ${TOI_THIEU_CHUOI} bài liên quan, chỉ đăng Facebook`,
  du_chuoi_tuan: `đã đủ ${TOI_DA_CHUOI_TUAN} chuỗi TikTok trong tuần`,
  chuoi_qua_gan: `cách chuỗi trước dưới ${CACH_CHUOI_NGAY} ngày`,
  tuan_nay_chua_xong: "tuần này còn bài chưa làm xong, chưa mở tuần sau",
};
