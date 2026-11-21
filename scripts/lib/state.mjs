export const STATUSES = ["Ý tưởng","Chờ duyệt kế hoạch","Đã duyệt","Có clip thô","Đang dựng","Chờ anh","Sẵn sàng","Đã hẹn giờ TikTok","Đã hẹn giờ Facebook","Đã đăng","Lỗi"];

const ERROR = "Lỗi";
const EXTRA = {
  "Đang dựng": ["Sẵn sàng"],
  "Chờ anh": ["Đang dựng", "Ý tưởng"],
};

/** prev: trạng thái lưu trước khi vào "Lỗi". */
export function canTransition(from, to, prev) {
  if (!STATUSES.includes(from) || !STATUSES.includes(to)) return false;
  if (from === ERROR) return to !== ERROR && to === prev;
  if (to === ERROR) return true;
  const i = STATUSES.indexOf(from);
  if (STATUSES[i + 1] === to && to !== ERROR) return true;
  return (EXTRA[from] ?? []).includes(to);
}

const ACTIONS = {
  "Ý tưởng": { role: "bien-kich", action: "write_plan" },
  "Đã duyệt": { role: "phan-canh", action: "collect_footage" },
  "Có clip thô": { role: "dung", action: "edit" },
  "Đang dựng": { role: "kiem-duyet", action: "review" },
  "Sẵn sàng": { role: "dang-bai", action: "schedule_tiktok" },
  "Đã hẹn giờ TikTok": { role: "dang-bai", action: "schedule_facebook" },
};

export function nextAction(row) {
  const a = ACTIONS[row?.status];
  return a ? { ...a } : null;
}
