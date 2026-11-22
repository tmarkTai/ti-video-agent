export const STATUSES = ["Ý tưởng","Chờ duyệt kế hoạch","Đã duyệt","Có clip thô","Đang dựng","Chờ anh","Sẵn sàng","Đã hẹn giờ TikTok","Đã hẹn giờ Facebook","Đã đăng","Lỗi"];

const WAIT = "Chờ anh";
const ERROR = "Lỗi";

/**
 * Bảng cạnh. Trạng thái thường: mảng đích. "Chờ anh" và "Lỗi": đối tượng theo `prev`
 * (trạng thái ngay trước khi vào hai trạng thái này) -> mảng đích.
 * Chờ anh chỉ quay về prev, hoặc đi tiếp theo cạnh hợp lệ từ prev cộng quyết định của chủ kênh;
 * không đường nào trước "Đang dựng" tới được "Sẵn sàng" hay các bước đăng.
 */
export const TRANSITIONS = {
  "Ý tưởng": ["Chờ duyệt kế hoạch", ERROR],
  "Chờ duyệt kế hoạch": ["Đã duyệt", "Ý tưởng", WAIT, ERROR],
  "Đã duyệt": ["Có clip thô", WAIT, ERROR],
  "Có clip thô": ["Đang dựng", WAIT, ERROR],
  "Đang dựng": [WAIT, "Sẵn sàng", ERROR],
  [WAIT]: {
    "Chờ duyệt kế hoạch": ["Chờ duyệt kế hoạch", "Đã duyệt", "Ý tưởng", ERROR],
    "Đã duyệt": ["Đã duyệt", "Ý tưởng", ERROR],
    "Có clip thô": ["Có clip thô", "Ý tưởng", ERROR],
    "Đang dựng": ["Đang dựng", "Ý tưởng", "Sẵn sàng", ERROR],
    "Sẵn sàng": ["Sẵn sàng", "Đã hẹn giờ TikTok", "Đã hẹn giờ Facebook", ERROR],
    "Đã hẹn giờ TikTok": ["Đã hẹn giờ TikTok", "Đã hẹn giờ Facebook", "Đã đăng", ERROR],
    "Đã hẹn giờ Facebook": ["Đã hẹn giờ Facebook", "Đã hẹn giờ TikTok", "Đã đăng", ERROR],
  },
  "Sẵn sàng": ["Đã hẹn giờ TikTok", WAIT, ERROR],
  "Đã hẹn giờ TikTok": ["Đã hẹn giờ Facebook", WAIT, ERROR],
  "Đã hẹn giờ Facebook": ["Đã đăng", WAIT, ERROR],
  "Đã đăng": [ERROR],
  [ERROR]: Object.fromEntries(
    STATUSES.filter((x) => x !== WAIT && x !== ERROR).map((p) => [p, [p]]),
  ),
};

const POSTING = ["Sẵn sàng", "Đã hẹn giờ TikTok", "Đã hẹn giờ Facebook", "Đã đăng"];

function targets(from, prev, table = TRANSITIONS) {
  const t = table[from];
  if (!t) return [];
  if (Array.isArray(t)) return t;
  return (typeof prev === "string" && Object.hasOwn(t, prev)) ? t[prev] : [];
}

/** prev: trạng thái ngay trước khi vào "Chờ anh"/"Lỗi"; bắt buộc khi `from` là một trong hai. */
export function canTransition(from, to, prev) {
  if (!STATUSES.includes(from) || !STATUSES.includes(to)) return false;
  return targets(from, prev, TRANSITIONS).includes(to);
}

/** Duyệt đồ thị (trạng thái, prev) từ "Ý tưởng" và từ dòng luồng 2 tạo thẳng ở "Chờ anh"
 * (prev "Chờ duyệt kế hoạch"), không đi qua "Đang dựng". true = có đường tới bước đăng mà bỏ qua kiểm duyệt. */
export function reachesPostingWithoutReview(table = TRANSITIONS) {
  const key = (st, pv) => `${st}|${pv ?? ""}`;
  const queue = [["Ý tưởng", undefined], [WAIT, "Chờ duyệt kế hoạch"]];
  const seen = new Set(queue.map(([s, p]) => key(s, p)));
  while (queue.length) {
    const [st, pv] = queue.shift();
    if (POSTING.includes(st)) return true;
    for (const to of targets(st, pv, table)) {
      if (to === "Đang dựng") continue; // cửa kiểm duyệt: các đường qua đây không tính là bỏ qua
      const nextPrev = (to === WAIT || to === ERROR) ? ((st === WAIT || st === ERROR) ? pv : st) : undefined;
      const k = key(to, nextPrev);
      if (!seen.has(k)) { seen.add(k); queue.push([to, nextPrev]); }
    }
  }
  return false;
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
