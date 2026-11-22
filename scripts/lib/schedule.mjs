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
 * không được số. Trả {mã: số Clip từ 1}. Mã trùng hay `Ngày đăng` sai dạng → ném lỗi (không đoán).
 */
export function clipNumbers(rows) {
  const list = [];
  const seen = new Set();
  for (const r of Array.isArray(rows) ? rows : []) {
    const code = String(r?.["Mã"] ?? "").trim();
    if (!code || String(r?.["Duyệt"] ?? "").trim() === "Bỏ") continue;
    const day = String(r["Ngày đăng"] ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`Dòng ${code}: Ngày đăng phải là YYYY-MM-DD (nhận "${day}")`);
    const time = String(r["Giờ"] ?? "").trim() || "00:00";
    if (seen.has(code)) throw new Error(`Mã ${code} trùng trong Kế hoạch tháng`);
    seen.add(code);
    list.push({ code, k: `${day} ${time.padStart(5, "0")}` });
  }
  list.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  return Object.fromEntries(list.map((x, i) => [x.code, i + 1]));
}

/** E6: `kenh.json.moc_ngay` = {theo_so_clip: true, lech, tu_clip}: tap = số Clip + lech khi số Clip ≥ tu_clip, không thì null. */
export function tapTheoSoClip(soClip, moc) {
  if (!moc || moc.theo_so_clip !== true || !Number.isInteger(soClip)) return null;
  const tu = Number.isInteger(moc.tu_clip) ? moc.tu_clip : 1;
  const lech = Number.isInteger(moc.lech) ? moc.lech : 0;
  return soClip >= tu ? soClip + lech : null;
}
