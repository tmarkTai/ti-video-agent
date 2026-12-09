/**
 * Báo cáo nhanh cho chủ kênh (skill ti-bao-cao). Chỉ đọc, không ghi gì.
 *
 *   node scripts/bao-cao.mjs --in <file.json> [--bay-gio "YYYY-MM-DD HH:MM"]
 *
 * <file.json> = {"ke_hoach": [dòng Kế hoạch tháng], "tien_do": [dòng Tiến độ], "nguyen_lieu": [dòng Nguyên liệu],
 *                "cau_hinh": {khoá: giá trị của tab Cấu hình}, "bay_gio"?: "YYYY-MM-DD HH:MM"}
 * Mỗi dòng là object, tên cột làm khoá, giá trị chép nguyên từ Sheet.
 * In một dòng JSON: {bay_gio, ke_hoach, len_song, can_bo_sung, dang_lam, cho_anh}. Thoát 1: sai cách dùng hay dữ liệu sai dạng.
 * Giờ là giờ Việt Nam; không có --bay-gio hay bay_gio thì lấy đồng hồ máy theo giờ Việt Nam.
 */
import { readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";

const NGAY_GIO = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/;
const MO = ["Thiếu", "Nên làm lại"];
const XONG = ["Đã đăng"];

export function gioVietNam(d = new Date()) {
  const v = new Date(d.getTime() + 7 * 3600e3).toISOString();
  return `${v.slice(0, 10)} ${v.slice(11, 16)}`;
}

const chuan = (s) => {
  const m = NGAY_GIO.exec(String(s ?? "").trim());
  return m ? `${m[1]} ${m[2] ?? "00:00"}` : null;
};
const s = (v) => String(v ?? "").trim();

function nenTang(tienDo, cotHen, cotLink, bayGio) {
  const hen = tienDo.map((d) => ({ ma: s(d["Mã"]), luc: chuan(d[cotHen]), link: s(d[cotLink]) })).filter((x) => x.luc);
  const da = hen.filter((x) => x.luc <= bayGio).sort((a, b) => a.luc.localeCompare(b.luc));
  const cho = hen.filter((x) => x.luc > bayGio).sort((a, b) => a.luc.localeCompare(b.luc));
  return {
    da_len_toi: da.length ? da[da.length - 1].luc : null, so_da_len: da.length,
    da_hen_toi: cho.length ? cho[cho.length - 1].luc : null, so_da_hen: cho.length,
    da_len_thieu_link: da.filter((x) => !x.link).map((x) => x.ma),
  };
}

export function baoCao({ ke_hoach, tien_do, nguyen_lieu = [], cau_hinh = {}, bay_gio } = {}) {
  const loi = [];
  if (!Array.isArray(ke_hoach)) loi.push("ke_hoach phải là mảng dòng Kế hoạch tháng");
  if (!Array.isArray(tien_do)) loi.push("tien_do phải là mảng dòng Tiến độ");
  if (!Array.isArray(nguyen_lieu)) loi.push("nguyen_lieu phải là mảng dòng Nguyên liệu");
  const bayGio = bay_gio == null ? gioVietNam() : chuan(bay_gio);
  if (!bayGio) loi.push("bay_gio phải dạng YYYY-MM-DD HH:MM");
  if (loi.length) return { ok: false, loi };

  const homNay = bayGio.slice(0, 10);
  const kh = ke_hoach.filter((d) => s(d["Mã"]) && s(d["Duyệt"]) !== "Bỏ");
  const ngayKh = kh.map((d) => chuan(d["Ngày đăng"])?.slice(0, 10)).filter(Boolean).sort();
  const trangThai = {};
  for (const d of tien_do) { const t = s(d["Trạng thái"]) || "(trống)"; trangThai[t] = (trangThai[t] ?? 0) + 1; }
  const daCoTienDo = new Set(tien_do.map((d) => s(d["Mã"])));
  const khoa = s(cau_hinh.khoa_ke_hoach_thang);

  const ke_hoach_out = {
    so_dong: kh.length,
    da_duyet: kh.filter((d) => s(d["Duyệt"]) === "Duyệt").length,
    chua_duyet: kh.filter((d) => !["Duyệt", "Bỏ"].includes(s(d["Duyệt"]))).length,
    tu_ngay: ngayKh[0] ?? null, den_ngay: ngayKh[ngayKh.length - 1] ?? null,
    khoa_toi_thang: khoa || null,
    con_lai_tu_hom_nay: ngayKh.filter((n) => n >= homNay).length,
    chua_co_tien_do: kh.filter((d) => !daCoTienDo.has(s(d["Mã"]))).map((d) => s(d["Mã"])),
    trang_thai: trangThai,
  };

  const len_song = {
    tiktok: nenTang(tien_do, "Hẹn TikTok", "Link TikTok", bayGio),
    facebook: nenTang(tien_do, "Hẹn Facebook", "Link Facebook", bayGio),
  };

  const ngayDang = Object.fromEntries(kh.map((d) => [s(d["Mã"]), chuan(d["Ngày đăng"])?.slice(0, 10) ?? null]));
  const can_bo_sung = nguyen_lieu
    .filter((d) => s(d["Mã"]) && MO.includes(s(d["Trạng thái"])) && !["Bỏ", "Dùng luôn"].includes(s(d["Anh quyết"])))
    .map((d) => {
      const yc = s(d["Yêu cầu"]), loai = s(d["Loại"]);
      const coLoi = loai === "Thu âm" ? /LỜI ĐỌC/i.test(yc) : loai === "Quay" ? /KỊCH BẢN QUAY/i.test(yc) : true;
      return { ma: s(d["Mã"]), stt: s(d["STT"]), loai, can_gi: s(d["Cần gì"]), yeu_cau: yc, han: s(d["Hạn"]) || null,
        ngay_dang: ngayDang[s(d["Mã"])] ?? null, trang_thai: s(d["Trạng thái"]), nhan_xet: s(d["Nhận xét"]),
        thieu_loi_doc: s(d["Mã"]) !== "hoi" && !coLoi };
    })
    .sort((a, b) => String(a.han ?? "9999").localeCompare(String(b.han ?? "9999")) || a.ma.localeCompare(b.ma));

  const dang_lam = tien_do
    .filter((d) => s(d["Mã"]) && !XONG.includes(s(d["Trạng thái"])) && s(d["Trạng thái"]) !== "Chờ anh")
    .map((d) => ({ ma: s(d["Mã"]), trang_thai: s(d["Trạng thái"]), ly_do: s(d["Lý do"]), ngay_dang: ngayDang[s(d["Mã"])] ?? null }))
    .sort((a, b) => String(a.ngay_dang ?? "9999").localeCompare(String(b.ngay_dang ?? "9999")));
  const cho_anh = tien_do
    .filter((d) => s(d["Trạng thái"]) === "Chờ anh")
    .map((d) => ({ ma: s(d["Mã"]), cho_vi: s(d["Chờ vì"]), cau_hoi: s(d["Câu hỏi"]), ngay_dang: ngayDang[s(d["Mã"])] ?? null }));

  return { ok: true, bay_gio: bayGio, ke_hoach: ke_hoach_out, len_song, can_bo_sung, dang_lam, cho_anh };
}

if (isMain(import.meta.url)) {
  const { flags } = parseArgs(process.argv.slice(2));
  if (typeof flags.in !== "string") { console.error("Cách dùng: bao-cao.mjs --in <file.json> [--bay-gio \"YYYY-MM-DD HH:MM\"]"); process.exit(1); }
  let v;
  try { v = JSON.parse(readFileSync(flags.in, "utf8")); } catch (e) { console.error(`Lỗi: không đọc được ${flags.in}: ${e.message}`); process.exit(1); }
  if (typeof flags["bay-gio"] === "string") v.bay_gio = flags["bay-gio"];
  const r = baoCao(v);
  if (!r.ok) { console.error(`Lỗi: ${r.loi.join("; ")}`); process.exit(1); }
  process.stdout.write(`${JSON.stringify(r)}\n`);
}
