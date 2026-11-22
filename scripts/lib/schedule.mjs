// Asia/Ho_Chi_Minh là UTC+7 cố định, không DST. Chỉ dùng số học UTC nên không phụ thuộc múi giờ máy.
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

function hhmm(key, value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error(`${key} không hợp lệ: "${value}" (cần dạng HH:MM, ví dụ 19:30; có thể do postTime)`);
  return `${value}:00+07:00`;
}

export function postingSlots(year, month, cfg) {
  const tiktokTime = hhmm("postTimeTiktok", cfg.postTimeTiktok ?? cfg.postTime ?? "20:00");
  const facebookTime = hhmm("postTimeFacebook", cfg.postTimeFacebook ?? cfg.postTime ?? "12:00");
  const days = cfg.postDays ?? [1, 2, 3, 4, 5];
  const delay = cfg.fbDelayDays ?? 1;
  const holidays = new Set(cfg.holidays ?? []);
  const out = [];
  for (let d = new Date(Date.UTC(year, month - 1, 1)); d.getUTCMonth() === month - 1; d.setUTCDate(d.getUTCDate() + 1)) {
    const date = ymd(d);
    if (!days.includes(d.getUTCDay()) || holidays.has(date)) continue;
    const fb = new Date(d.getTime() + delay * 86400000);
    out.push({ date, tiktokAt: `${date}T${tiktokTime}`, facebookAt: `${ymd(fb)}T${facebookTime}` });
  }
  return out;
}

/**
 * E6, E9: số Clip theo thứ tự lên sóng. `rows` = các dòng `Kế hoạch tháng` (mọi tháng) dạng {"Mã", "Ngày đăng", "Giờ", "Duyệt"}.
 * Sắp theo `Ngày đăng` (YYYY-MM-DD) rồi `Giờ` (HH:MM, trống = 00:00), cùng giờ thì theo mã; dòng `Duyệt` = `Bỏ` và dòng không có mã
 * không được số. Trả {mã: số Clip từ 1}. Dòng có `Ngày đăng` sai dạng hay mã trùng (giữ dòng đầu) bị bỏ qua, không làm hỏng
 * cả bảng; `clipNumbersDetailed` trả thêm `bo_qua` [{code, ly_do}] để cảnh báo.
 */
export function clipNumbers(rows) {
  return clipNumbersDetailed(rows).so;
}

export function clipNumbersDetailed(rows) {
  const list = [];
  const seen = new Set();
  const bo_qua = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const code = String(r?.["Mã"] ?? "").trim();
    if (!code || String(r?.["Duyệt"] ?? "").trim() === "Bỏ") continue;
    const day = String(r["Ngày đăng"] ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) { bo_qua.push({ code, ly_do: `Ngày đăng phải là YYYY-MM-DD (nhận "${day}")` }); continue; }
    const time = String(r["Giờ"] ?? "").trim() || "00:00";
    if (seen.has(code)) { bo_qua.push({ code, ly_do: `Mã ${code} trùng trong Kế hoạch tháng (giữ dòng đầu)` }); continue; }
    seen.add(code);
    list.push({ code, day, k: `${day} ${time.padStart(5, "0")}` });
  }
  list.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  return {
    so: Object.fromEntries(list.map((x, i) => [x.code, i + 1])),
    ngay: Object.fromEntries(list.map((x) => [x.code, x.day])),
    bo_qua,
  };
}

/** E6: `kenh.json.moc_ngay` = {theo_so_clip: true, lech, tu_clip}: tap = số Clip + lech khi số Clip ≥ tu_clip, không thì null. */
export function tapTheoSoClip(soClip, moc) {
  if (!moc || moc.theo_so_clip !== true || !Number.isInteger(soClip)) return null;
  const tu = Number.isInteger(moc.tu_clip) ? moc.tu_clip : 1;
  const lech = Number.isInteger(moc.lech) ? moc.lech : 0;
  return soClip >= tu ? soClip + lech : null;
}

/**
 * E6 (chủ kênh chốt): `kenh.json.moc_ngay` = {dem_theo: "ngay_dang", ngay_0, tong?, tong_tu_ngay?}: đăng mỗi ngày từ `ngay_0`
 * (Ngày 0), nên N = Ngày đăng − ngay_0 (số ngày). Từ `tong_tu_ngay` trở đi (và khi có `tong`) tap là chuỗi "N/tong" để nhãn
 * thành "Ngày N/90" trong khi `nhan_tap` vẫn là "Ngày {n}"; trước đó tap là số N. Trước ngay_0, ngày sai dạng hay kiểu khác → null.
 */
export function tapTheoNgayDang(ngayDang, moc) {
  if (!moc || moc.dem_theo !== "ngay_dang") return null;
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const d = String(ngayDang ?? "").trim(), d0 = String(moc.ngay_0 ?? "").trim();
  if (!re.test(d) || !re.test(d0)) return null;
  const n = Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${d0}T00:00:00Z`)) / 86400000);
  if (!Number.isInteger(n) || n < 0) return null;
  const tu = typeof moc.tong_tu_ngay === "string" && re.test(moc.tong_tu_ngay) ? moc.tong_tu_ngay : null;
  if (Number.isInteger(moc.tong) && (!tu || d >= tu)) return `${n}/${moc.tong}`;
  return n;
}
