/**
 * Mọi hiểu biết về trang TikTok Studio thật nằm trong file này (và chỉ file này).
 * Lần đăng thử có chủ kênh theo dõi (Task 10) chỉ cần sửa file này.
 *
 * Hiện tại mọi thứ dưới đây được viết theo trang GIẢ tests/fixtures/tiktok-studio-fake.html,
 * CHƯA đối chiếu với trang thật. Cần kiểm trên trang thật, từng mục:
 *   1. UPLOAD_URL, LOGIN_URL còn đúng; sau khi chọn file đường dẫn (origin + pathname) không đổi
 *      (tiktok-upload.mjs coi đổi đường dẫn là "rời luồng tải lên" → mã 4).
 *   2. detectState: trang đăng nhập có tiêu đề (role heading) khớp LABELS.login, hoặc URL chứa /login;
 *      trang tải lên có nút (role button) khớp LABELS.selectVideo.
 *   3. readAccount: phần tử hiện tên tài khoản có aria-label/nhãn khớp LABELS.account và chữ bên trong
 *      ĐÚNG BẰNG tên tài khoản (có hoặc không có @, không kèm chữ khác). Nếu trang thật chỉ có ảnh đại diện,
 *      hoặc phần tử có thêm tên hiển thị, thì phải đổi cách đọc (vẫn so khớp nguyên tên).
 *   4. attachVideo: bấm nút LABELS.selectVideo có mở hộp chọn file (sự kiện filechooser của Playwright);
 *      chữ báo tải xong ĐÚNG BẰNG một mục LABELS.uploaded và là phần tử MỚI xuất hiện sau khi chọn file
 *      (chữ giống hệt có sẵn ở thanh bên được bỏ qua). Kiểm: React có vẽ lại thanh bên (tạo phần tử mới
 *      cùng chữ) trong lúc tải không — nếu có thì phải giới hạn vùng tìm.
 *   5. fillCaption: ô mô tả là contenteditable (Draft.js); có tên truy cập khớp LABELS.caption không,
 *      nếu không thì trang phải chỉ có đúng một contenteditable. Ô có sẵn tên file, phải xoá bằng
 *      Ctrl/Cmd+A rồi Backspace. Gõ "#"/"@" bật danh sách gợi ý; Enter lúc danh sách mở sẽ CHỌN gợi ý.
 *      Cách đang dùng: sau mỗi dòng, nếu dòng kết thúc bằng hashtag/nhắc tên HOẶC đang thấy role listbox,
 *      bấm CAPTION_CLOSE_SUGGESTIONS_KEY (Escape) trước Enter kế tiếp và ở cuối caption. Kiểm: danh sách
 *      gợi ý thật có role listbox không. Kiểm: Escape có đóng danh sách mà không đóng/huỷ gì khác; Enter có
 *      tạo dòng mới (không phải Shift+Enter); chữ đọc lại (editorText, theo khối) giữ đúng xuống dòng và dòng trống
 *      với cấu trúc khối của Draft.js.
 *   6. setSchedule: công tắc/radio "Lên lịch" (role radio, switch hoặc checkbox) khớp LABELS.scheduleToggle
 *      và isChecked() phản ánh đúng; ô ngày, ô giờ có role textbox và nhãn khớp LABELS.date / LABELS.time,
 *      nhận gõ trực tiếp theo DATE_FORMAT / "HH:MM" (trang thật có thể là bộ chọn lịch chỉ bấm được → phải
 *      viết lại); gõ giờ có làm đổi ngày không (verifySchedule bắt được, thoát mã 4); phút có phải bội số
 *      của SCHEDULE_MINUTE_STEP không; giờ hiển thị theo múi giờ máy.
 *   7. SCHEDULE_MIN_MINUTES, SCHEDULE_MAX_DAYS khớp giới hạn của TikTok.
 *   8. Nút xác nhận: sau khi bật lịch, nút cuối có chữ đúng bằng một mục LABELS.confirm ("Lên lịch"/"Schedule").
 *      Cố ý KHÔNG có "Đăng"/"Post": nút đăng ngay luôn hiện cạnh đó và không bao giờ được bấm.
 *      Chữ báo thành công ĐÚNG BẰNG một mục LABELS.scheduledDone và là phần tử MỚI sau lần bấm
 *      (chụp danh sách trước khi bấm). Cần lấy đúng câu thật của toast vào LABELS.scheduledDone.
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
/** Định dạng gõ vào ô ngày (chỉ dùng các mảnh YYYY, MM, DD). */
export const DATE_FORMAT = "YYYY-MM-DD";
/** Phím đóng danh sách gợi ý hashtag/nhắc tên trước khi xuống dòng. Kiểm ở lần đăng thử. */
export const CAPTION_CLOSE_SUGGESTIONS_KEY = "Escape";

/** Chữ hiển thị của từng điều khiển, cả tiếng Việt lẫn tiếng Anh. Luôn so ĐÚNG NGUYÊN CỤM trừ `login`. */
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
  scheduledDone: ["Video của bạn đã được lên lịch", "Đã lên lịch video", "Your video has been scheduled", "Video scheduled"],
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

/** Chữ hiển thị ĐÚNG BẰNG tên tài khoản (bỏ @, khoảng trắng đầu/cuối, hoa thường). */
export function sameAccount(shown, expected) {
  const want = handleOf(expected);
  return !!want && handleOf(shown) === want;
}

/** Ngày/giờ hiển thị của một thời điểm theo múi giờ. */
export function wallClock(date, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(date).map((p) => [p.type, p.value]),
  );
  const d = DATE_FORMAT.replace("YYYY", parts.year).replace("MM", parts.month).replace("DD", parts.day);
  return { date: d, time: `${parts.hour}:${parts.minute}` };
}

/** Ngược của wallClock: ngày (DATE_FORMAT) + giờ "HH:MM" theo múi giờ → Date, hoặc null nếu không hợp lệ. */
export function fromWallClock(dateStr, timeStr, timeZone) {
  const order = DATE_FORMAT.match(/YYYY|MM|DD/g);
  const dre = new RegExp(`^${esc(DATE_FORMAT).replace("YYYY", "(\\d{4})").replace("MM", "(\\d{2})").replace("DD", "(\\d{2})")}$`);
  const dm = dre.exec(String(dateStr ?? ""));
  const tm = /^(\d{2}):(\d{2})$/.exec(String(timeStr ?? ""));
  if (!dm || !tm) return null;
  const f = Object.fromEntries(order.map((k, i) => [k, Number(dm[i + 1])]));
  const want = Date.UTC(f.YYYY, f.MM - 1, f.DD, Number(tm[1]), Number(tm[2]));
  let t = want;
  for (let i = 0; i < 3; i++) {
    const wc = wallClock(new Date(t), timeZone);
    const back = fromParts(wc);
    t += want - back;
  }
  const out = new Date(t);
  const check = wallClock(out, timeZone);
  return check.date === dateStr && check.time === timeStr ? out : null;

  function fromParts(wc) {
    const m = dre.exec(wc.date);
    const g = Object.fromEntries(order.map((k, i) => [k, Number(m[i + 1])]));
    const [h, mi] = wc.time.split(":").map(Number);
    return Date.UTC(g.YYYY, g.MM - 1, g.DD, h, mi);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Chuẩn hoá để so caption: NFC, xuống dòng kiểu \n, khoảng trắng cứng → thường, bỏ khoảng trắng ở cuối cả đoạn. Giữ xuống dòng. */
const normCaption = (s) => String(s ?? "").normalize("NFC").replace(/\r\n?/g, "\n").replace(/ /g, " ").replace(/\s+$/, "");

async function visibleCount(locator) {
  const n = await locator.count();
  let v = 0;
  for (let i = 0; i < n; i++) if (await locator.nth(i).isVisible().catch(() => false)) v++;
  return v;
}

/** Ảnh chụp danh sách phần tử đang khớp, để sau này chỉ nhận phần tử MỚI. */
async function snapshot(locator) {
  return locator.elementHandles();
}

/** Chờ một phần tử khớp locator, đang hiện, KHÔNG có trong `before`. Trả chữ của nó hoặc null nếu hết giờ. */
async function waitForNew(page, locator, before, timeout) {
  const end = Date.now() + timeout;
  do {
    for (const h of await locator.elementHandles()) {
      const isNew = await page.evaluate(([el, ...olds]) => !olds.includes(el), [h, ...before]).catch(() => false);
      if (isNew && (await h.isVisible().catch(() => false))) return (await h.innerText()).trim();
    }
    await sleep(200);
  } while (Date.now() < end);
  return null;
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

/** Bấm nút chọn video, đưa file vào hộp chọn file, chờ chữ báo tải xong MỚI xuất hiện. */
export async function attachVideo(page, file, { timeout = 10000, uploadTimeout = 600000 } = {}) {
  const btn = page.getByRole("button", { name: labelRegex(LABELS.selectVideo) });
  if ((await visibleCount(btn)) !== 1) throw new TikTokError(4, "Không thấy đúng một nút chọn video");
  const done = page.getByText(labelRegex(LABELS.uploaded));
  const before = await snapshot(done);
  let chooser;
  try {
    [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout }), btn.first().click()]);
  } catch (e) {
    throw new TikTokError(4, `Bấm nút chọn video nhưng không mở hộp chọn file: ${e.message.split("\n")[0]}`);
  }
  await chooser.setFiles(file);
  if ((await waitForNew(page, done, before, uploadTimeout)) === null) throw new TikTokError(4, "Không thấy báo tải video xong");
}

async function captionEditor(page) {
  const named = page.getByRole("textbox", { name: labelRegex(LABELS.caption) }).and(page.locator('[contenteditable="true"]'));
  if ((await visibleCount(named)) === 1) return named.first();
  const any = page.locator('[contenteditable="true"]');
  if ((await visibleCount(any)) === 1) return any.first();
  throw new TikTokError(4, "Không xác định được ô mô tả (contenteditable)");
}

/**
 * Đọc chữ của ô contenteditable theo khối (mỗi khối div/p/li là một dòng, <br> giữa dòng là xuống dòng,
 * <br> cuối khối chỉ là chỗ giữ dòng trống). innerText của Chrome đếm dư dòng trống nên không dùng.
 * Chạy TRONG trình duyệt (tự chứa, không dùng biến ngoài). Trang giả có bản sao y hệt.
 */
export function editorText(root) {
  const BLOCK = /^(DIV|P|LI)$/;
  const out = [];
  let cur = null;
  const flush = () => { if (cur !== null) { out.push(cur); cur = null; } };
  const blockOf = (n) => { let b = n.parentNode; while (b && b !== root && !(b.nodeType === 1 && BLOCK.test(b.nodeName))) b = b.parentNode; return b || root; };
  const isPlaceholder = (br) => {
    const b = blockOf(br);
    const r = document.createRange();
    r.setStartAfter(br);
    r.setEnd(b, b.childNodes.length);
    const brs = [...b.querySelectorAll("br")];
    return r.toString() === "" && brs[brs.length - 1] === br;
  };
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) cur = (cur ?? "") + c.data;
      else if (c.nodeName === "BR") {
        if (isPlaceholder(c)) cur = cur ?? "";
        else { out.push(cur ?? ""); cur = ""; }
      } else if (c.nodeType === 1 && BLOCK.test(c.nodeName)) {
        flush();
        const n0 = out.length;
        walk(c);
        if (cur === null && out.length === n0) cur = "";
        flush();
      } else if (c.nodeType === 1) walk(c);
    }
  };
  walk(root);
  flush();
  return out.join("\n");
}

const endsWithTag = (line) => /(^|\s)[#@][^\s#@]*$/u.test(line);

/** Xoá chữ có sẵn trong ô mô tả rồi gõ caption (giữ xuống dòng), kiểm lại NGUYÊN VĂN chữ trong ô. */
export async function fillCaption(page, text, { timeout = 10000 } = {}) {
  const ed = await captionEditor(page);
  await ed.click({ timeout });
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  const lines = normCaption(text).split("\n");
  const suggestions = page.getByRole("listbox");
  // Danh sách gợi ý đang mở thì Enter sẽ CHỌN gợi ý → đóng nó trước mỗi Enter và ở cuối caption.
  const closeSuggestions = async (line) => {
    if (endsWithTag(line) || (await visibleCount(suggestions)) > 0) await page.keyboard.press(CAPTION_CLOSE_SUGGESTIONS_KEY);
  };
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) await page.keyboard.press("Enter");
    if (lines[i]) await page.keyboard.insertText(lines[i]);
    await closeSuggestions(lines[i]);
  }
  const got = await ed.evaluate(editorText);
  if (normCaption(got) !== normCaption(text)) {
    throw new TikTokError(4, `Ô mô tả không giữ đúng caption (đang có: ${JSON.stringify(normCaption(got).slice(0, 120))})`);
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

function scheduleBox(page, labels) {
  return page.getByRole("textbox", { name: labelRegex(labels) });
}

/**
 * Bật lên lịch và gõ ngày/giờ theo múi giờ. `guard(what)` (của tiktok-upload) chạy sau khi bật công tắc
 * và trước mỗi ô.
 */
export async function setSchedule(page, date, { timeout = 10000, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone, guard = async () => {} } = {}) {
  const toggle = await findToggle(page);
  if (!(await toggle.isChecked())) await toggle.click({ timeout });
  await sleep(100);
  if (!(await toggle.isChecked())) throw new TikTokError(4, "Đã bấm \"Lên lịch\" nhưng công tắc không bật");
  const { date: d, time: t } = wallClock(date, timeZone);
  for (const [labels, value, what] of [[LABELS.date, d, "ngày"], [LABELS.time, t, "giờ"]]) {
    await guard(`ô ${what}`);
    const box = scheduleBox(page, labels);
    try {
      await box.first().waitFor({ state: "visible", timeout });
    } catch {
      throw new TikTokError(4, `Không thấy ô ${what} hẹn đăng`);
    }
    if ((await visibleCount(box)) !== 1) throw new TikTokError(4, `Có nhiều hơn một ô ${what} hẹn đăng`);
    await box.first().fill(value, { timeout });
  }
  return { date: d, time: t };
}

/** Kiểm lại ngay trước khi bấm: công tắc vẫn bật, ô ngày/giờ vẫn đúng giá trị. Trả {date, time} đọc từ trang. */
export async function verifySchedule(page, date, { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone } = {}) {
  const toggle = await findToggle(page);
  if (!(await toggle.isChecked())) throw new TikTokError(4, "Công tắc lên lịch đã tắt trước khi xác nhận");
  const want = wallClock(date, timeZone);
  const got = {};
  for (const [labels, key, what] of [[LABELS.date, "date", "ngày"], [LABELS.time, "time", "giờ"]]) {
    const box = scheduleBox(page, labels);
    if ((await visibleCount(box)) !== 1) throw new TikTokError(4, `Không còn đúng một ô ${what} hẹn đăng`);
    got[key] = await box.first().inputValue();
    if (got[key] !== want[key]) throw new TikTokError(4, `Ô ${what} đang là "${got[key]}", cần "${want[key]}"`);
  }
  return got;
}

/** Nút xác nhận lên lịch (đúng một). KHÔNG bấm ở đây. */
export async function findConfirm(page) {
  const btn = page.getByRole("button", { name: labelRegex(LABELS.confirm) });
  if ((await visibleCount(btn)) !== 1) throw new TikTokError(4, "Không thấy đúng một nút xác nhận lên lịch");
  return btn.first();
}

/** Chụp danh sách chữ báo thành công đang có (gọi NGAY TRƯỚC khi bấm). */
export async function snapshotDone(page) {
  return snapshot(page.getByText(labelRegex(LABELS.scheduledDone)));
}

/** Chờ chữ báo thành công MỚI (không có trong `before`). Trả chữ hoặc null nếu hết giờ. */
export async function waitDone(page, before, { timeout = 60000 } = {}) {
  return waitForNew(page, page.getByText(labelRegex(LABELS.scheduledDone)), before, timeout);
}

/** Có hộp thoại (role dialog/alertdialog) đang hiện không. */
export async function hasUnexpectedDialog(page) {
  return (await visibleCount(page.getByRole("dialog"))) + (await visibleCount(page.getByRole("alertdialog"))) > 0;
}
