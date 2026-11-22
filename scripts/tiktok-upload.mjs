/**
 * Hẹn lịch đăng một clip lên TikTok Studio bằng trình duyệt riêng (Google Chrome đã cài,
 * hồ sơ <profileDir> mà chủ kênh đã đăng nhập bằng tiktok-login.mjs).
 *
 *   node scripts/tiktok-upload.mjs --file <mp4|mov|webm> --caption-file <txt> --schedule <ISO có múi giờ>
 *        --account <tên tài khoản> [--dry-run] [--url <trang tải lên>] [--result-file <json>] [--force-rerun] [--config p]
 *
 * Thành công: một dòng JSON {ok:true, dryRun, scheduledAt, scheduledLocal, timeZone, reference, screenshot}.
 *   scheduledAt là giờ ĐỌC LẠI từ ô ngày/giờ trên trang (đổi về ISO UTC); screenshot có thể null nếu chụp lỗi.
 * Thất bại: một dòng JSON {ok:false, exitCode, maybeScheduled, message, debugDir}
 *   (mã 6 thêm scheduledAt, screenshot).
 * Mã thoát:
 *   0 xong; 1 lỗi khác (kể cả thiếu/sai đối số, file không phải video, caption > 2200 ký tự —
 *     không dùng mã 2 cho "cách dùng" vì 2 nghĩa là cần đăng nhập);
 *   2 cần đăng nhập; 3 sai tài khoản; 4 không nhận ra giao diện (luôn TRƯỚC lần bấm xác nhận, chưa đăng gì);
 *   5 giờ hẹn sai (ngoài 20 phút – 10 ngày, thiếu múi giờ, ngày/giờ không có thật, giây khác 0) — kiểm trước khi mở trình duyệt;
 *   6 ĐÃ BẤM xác nhận nhưng không chắc kết quả (maybeScheduled: true) — bài có thể đã được hẹn,
 *     TUYỆT ĐỐI không chạy lại, chủ kênh kiểm tay trên TikTok Studio.
 *
 * --result-file <json>: bản ghi trạng thái của MỘT video (dùng một file cho mỗi clip), ghi nguyên tử (.part rồi đổi tên):
 *   {state:"started", file, sha256, scheduledAt, startedAt}            trước khi mở trình duyệt
 *   {state:"clicking", …, clickingAt}                                  ngay trước lần bấm xác nhận
 *   {state:"scheduled"|"maybe_scheduled"|"failed", exitCode, scheduledAt, scheduledLocal, timeZone, reference,
 *     finishedAt, message?}                                            kết quả cuối
 *   --dry-run ghi state "dry_run" (không bao giờ chặn lần chạy thật, và không ghi đè bản ghi đang bảo vệ).
 *   Nếu file đã có sẵn, cùng sha256 với video này và state là clicking/maybe_scheduled → từ chối chạy, thoát 6
 *   (maybeScheduled:true); state scheduled → thoát 0 kèm kết quả đã ghi (alreadyScheduled:true); trừ khi có --force-rerun.
 *   Kiểm bản ghi chạy TRƯỚC khoảng giờ 20 phút – 10 ngày. state scheduled mà scheduledAt lệch giờ yêu cầu quá 60 giây →
 *   thoát 5 {ok:false, scheduleMismatch:true, recorded, requested, message} (không hẹn lại). Bản ghi không đọc được, bản ghi
 *   đang bảo vệ (clicking/maybe_scheduled/scheduled) của video KHÁC, file có sẵn không phải bản ghi, hoặc đường dẫn trùng
 *   file video/caption → thoát 1, chưa mở trình duyệt (--force-rerun vượt qua hai trường hợp đầu, không vượt qua hai trường hợp sau).
 *   Khoá chạy `<result-file>.lock` (openSync "wx", cũ quá 30 phút thì phá, gỡ khi xong): lần chạy thứ hai thoát 1 ngay. Ngay trước lần bấm,
 *   đọc lại bản ghi và chỉ bấm khi nó vẫn là bản `started` của lần chạy này (runNonce), không thì thoát 6 mà không bấm.
 *   --force-rerun sao lưu bản ghi bảo vệ/hỏng ra <result-file>.<sha8>.bak (.hong.bak) trước khi ghi đè và in đường dẫn.
 *   --result-file không được nằm trong Drive/CloudStorage; bản ghi scheduled của tài khoản khác --account bị từ chối.
 *   Không ghi được bản ghi TRƯỚC lần bấm → thoát 1, chưa bấm gì. Không ghi được SAU lần bấm → vẫn trả kết quả thật.
 *
 * Luật an toàn:
 *   - Luôn chạy có giao diện (headless: false); mỗi lần chạy một file; dừng 0,5–2 giây ngẫu nhiên giữa các thao tác.
 *   - Không bao giờ gõ mật khẩu hay mã xác minh: trang đăng nhập → thoát mã 2, chủ kênh tự đăng nhập bằng tiktok-login.mjs.
 *   - Không rời luồng tải lên: chỉ mở đúng một trang (--url); trang tự chuyển đi nơi khác, mở tab mới,
 *     hay bật hộp thoại lạ → thoát mã 4.
 *   - Ngay trước khi bấm: kiểm lại công tắc lịch, ô ngày/giờ, và khoảng giờ hẹn theo đồng hồ hiện tại.
 *   - Không đọc, không xuất cookie hay kho lưu trữ của hồ sơ ra ngoài.
 *   - Lỗi sau khi đã mở trang: lưu ảnh chụp + HTML vào <workDir>/_tiktok_debug/<thời điểm>/ (quyền 0700,
 *     thư mục quá 14 ngày bị dọn ở đầu mỗi lần chạy) rồi thoát.
 *   - Không bao giờ tự thử lại, kể cả khi lỗi sau lần bấm xác nhận.
 * Mọi hiểu biết về giao diện TikTok nằm ở scripts/lib/tiktok-page.mjs.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { loadConfig } from "./lib/config.mjs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { isDrivePath } from "./lib/risk-frames.mjs";
import { sha256File, writeResultAtomic, inspectResult, rerunGuard, isGuarding, acquireRunLock, backupResultFile } from "./lib/result-file.mjs";
import {
  TikTokError, UPLOAD_URL, SCHEDULE_MIN_MINUTES, SCHEDULE_MAX_DAYS, SCHEDULE_MINUTE_STEP, PAUSE_MIN_MS, PAUSE_MAX_MS,
  detectState, readAccount, attachVideo, fillCaption, setSchedule, verifySchedule, findConfirm, snapshotDone, waitDone,
  hasUnexpectedDialog, sameAccount, fromWallClock,
} from "./lib/tiktok-page.mjs";

export { TikTokError };

const USAGE = [
  "Cách dùng: tiktok-upload.mjs --file <mp4|mov|webm> --caption-file <txt> --schedule <ISO có múi giờ, ví dụ 2026-12-01T19:30:00+07:00> --account <tên tài khoản> [--dry-run] [--url <trang tải lên>] [--result-file <json>] [--force-rerun] [--config p]",
  "Mã thoát: 0 xong; 1 sai đối số/file/caption/cấu hình; 2 cần đăng nhập; 3 sai tài khoản;",
  "  4 giao diện không như mong đợi (chưa bấm xác nhận, chưa đăng gì); 5 giờ hẹn sai;",
  "  6 đã bấm xác nhận nhưng không chắc kết quả (CÓ THỂ đã hẹn) — không chạy lại, kiểm tay.",
  "--result-file: bản ghi trạng thái của video; cùng video đã ở clicking/maybe_scheduled thì từ chối (mã 6), scheduled thì thoát 0; --force-rerun bỏ qua.",
].join("\n");
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];
export const LAUNCH_OPTIONS = Object.freeze({ channel: "chrome", headless: false, viewport: null });
export const VIDEO_EXTENSIONS = [".mp4", ".mov", ".webm"];
export const MAX_CAPTION_CHARS = 2200;
export const DEBUG_KEEP_DAYS = 14;
const DEFAULT_TIMEOUTS = { state: 30000, step: 15000, upload: 10 * 60000, confirm: 60000 };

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
  if (str("result-file")) a.resultFile = str("result-file");
  if (flags["force-rerun"] === true) a.forceRerun = true;
  const missing = ["file", "caption-file", "schedule", "account"].filter((k) => !str(k));
  if (missing.length) throw new TikTokError(1, `Thiếu --${missing.join(", --")}.\n${USAGE}`);
  return a;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(?:Z|([+-])(\d{2}):(\d{2}))$/;

/**
 * Giờ hẹn phải là ISO có múi giờ, ngày/giờ có thật, giây bằng 0, và cách `now`
 * từ SCHEDULE_MIN_MINUTES phút tới SCHEDULE_MAX_DAYS ngày.
 */
export function checkSchedule(iso, now = Date.now(), { skipWindow = false } = {}) {
  const m = typeof iso === "string" ? ISO_RE.exec(iso) : null;
  if (!m) return { ok: false, reason: `"${iso}" không phải giờ ISO có múi giờ (ví dụ 2026-12-01T19:30:00+07:00)` };
  const [, y, mo, d, h, mi, s = "00", frac = "0", sign, oh = "00", om = "00"] = m;
  const n = (x) => Number(x);
  const local = Date.UTC(n(y), n(mo) - 1, n(d), n(h), n(mi));
  const back = new Date(local);
  if (back.getUTCFullYear() !== n(y) || back.getUTCMonth() !== n(mo) - 1 || back.getUTCDate() !== n(d) || back.getUTCHours() !== n(h) || back.getUTCMinutes() !== n(mi)) {
    return { ok: false, reason: `"${iso}" có ngày hoặc giờ không có thật` };
  }
  if (s !== "00" || /[^0]/.test(frac)) return { ok: false, reason: `"${iso}" phải có giây bằng 0` };
  if (n(oh) > 14 || n(om) > 59) return { ok: false, reason: `"${iso}" có múi giờ không hợp lệ` };
  const offset = sign ? (sign === "-" ? -1 : 1) * (n(oh) * 60 + n(om)) * 60000 : 0;
  const t = local - offset;
  if (skipWindow) return { ok: true, date: new Date(t) };
  const diff = t - now;
  if (diff < SCHEDULE_MIN_MINUTES * 60000) return { ok: false, reason: `phải cách hiện tại ít nhất ${SCHEDULE_MIN_MINUTES} phút` };
  if (diff > SCHEDULE_MAX_DAYS * 86400000) return { ok: false, reason: `không được xa quá ${SCHEDULE_MAX_DAYS} ngày` };
  if (SCHEDULE_MINUTE_STEP > 1 && n(mi) % SCHEDULE_MINUTE_STEP !== 0) return { ok: false, reason: `phút phải là bội số của ${SCHEDULE_MINUTE_STEP}` };
  return { ok: true, date: new Date(t) };
}

export function exitCodeFor(err) {
  const c = err?.exitCode;
  return [2, 3, 4, 5, 6].includes(c) ? c : 1;
}

/** Dòng JSON in ra stdout khi thất bại. */
export function failureJson(err) {
  const j = { ok: false, exitCode: exitCodeFor(err), maybeScheduled: err?.maybeScheduled === true };
  if (j.maybeScheduled) {
    j.scheduledAt = err.scheduledAt ?? null;
    j.screenshot = err.screenshot ?? null;
  }
  if (err?.scheduleMismatch === true) {
    j.scheduleMismatch = true;
    j.recorded = err.recorded ?? null;
    j.requested = err.requested ?? null;
  }
  j.message = err?.message ?? String(err);
  j.debugDir = err?.debugDir ?? null;
  return j;
}

/** In một dòng JSON ra stdout rồi thoát với `code`; lỗi khi ghi (EPIPE…) không đổi mã thoát. */
export function emitAndExit(obj, code, { write = (s) => process.stdout.write(s), exit = (c) => process.exit(c) } = {}) {
  try { write(`${JSON.stringify(obj)}\n`); } catch {}
  exit(code);
}

/** Trình bắt tín hiệu dùng sau lần bấm xác nhận: bài có thể đã được hẹn → in JSON maybeScheduled, thoát 6. */
export function postClickSignalHandler({ scheduledAt }, io = {}) {
  return function tiktokPostClickSignal(sig) {
    const err = new TikTokError(6, `Bị ngắt (${sig}) sau khi đã bấm xác nhận. Bài CÓ THỂ đã được hẹn: kiểm tay trên TikTok Studio, KHÔNG chạy lại.`);
    Object.assign(err, { maybeScheduled: true, scheduledAt, screenshot: null });
    try { console.error(err.message); } catch {}
    emitAndExit(failureJson(err), 6, io);
  };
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
const STAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;
const flowKey = (u) => { const x = new URL(u); return `${x.protocol}//${x.host}${x.pathname}`; };

/** Xoá các thư mục <workDir>/_tiktok_debug/<thời điểm>/ cũ hơn DEBUG_KEEP_DAYS ngày (theo mtime). */
export function pruneDebugDirs(workDir, now = Date.now()) {
  const base = join(workDir, "_tiktok_debug");
  if (!existsSync(base)) return;
  for (const name of readdirSync(base)) {
    if (!STAMP_RE.test(name)) continue;
    const p = join(base, name);
    try {
      const st = statSync(p);
      if (st.isDirectory() && now - st.mtimeMs > DEBUG_KEEP_DAYS * 86400000) rmSync(p, { recursive: true, force: true });
    } catch {}
  }
}

async function saveDebug(page, workDir) {
  const dir = join(workDir, "_tiktok_debug", stamp());
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  let png = join(dir, "trang.png");
  try { await page.screenshot({ path: png }); } catch { png = null; }
  try { writeFileSync(join(dir, "trang.html"), await page.content(), { mode: 0o600 }); } catch {}
  return { dir, png };
}

function preflight({ file, captionFile, account, schedule, now, config }) {
  if (!config?.workDir) throw new TikTokError(1, "Cấu hình thiếu workDir");
  if (!config?.profileDir) throw new TikTokError(1, "Cấu hình thiếu profileDir (thư mục hồ sơ trình duyệt)");
  if (!account || !String(account).replace(/^@/, "").trim()) throw new TikTokError(1, "Thiếu tên tài khoản (--account)");
  if (!file || !existsSync(file) || !statSync(file).isFile()) throw new TikTokError(1, `Không thấy file video: ${file}`);
  if (!VIDEO_EXTENSIONS.includes(extname(file).toLowerCase())) throw new TikTokError(1, `File video phải có đuôi ${VIDEO_EXTENSIONS.join(", ")}: ${file}`);
  if (statSync(file).size === 0) throw new TikTokError(1, `File video rỗng: ${file}`);
  let caption;
  try { caption = readFileSync(captionFile, "utf8").normalize("NFC").replace(/\r\n?/g, "\n").replace(/\s+$/, ""); } catch (e) {
    throw new TikTokError(1, `Không đọc được file caption ${captionFile}: ${e.message}`);
  }
  if (!caption.trim()) throw new TikTokError(1, `File caption trống: ${captionFile}`);
  const len = [...caption].length;
  if (len > MAX_CAPTION_CHARS) throw new TikTokError(1, `Caption dài ${len} ký tự, TikTok cho tối đa ${MAX_CAPTION_CHARS}`);
  // Định dạng giờ hẹn kiểm ở đây; khoảng 20 phút – 10 ngày kiểm SAU bước bản ghi kết quả (upload()).
  const sc = checkSchedule(schedule, now, { skipWindow: true });
  if (!sc.ok) throw new TikTokError(5, `Giờ hẹn ngoài khoảng cho phép: ${sc.reason}`);
  return { caption, sc };
}

/**
 * Lõi của script. `launch(profileDir, LAUNCH_OPTIONS)` trả về BrowserContext (test truyền bản ẩn cửa sổ).
 * Kiểm đối số và giờ hẹn TRƯỚC khi mở trình duyệt. `clock()` cho đồng hồ lúc kiểm lại trước khi bấm
 * (mặc định: `now` cộng thời gian đã trôi).
 */
export async function upload(opts) {
  if (!opts?.resultFile) return uploadCore(opts);
  const rf = resolve(opts.resultFile);
  if ((opts.file && rf === resolve(opts.file)) || (opts.captionFile && rf === resolve(opts.captionFile))) {
    throw new TikTokError(1, `--result-file không được trùng file video hay file caption: ${opts.resultFile}`);
  }
  if (isDrivePath(rf, [opts.config?.driveMedia, opts.config?.docsDir])) {
    throw new TikTokError(1, `--result-file không được nằm trong Drive/CloudStorage (đồng bộ làm trễ/hỏng bản ghi): ${opts.resultFile}. Dùng <workDir>/<mã>/tiktok-ket-qua.json.`);
  }
  let lock;
  try { lock = acquireRunLock(rf); } catch (e) {
    throw new TikTokError(1, e.busy ? e.message : `Không tạo được khoá chạy cho ${opts.resultFile}: ${e.message}`, { cause: e });
  }
  try { return await uploadCore(opts); } finally { lock.release(); }
}

async function uploadCore({
  config, file, captionFile, schedule, account, dryRun = false, url = UPLOAD_URL, now = Date.now(), clock,
  launch = defaultLaunch, pause = defaultPause, timeouts = {}, onBeforeClose, log = (m) => console.error(m),
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  resultFile, forceRerun = false, writeResult = writeResultAtomic,
}) {
  const { caption, sc } = preflight({ file, captionFile, account, schedule, now, config });
  const runNonce = randomBytes(8).toString("hex");
  let backup = null;

  // Bản ghi kết quả (chống đăng đúp khi sập sau lần bấm mà người gọi chưa kịp ghi lại).
  let base = null;
  let canWrite = false;
  let found = null;
  if (resultFile) {
    const rf = resolve(resultFile);
    if (rf === resolve(file) || rf === resolve(captionFile)) throw new TikTokError(1, `--result-file không được trùng file video hay file caption: ${resultFile}`);
    let sha256;
    try { sha256 = sha256File(file); } catch (e) { throw new TikTokError(1, `Không tính được sha256 của ${file}: ${e.message}`); }
    base = { file, sha256, scheduledAt: sc.date.toISOString(), startedAt: new Date().toISOString(), runNonce, account: String(account).replace(/^@/, "") };
    found = inspectResult(resultFile);
    const existing = found.record ?? null;
    canWrite = true;
    if (dryRun) {
      if (found.kind === "foreign" || found.kind === "corrupt" || found.kind === "unreadable") { canWrite = false; log(`Bản ghi ${resultFile} không phải bản ghi hợp lệ; --dry-run không ghi đè.`); }
      else if (isGuarding(existing)) { canWrite = false; log(`Bản ghi ${resultFile} đang bảo vệ một video (${existing.state}); --dry-run không ghi đè.`); }
    } else if (found.kind === "foreign") {
      throw new TikTokError(1, `File ${resultFile} đã có nhưng không phải bản ghi kết quả của tiktok-upload; từ chối ghi đè. Chọn đường dẫn khác.`);
    } else if ((found.kind === "corrupt" || found.kind === "unreadable") && !forceRerun) {
      throw new TikTokError(1, `Bản ghi ${resultFile} không đọc được (có thể ghi dở khi sập). Không biết bài đã được hẹn chưa: chủ kênh kiểm tay trên TikTok Studio; chỉ chạy lại với --force-rerun sau khi đã kiểm.`);
    } else {
      const g = rerunGuard(existing, sha256, { forceRerun });
      if (g.action === "other_video") {
        throw new TikTokError(1, `Bản ghi ${resultFile} đang ở "${g.record.state}" cho video khác (sha256 ${String(g.record.sha256).slice(0, 8)}…), còn video này là ${sha256.slice(0, 8)}…. Không ghi đè: dùng file bản ghi riêng cho mỗi clip, hoặc --force-rerun sau khi chủ kênh kiểm tay trên TikTok.`);
      }
      if (g.action === "maybe") {
        const err = new TikTokError(6, `Bản ghi ${resultFile} cho video này đang ở trạng thái "${g.record.state}": bài CÓ THỂ đã được hẹn. KHÔNG chạy lại; chủ kênh kiểm tay trên TikTok Studio (chỉ chạy lại khi chủ kênh đã kiểm: --force-rerun).`);
        Object.assign(err, { maybeScheduled: true, scheduledAt: g.record.scheduledAt ?? null, screenshot: null });
        throw err;
      }
      if (g.action === "scheduled") {
        const r = g.record;
        const requested = sc.date.toISOString();
        if (r.account && !sameAccount(r.account, account)) {
          throw new TikTokError(1, `Bản ghi ${resultFile} là của tài khoản "${r.account}", không phải "${account}": không trả kết quả đã hẹn cho nhầm kênh. Dùng file bản ghi riêng cho mỗi kênh/clip.`);
        }
        const recMs = Date.parse(r.scheduledAt);
        if (!Number.isFinite(recMs) || Math.abs(recMs - sc.date.getTime()) > 60000) {
          const err = new TikTokError(5, `Video này đã được hẹn lúc ${r.scheduledAt ?? "(không rõ)"}, khác giờ yêu cầu ${requested}. Đổi giờ là việc tay của chủ kênh trên TikTok Studio; script không hẹn lại.`);
          Object.assign(err, { scheduleMismatch: true, recorded: r.scheduledAt ?? null, requested });
          throw err;
        }
        log(`Bản ghi ${resultFile}: video này đã được hẹn rồi; không làm gì thêm.`);
        return { ok: true, dryRun: false, alreadyScheduled: true, scheduledAt: r.scheduledAt ?? null, scheduledLocal: r.scheduledLocal ?? null, timeZone: r.timeZone ?? null, reference: r.reference ?? null, screenshot: null };
      }
    }
  }
  const win = checkSchedule(schedule, now);
  if (!win.ok) throw new TikTokError(5, `Giờ hẹn ngoài khoảng cho phép: ${win.reason}`);
  // --force-rerun không bao giờ huỷ bản ghi bảo vệ (của video này hay video khác) hay file hỏng: sao lưu trước khi ghi đè.
  if (resultFile && canWrite && !dryRun && forceRerun && found) {
    const old = found.record;
    if (found.kind === "corrupt" || found.kind === "unreadable") backup = backupResultFile(resultFile, "hong");
    else if (found.kind === "record" && isGuarding(old)) backup = backupResultFile(resultFile, String(old.sha256 ?? "khong-ro").slice(0, 8));
    if (backup) log(`Đã sao lưu bản ghi cũ trước khi ghi đè: ${backup}`);
  }
  const saveResult = (fields) => writeResult(resultFile, { ...base, ...fields, state: dryRun ? "dry_run" : fields.state });
  const mustSave = (fields) => {
    if (!canWrite) return;
    try { saveResult(fields); } catch (e) { throw new TikTokError(1, `Không ghi được file kết quả ${resultFile}: ${e.message}`, { cause: e }); }
  };
  // Kết quả cuối: lỗi ghi chỉ ghi log, không bao giờ đổi kết quả thật.
  const finalize = (fields) => {
    if (!canWrite) return;
    const cur = inspectResult(resultFile);
    if (cur.record?.runNonce && cur.record.runNonce !== runNonce) { log(`Bản ghi ${resultFile} đã do lần chạy khác ghi; không ghi đè kết quả cuối.`); return; }
    try { saveResult({ ...fields, finishedAt: new Date().toISOString() }); } catch (e) { log(`Không ghi được kết quả cuối vào ${resultFile} (không ảnh hưởng kết quả): ${e.message}`); }
  };
  mustSave({ state: "started" });

  const t0 = Date.now();
  const clk = clock ?? (() => now + (Date.now() - t0));
  try { pruneDebugDirs(config.workDir, clk()); } catch {}

  const t = { ...DEFAULT_TIMEOUTS, ...timeouts };
  const profileDir = config.profileDir;
  mkdirSync(profileDir, { recursive: true, mode: 0o700 });
  log(`Mở Chrome với hồ sơ ${profileDir}`);
  let context;
  try {
    context = await launch(profileDir, { ...LAUNCH_OPTIONS });
  } catch (e) {
    finalize({ state: "failed", exitCode: 1, message: String(e?.message ?? e).split("\n")[0] });
    throw e;
  }
  let page;
  let clicked = false;
  let onSignal = null;
  let scheduledAt = sc.date.toISOString();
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
    await step("đặt giờ hẹn", () => setSchedule(page, sc.date, { timeout: t.step, timeZone, guard }));

    // Tìm nút và chụp danh sách báo thành công TRƯỚC; các bước kiểm lại là việc chờ cuối cùng trước khi bấm.
    let btn = null;
    let before = null;
    if (!dryRun) {
      btn = await findConfirm(page);
      before = await snapshotDone(page);
    }
    await guard("kiểm lại giờ hẹn");
    const set = await verifySchedule(page, sc.date, { timeZone });
    const actual = fromWallClock(set.date, set.time, timeZone);
    if (!actual || actual.getTime() !== sc.date.getTime()) throw new TikTokError(4, `Giờ trên trang (${set.date} ${set.time}) không khớp giờ hẹn`);
    const again = checkSchedule(schedule, clk());
    if (!again.ok) throw new TikTokError(4, `Tới lúc xác nhận thì giờ hẹn không còn hợp lệ: ${again.reason}`);
    scheduledAt = actual.toISOString();

    let reference = null;
    if (dryRun) {
      log("--dry-run: dừng trước nút xác nhận cuối");
    } else {
      // Không có await nào giữa lần kiểm lại và lần bấm (ghi bản ghi là đồng bộ). Ghi không được → chưa bấm, mã 1.
      if (canWrite) {
        const cur = inspectResult(resultFile);
        if (cur.kind !== "record" || cur.record.state !== "started" || cur.record.runNonce !== runNonce) {
          const err = new TikTokError(6, `Bản ghi ${resultFile} không còn là bản ghi của lần chạy này (có lần chạy khác đã ghi vào). Chưa bấm gì từ phía này nhưng bài CÓ THỂ đã được hẹn bởi lần kia: kiểm tay trên TikTok Studio, KHÔNG chạy lại.`);
          Object.assign(err, { maybeScheduled: true, scheduledAt, screenshot: null });
          throw err;
        }
      }
      mustSave({ state: "clicking", scheduledAt, clickingAt: new Date().toISOString() });
      clicked = true;
      onSignal = postClickSignalHandler({ scheduledAt });
      for (const sig of SIGNALS) process.prependListener(sig, onSignal);
      log("• bấm xác nhận (một lần duy nhất)");
      await btn.click({ timeout: 10000 });
      reference = await waitDone(page, before, { timeout: t.confirm });
      if (reference === null) throw new TikTokError(6, "Đã bấm xác nhận nhưng không thấy báo đã lên lịch.");
    }
    finalize({ state: "scheduled", exitCode: 0, scheduledAt, scheduledLocal: `${set.date} ${set.time}`, timeZone, reference });

    let screenshot = null;
    try {
      const shots = join(config.workDir, "_tiktok_shots");
      mkdirSync(shots, { recursive: true, mode: 0o700 });
      const p = join(shots, `${stamp()}${dryRun ? "_dry-run" : ""}.png`);
      await page.screenshot({ path: p });
      screenshot = p;
    } catch (e) {
      log(`Không chụp được ảnh kết quả (không ảnh hưởng kết quả): ${e.message.split("\n")[0]}`);
    }
    return { ok: true, dryRun, scheduledAt, scheduledLocal: `${set.date} ${set.time}`, timeZone, reference, screenshot, ...(backup ? { resultBackup: backup } : {}) };
  } catch (e) {
    // Lỗi Playwright khi đã mở trang (goto/fill/setInputFiles…): giao diện không như mong đợi → 4 (6 nếu đã bấm).
    let err = e instanceof TikTokError ? e
      : page ? new TikTokError(4, `Giao diện không như mong đợi: ${String(e?.message ?? e).split("\n")[0]}`, { cause: e })
      : new TikTokError(1, e?.message ?? String(e), { cause: e });
    if (clicked) {
      if (err.exitCode !== 6) err = new TikTokError(6, `Đã bấm xác nhận rồi gặp lỗi: ${err.message}`, { cause: e });
      err.message += " Bài CÓ THỂ đã được hẹn: kiểm tay trên TikTok Studio, KHÔNG chạy lại.";
      err.maybeScheduled = true;
      err.scheduledAt = scheduledAt;
    }
    if (page) {
      try {
        const d = await saveDebug(page, config.workDir);
        err.debugDir = d.dir;
        if (clicked) err.screenshot = d.png;
      } catch {}
    }
    if (clicked && err.screenshot === undefined) err.screenshot = null;
    finalize({ state: err.maybeScheduled ? "maybe_scheduled" : "failed", exitCode: exitCodeFor(err), scheduledAt, scheduledLocal: null, timeZone, reference: null, message: err.message });
    throw err;
  } finally {
    if (onBeforeClose && page) { try { await onBeforeClose(page); } catch {} }
    try { await context.close(); } catch {}
    if (onSignal) for (const sig of SIGNALS) process.removeListener(sig, onSignal);
  }
}

if (isMain(import.meta.url)) {
  process.stdout.on("error", () => {}); // EPIPE… không được đổi mã thoát
  const say = (m) => { try { console.error(m); } catch {} };
  let args;
  try {
    args = parseUploadArgs(process.argv.slice(2));
  } catch (e) {
    say(e.message);
    emitAndExit(failureJson(e), 1);
  }
  let r;
  try {
    const { config: configPath, ...rest } = args;
    const config = loadConfig(configPath);
    r = await upload({ ...rest, config, url: rest.url ?? UPLOAD_URL });
  } catch (e) {
    say(e.message);
    if (e.debugDir) say(`Ảnh chụp và HTML: ${e.debugDir}`);
    emitAndExit(failureJson(e), exitCodeFor(e));
  }
  emitAndExit(r, 0);
}
