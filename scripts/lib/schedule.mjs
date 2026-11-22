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
