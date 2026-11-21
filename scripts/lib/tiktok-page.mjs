/**
 * Mọi hiểu biết về trang TikTok Studio thật nằm trong file này (và chỉ file này).
 * Lần đăng thử có anh Tài theo dõi (Task 10) chỉ cần sửa file này.
 *
 * Hiện tại mọi thứ dưới đây được viết theo trang GIẢ tests/fixtures/tiktok-studio-fake.html,
 * CHƯA đối chiếu với trang thật. Cần kiểm trên trang thật, từng mục:
 *   1. UPLOAD_URL, LOGIN_URL còn đúng; sau khi chọn file đường dẫn (origin + pathname) không đổi
 *      (tiktok-upload.mjs coi đổi đường dẫn là "rời luồng tải lên" → mã 4).
 *   2. detectState: trang đăng nhập có tiêu đề (role heading) khớp LABELS.login, hoặc URL chứa /login;
 *      trang tải lên có nút (role button) khớp LABELS.selectVideo.
 *   3. readAccount: phần tử hiện tên tài khoản có aria-label/nhãn khớp LABELS.account và chữ bên trong
 *      chứa tên tài khoản (có hoặc không có @). Nếu trang thật chỉ có ảnh đại diện thì phải đổi cách đọc.
 *   4. attachVideo: bấm nút LABELS.selectVideo có mở hộp chọn file (sự kiện filechooser của Playwright);
 *      chữ báo tải xong khớp LABELS.uploaded và KHÔNG trùng chữ khác có sẵn trên trang (ví dụ menu "Uploaded").
 *   5. fillCaption: ô mô tả là contenteditable (Draft.js); có tên truy cập khớp LABELS.caption không,
 *      nếu không thì trang phải chỉ có đúng một contenteditable. Ô có sẵn tên file, phải xoá bằng
 *      Ctrl/Cmd+A rồi Backspace. Gõ "#" có bật danh sách gợi ý hashtag không; phím Enter giữa các dòng
 *      có chọn nhầm gợi ý không (nếu có: đổi sang Shift+Enter hoặc gõ dấu cách trước Enter).
 *   6. setSchedule: công tắc/radio "Lên lịch" (role radio, switch hoặc checkbox) khớp LABELS.scheduleToggle;
 *      ô ngày, ô giờ có role textbox và nhãn khớp LABELS.date / LABELS.time và nhận gõ trực tiếp
 *      theo DATE_FORMAT / "HH:MM" (trang thật có thể là bộ chọn lịch chỉ bấm được → phải viết lại);
 *      phút có phải bội số của SCHEDULE_MINUTE_STEP không; giờ hiển thị theo múi giờ máy.
 *   7. SCHEDULE_MIN_MINUTES, SCHEDULE_MAX_DAYS khớp giới hạn của TikTok.
 *   8. confirm: sau khi bật lịch, nút cuối có chữ khớp LABELS.confirm ("Lên lịch"/"Schedule").
 *      Cố ý KHÔNG có "Đăng"/"Post" trong danh sách: nếu lịch chưa bật thì không tìm thấy nút → mã 4,
 *      không bao giờ đăng ngay. Chữ báo thành công khớp LABELS.scheduledDone.
 *   9. hasUnexpectedDialog: trang thật có hộp thoại vô hại nào (role dialog) hiện thường xuyên
 *      (giới thiệu tính năng, cookie…) không. Hiện tại mọi hộp thoại đều bị coi là lạ → mã 4.
 *
 * Luật an toàn (không được nới khi chỉnh):
 *   - Không bao giờ gõ mật khẩu hay mã xác minh; không có hàm nào ở đây chạm vào ô đăng nhập.
 *   - Chỉ bấm các phần tử của luồng tải lên: nút chọn video, ô mô tả, công tắc lịch, ô ngày/giờ, nút xác nhận.
 *   - Không đọc, không xuất cookie/kho lưu trữ của hồ sơ.
 *   - Gặp gì lạ thì ném TikTokError(4); không thử lại.
 */

export const UPLOAD_URL = "https://www.tiktok.com/tiktokstudio/upload?from=webapp";
export const LOGIN_URL = "https://www.tiktok.com/login";

export const SCHEDULE_MIN_MINUTES = 20;
export const SCHEDULE_MAX_DAYS = 10;
/** Phút của giờ hẹn phải là bội số của số này (1 = không ràng buộc). Chỉnh ở lần đăng thử. */
export const SCHEDULE_MINUTE_STEP = 1;
export const PAUSE_MIN_MS = 500;
export const PAUSE_MAX_MS = 2000;
/** Định dạng gõ vào ô ngày. */
export const DATE_FORMAT = "YYYY-MM-DD";

/** Chữ hiển thị của từng điều khiển, cả tiếng Việt lẫn tiếng Anh. */
export const LABELS = {
  login: ["Đăng nhập vào TikTok", "Log in to TikTok", "Đăng nhập", "Log in"],
  account: ["Tài khoản", "Account"],
  selectVideo: ["Chọn video", "Select video", "Chọn tệp", "Select file"],
  uploaded: ["Đã tải lên", "Uploaded"],
  caption: ["Mô tả", "Description", "Chú thích", "Caption"],
  scheduleToggle: ["Lên lịch", "Schedule"],
  date: ["Ngày", "Date"],
  time: ["Giờ", "Time"],
  confirm: ["Lên lịch", "Schedule"],
  scheduledDone: ["đã được lên lịch", "đã lên lịch", "has been scheduled", "scheduled"],
};

export class TikTokError extends Error {
  constructor(exitCode, message, options) {
    super(message, options);
    this.name = "TikTokError";
    this.exitCode = exitCode;
  }
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Regex khớp một trong các chữ. exact: cả chuỗi (bỏ khoảng trắng đầu/cuối); không exact: chứa cụm. */
export function labelRegex(list, { exact = true } = {}) {
  const alts = list.map((s) => esc(s.normalize("NFC"))).join("|");
  return new RegExp(exact ? `^\\s*(?:${alts})\\s*$` : `(?:${alts})`, "iu");
}

const handleOf = (s) => String(s ?? "").normalize("NFC").trim().replace(/^@/, "").toLowerCase();

/** Chữ hiển thị có chứa đúng tên tài khoản (một "từ" riêng, có hoặc không có @). */
export function sameAccount(shown, expected) {
  const want = handleOf(expected);
  if (!want || !shown) return false;
  return String(shown).normalize("NFC").split(/\s+/).some((tok) => handleOf(tok) === want);
}

/** Ngày/giờ hiển thị của một thời điểm theo múi giờ. */
export function wallClock(date, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(date).map((p) => [p.type, p.value]),
  );
  const date_ = DATE_FORMAT.replace("YYYY", parts.year).replace("MM", parts.month).replace("DD", parts.day);
  return { date: date_, time: `${parts.hour}:${parts.minute}` };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const collapse = (s) => String(s ?? "").normalize("NFC").replace(/\s+/g, " ").trim();

async function visibleCount(locator) {
  const n = await locator.count();
  let v = 0;
  for (let i = 0; i < n; i++) if (await locator.nth(i).isVisible().catch(() => false)) v++;
  return v;
}

/** Chờ tới khi nhận ra trang: "login" | "ok" | "unknown" (hết giờ). */
export async function detectState(page, { timeout = 30000 } = {}) {
  const loginHeading = page.getByRole("heading", { name: labelRegex(LABELS.login, { exact: false }) });
  const selectBtn = page.getByRole("button", { name: labelRegex(LABELS.selectVideo) });
  const end = Date.now() + timeout;
  do {
    if (/\/login(\/|$)/.test(new URL(page.url()).pathname)) return "login";
    if (await visibleCount(loginHeading)) return "login";
    if (await visibleCount(selectBtn)) return "ok";
    await sleep(250);
  } while (Date.now() < end);
  return "unknown";
}

/** Chữ của vùng hiện tài khoản đang đăng nhập. */
export async function readAccount(page, { timeout = 10000 } = {}) {
  const el = page.getByLabel(labelRegex(LABELS.account)).first();
  try {
    await el.waitFor({ state: "visible", timeout });
  } catch {
    throw new TikTokError(4, "Không thấy chỗ hiện tên tài khoản trên trang tải lên");
  }
  return (await el.innerText()).trim();
}

/** Bấm nút chọn video, đưa file vào hộp chọn file, chờ báo tải xong. */
export async function attachVideo(page, file, { timeout = 10000, uploadTimeout = 600000 } = {}) {
  const btn = page.getByRole("button", { name: labelRegex(LABELS.selectVideo) });
  if ((await visibleCount(btn)) !== 1) throw new TikTokError(4, "Không thấy đúng một nút chọn video");
  let chooser;
  try {
    [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout }), btn.first().click()]);
  } catch (e) {
    throw new TikTokError(4, `Bấm nút chọn video nhưng không mở hộp chọn file: ${e.message.split("\n")[0]}`);
  }
  await chooser.setFiles(file);
  try {
    await page.getByText(labelRegex(LABELS.uploaded, { exact: false })).first().waitFor({ state: "visible", timeout: uploadTimeout });
  } catch {
    throw new TikTokError(4, "Không thấy báo tải video xong");
  }
}

async function captionEditor(page) {
  const named = page.getByRole("textbox", { name: labelRegex(LABELS.caption) }).and(page.locator('[contenteditable="true"]'));
  if ((await visibleCount(named)) === 1) return named.first();
  const any = page.locator('[contenteditable="true"]');
  if ((await visibleCount(any)) === 1) return any.first();
  throw new TikTokError(4, "Không xác định được ô mô tả (contenteditable)");
}

/** Xoá chữ có sẵn trong ô mô tả rồi gõ caption (giữ xuống dòng), kiểm lại chữ trong ô. */
export async function fillCaption(page, text, { timeout = 10000 } = {}) {
  const ed = await captionEditor(page);
  await ed.click({ timeout });
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  const lines = String(text).normalize("NFC").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) await page.keyboard.press("Enter");
    if (lines[i]) await page.keyboard.insertText(lines[i]);
  }
  const got = await ed.innerText();
  if (collapse(got) !== collapse(text)) {
    throw new TikTokError(4, `Ô mô tả không giữ đúng caption (đang có: ${JSON.stringify(collapse(got).slice(0, 80))})`);
  }
}

async function findToggle(page) {
  const name = labelRegex(LABELS.scheduleToggle);
  for (const role of ["radio", "switch", "checkbox"]) {
    const l = page.getByRole(role, { name });
    if ((await visibleCount(l)) === 1) return l.first();
  }
  throw new TikTokError(4, "Không thấy công tắc lên lịch");
}

/** Bật lên lịch và gõ ngày/giờ theo múi giờ máy. */
export async function setSchedule(page, date, { timeout = 10000, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone } = {}) {
  const toggle = await findToggle(page);
  await toggle.check({ timeout });
  const { date: d, time: t } = wallClock(date, timeZone);
  for (const [labels, value, what] of [[LABELS.date, d, "ngày"], [LABELS.time, t, "giờ"]]) {
    const box = page.getByRole("textbox", { name: labelRegex(labels) });
    try {
      await box.first().waitFor({ state: "visible", timeout });
    } catch {
      throw new TikTokError(4, `Không thấy ô ${what} hẹn đăng`);
    }
    if ((await visibleCount(box)) !== 1) throw new TikTokError(4, `Có nhiều hơn một ô ${what} hẹn đăng`);
    await box.first().fill(value, { timeout });
    const got = await box.first().inputValue();
    if (got !== value) throw new TikTokError(4, `Ô ${what} không nhận giá trị ${value} (đang là ${got})`);
  }
  return { date: d, time: t };
}

/** Bấm nút xác nhận cuối đúng một lần, chờ chữ báo đã lên lịch. Trả chữ đó làm tham chiếu. */
export async function confirm(page, { timeout = 60000 } = {}) {
  const btn = page.getByRole("button", { name: labelRegex(LABELS.confirm) });
  if ((await visibleCount(btn)) !== 1) throw new TikTokError(4, "Không thấy đúng một nút xác nhận lên lịch");
  await btn.first().click({ timeout: 10000 });
  const done = page.getByText(labelRegex(LABELS.scheduledDone, { exact: false })).first();
  try {
    await done.waitFor({ state: "visible", timeout });
  } catch {
    throw new TikTokError(4, "Đã bấm xác nhận nhưng không thấy báo đã lên lịch. Kiểm tra tay trên TikTok Studio, KHÔNG chạy lại.");
  }
  return (await done.innerText()).trim();
}

/** Có hộp thoại (role dialog/alertdialog) đang hiện không. */
export async function hasUnexpectedDialog(page) {
  return (await visibleCount(page.getByRole("dialog"))) + (await visibleCount(page.getByRole("alertdialog"))) > 0;
}
