/**
 * Hẹn lịch đăng một clip lên TikTok Studio bằng trình duyệt riêng (Google Chrome đã cài,
 * hồ sơ <profileDir> mà chủ kênh đã đăng nhập bằng tiktok-login.mjs).
 *
 *   node scripts/tiktok-upload.mjs --file <mp4> --caption-file <txt> --schedule <ISO có múi giờ>
 *        --account <tên tài khoản> [--dry-run] [--url <trang tải lên>] [--config p]
 *
 * In một dòng JSON ra stdout: {ok, dryRun, scheduledAt, reference, screenshot} (lỗi: {ok:false, exitCode, error, debugDir}).
 * Mã thoát: 0 xong, 2 cần đăng nhập, 3 sai tài khoản, 4 không nhận ra giao diện, 5 giờ hẹn ngoài khoảng cho phép, 1 lỗi khác
 * (kể cả thiếu đối số — không dùng mã 2 cho "cách dùng" vì 2 nghĩa là cần đăng nhập).
 *
 * Luật an toàn:
 *   - Luôn chạy có giao diện (headless: false); mỗi lần chạy một file; dừng 0,5–2 giây ngẫu nhiên giữa các thao tác.
 *   - Không bao giờ gõ mật khẩu hay mã xác minh: trang đăng nhập → thoát mã 2, chủ kênh tự đăng nhập bằng tiktok-login.mjs.
 *   - Không rời luồng tải lên: chỉ mở đúng một trang (--url); trang tự chuyển đi nơi khác, mở tab mới,
 *     hay bật hộp thoại lạ → thoát mã 4.
 *   - Không đọc, không xuất cookie hay kho lưu trữ của hồ sơ ra ngoài.
 *   - Lỗi sau khi đã mở trang: lưu ảnh chụp + HTML vào <workDir>/_tiktok_debug/<thời điểm>/ rồi thoát.
 *   - Không bao giờ tự thử lại, kể cả khi lỗi sau lần bấm xác nhận.
 * Mọi hiểu biết về giao diện TikTok nằm ở scripts/lib/tiktok-page.mjs.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "./lib/config.mjs";
import { parseArgs, isMain } from "./lib/media.mjs";
import {
  TikTokError, UPLOAD_URL, SCHEDULE_MIN_MINUTES, SCHEDULE_MAX_DAYS, SCHEDULE_MINUTE_STEP, PAUSE_MIN_MS, PAUSE_MAX_MS,
  detectState, readAccount, attachVideo, fillCaption, setSchedule, confirm, hasUnexpectedDialog, sameAccount,
} from "./lib/tiktok-page.mjs";

export { TikTokError };

const USAGE = "Cách dùng: tiktok-upload.mjs --file <mp4> --caption-file <txt> --schedule <ISO có múi giờ, ví dụ 2026-12-01T19:30:00+07:00> --account <tên tài khoản> [--dry-run] [--url <trang tải lên>] [--config p]";

export const DEFAULT_PROFILE_DIR = "~/VideoAgent/browser-profile";
export const LAUNCH_OPTIONS = Object.freeze({ channel: "chrome", headless: false, viewport: null });
const DEFAULT_TIMEOUTS = { state: 30000, step: 15000, upload: 10 * 60000, confirm: 60000 };

/** Thư mục hồ sơ trình duyệt. TODO(điều phối): chuyển khoá profileDir vào loadConfig. */
export function resolveProfileDir(cfg = {}) {
  const p = cfg.profileDir ?? DEFAULT_PROFILE_DIR;
  if (p === "~") return homedir();
  if (p.startsWith("~/")) return join(homedir(), p.slice(2));
  return p;
}

export function parseUploadArgs(argv) {
  const { flags } = parseArgs(argv);
  const str = (k) => (typeof flags[k] === "string" && flags[k].trim() !== "" ? flags[k] : undefined);
  const a = {
    file: str("file"),
    captionFile: str("caption-file"),
    schedule: str("schedule"),
    account: str("account"),
    dryRun: flags["dry-run"] === true,
    url: str("url"),
    config: str("config"),
  };
  const missing = ["file", "caption-file", "schedule", "account"].filter((k) => !str(k));
  if (missing.length) throw new TikTokError(1, `Thiếu --${missing.join(", --")}.\n${USAGE}`);
  return a;
}

/** Giờ hẹn phải là ISO có múi giờ và cách `now` từ SCHEDULE_MIN_MINUTES phút tới SCHEDULE_MAX_DAYS ngày. */
export function checkSchedule(iso, now = Date.now()) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(iso)) {
    return { ok: false, reason: `"${iso}" không phải giờ ISO có múi giờ (ví dụ 2026-12-01T19:30:00+07:00)` };
  }
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return { ok: false, reason: `"${iso}" không đọc được thành thời điểm` };
  const diff = t - now;
  if (diff < SCHEDULE_MIN_MINUTES * 60000) return { ok: false, reason: `phải cách hiện tại ít nhất ${SCHEDULE_MIN_MINUTES} phút` };
  if (diff > SCHEDULE_MAX_DAYS * 86400000) return { ok: false, reason: `không được xa quá ${SCHEDULE_MAX_DAYS} ngày` };
  const date = new Date(t);
  if (SCHEDULE_MINUTE_STEP > 1 && (date.getUTCMinutes() % SCHEDULE_MINUTE_STEP !== 0 || date.getUTCSeconds() !== 0)) {
    return { ok: false, reason: `phút phải là bội số của ${SCHEDULE_MINUTE_STEP}` };
  }
  return { ok: true, date };
}

export function exitCodeFor(err) {
  const c = err?.exitCode;
  return [2, 3, 4, 5].includes(c) ? c : 1;
}

export function randomPauseMs() {
  return PAUSE_MIN_MS + Math.round(Math.random() * (PAUSE_MAX_MS - PAUSE_MIN_MS));
}
const defaultPause = () => new Promise((r) => setTimeout(r, randomPauseMs()));

export async function defaultLaunch(profileDir, options) {
  const { chromium } = await import("playwright-core");
  return chromium.launchPersistentContext(profileDir, options);
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");
const flowKey = (u) => { const x = new URL(u); return `${x.protocol}//${x.host}${x.pathname}`; };

async function saveDebug(page, workDir) {
  const dir = join(workDir, "_tiktok_debug", stamp());
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, "trang.png") }).catch(() => {});
  try { writeFileSync(join(dir, "trang.html"), await page.content()); } catch {}
  return dir;
}

/**
 * Lõi của script. `launch(profileDir, LAUNCH_OPTIONS)` trả về BrowserContext (test truyền bản ẩn cửa sổ).
 * Kiểm đối số và giờ hẹn TRƯỚC khi mở trình duyệt.
 */
export async function upload({
  config, file, captionFile, schedule, account, dryRun = false, url = UPLOAD_URL, now = Date.now(),
  launch = defaultLaunch, pause = defaultPause, timeouts = {}, onBeforeClose, log = (m) => console.error(m),
}) {
  if (!config?.workDir) throw new TikTokError(1, "Cấu hình thiếu workDir");
  if (!account || !String(account).replace(/^@/, "").trim()) throw new TikTokError(1, "Thiếu tên tài khoản (--account)");
  if (!file || !existsSync(file) || !statSync(file).isFile()) throw new TikTokError(1, `Không thấy file video: ${file}`);
  let caption;
  try { caption = readFileSync(captionFile, "utf8").normalize("NFC").replace(/\s+$/, ""); } catch (e) {
    throw new TikTokError(1, `Không đọc được file caption ${captionFile}: ${e.message}`);
  }
  if (!caption.trim()) throw new TikTokError(1, `File caption trống: ${captionFile}`);
  const sc = checkSchedule(schedule, now);
  if (!sc.ok) throw new TikTokError(5, `Giờ hẹn ngoài khoảng cho phép: ${sc.reason}`);

  const t = { ...DEFAULT_TIMEOUTS, ...timeouts };
  const profileDir = resolveProfileDir(config);
  mkdirSync(profileDir, { recursive: true, mode: 0o700 });
  log(`Mở Chrome với hồ sơ ${profileDir}`);
  const context = await launch(profileDir, { ...LAUNCH_OPTIONS });
  let page;
  const problems = [];
  try {
    page = context.pages()[0] ?? (await context.newPage());
    page.on("dialog", (d) => { problems.push(`Trang bật hộp thoại lạ (${d.type()}): ${d.message()}`); d.dismiss().catch(() => {}); });
    context.on("page", (p) => { if (p !== page) problems.push(`Trang mở thêm tab mới: ${p.url()}`); });

    await page.goto(url, { waitUntil: "domcontentloaded" });
    const state = await detectState(page, { timeout: t.state });
    if (state === "login") throw new TikTokError(2, "Hồ sơ trình duyệt chưa đăng nhập TikTok. Chủ kênh chạy: node scripts/tiktok-login.mjs");
    if (state !== "ok") throw new TikTokError(4, "Không nhận ra trang tải lên của TikTok Studio");
    const flow = flowKey(page.url());

    const guard = async (what) => {
      if (problems.length) throw new TikTokError(4, problems[0]);
      if (flowKey(page.url()) !== flow) throw new TikTokError(4, `Trang đã rời luồng tải lên (đang ở ${page.url()})`);
      if (await hasUnexpectedDialog(page)) throw new TikTokError(4, `Có hộp thoại lạ trên trang (trước bước ${what})`);
    };
    const step = async (what, fn) => { await guard(what); log(`• ${what}`); const r = await fn(); await pause(); return r; };

    const shown = await step("đọc tài khoản", () => readAccount(page, { timeout: t.step }));
    if (!sameAccount(shown, account)) throw new TikTokError(3, `Trình duyệt đang đăng nhập "${shown}", không phải "${account}"`);
    await step("tải video", () => attachVideo(page, file, { timeout: t.step, uploadTimeout: t.upload }));
    await step("điền caption", () => fillCaption(page, caption, { timeout: t.step }));
    await step("đặt giờ hẹn", () => setSchedule(page, sc.date, { timeout: t.step }));
    await guard("xác nhận");

    let reference = null;
    if (dryRun) log("--dry-run: dừng trước nút xác nhận cuối");
    else reference = await confirm(page, { timeout: t.confirm });

    const shots = join(config.workDir, "_tiktok_shots");
    mkdirSync(shots, { recursive: true });
    const screenshot = join(shots, `${stamp()}${dryRun ? "_dry-run" : ""}.png`);
    await page.screenshot({ path: screenshot });
    return { ok: true, dryRun, scheduledAt: sc.date.toISOString(), reference, screenshot };
  } catch (e) {
    const err = e instanceof TikTokError ? e : new TikTokError(1, e?.message ?? String(e), { cause: e });
    if (page) err.debugDir = await saveDebug(page, config.workDir);
    throw err;
  } finally {
    if (onBeforeClose && page) await onBeforeClose(page).catch(() => {});
    await context.close().catch(() => {});
  }
}

if (isMain(import.meta.url)) {
  let args;
  try {
    args = parseUploadArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  try {
    const { config: configPath, ...rest } = args;
    const config = loadConfig(configPath);
    const r = await upload({ ...rest, config, url: rest.url ?? UPLOAD_URL });
    console.log(JSON.stringify(r));
    process.exit(0);
  } catch (e) {
    const code = exitCodeFor(e);
    console.error(e.message);
    if (e.debugDir) console.error(`Ảnh chụp và HTML: ${e.debugDir}`);
    console.log(JSON.stringify({ ok: false, exitCode: code, error: e.message, debugDir: e.debugDir ?? null }));
    process.exit(code);
  }
}
