// Asia/Ho_Chi_Minh là UTC+7 cố định, không DST. Chỉ dùng số học UTC nên không phụ thuộc múi giờ máy.
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export function postingSlots(year, month, cfg) {
  const postTime = cfg.postTime ?? "19:30";
  if (!/^\d{2}:\d{2}$/.test(postTime)) throw new Error(`postTime không hợp lệ: "${postTime}" (cần dạng HH:MM, ví dụ 19:30)`);
  const [hh, mm] = postTime.split(":").map(Number);
  const time = `${pad(hh)}:${pad(mm)}:00+07:00`;
  const days = cfg.postDays ?? [1, 2, 3, 4, 5];
  const delay = cfg.fbDelayDays ?? 1;
  const holidays = new Set(cfg.holidays ?? []);
  const out = [];
  for (let d = new Date(Date.UTC(year, month - 1, 1)); d.getUTCMonth() === month - 1; d.setUTCDate(d.getUTCDate() + 1)) {
    const date = ymd(d);
    if (!days.includes(d.getUTCDay()) || holidays.has(date)) continue;
    const fb = new Date(d.getTime() + delay * 86400000);
    out.push({ date, tiktokAt: `${date}T${time}`, facebookAt: `${ymd(fb)}T${time}` });
  }
  return out;
}
