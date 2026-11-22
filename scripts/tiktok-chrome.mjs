/**
 * Chế độ `tiktokMode` = `chrome`: agent tự hẹn giờ clip nhẹ trên TikTok Studio web bằng công cụ Claude in Chrome
 * (skill ti-dang-bai, references/chrome.md). Script này KHÔNG mở trình duyệt; nó giữ phần luật để không nằm trong chữ:
 * chọn đường theo dung lượng, đối chiếu gói với review.json.final, và bản ghi tiktok-ket-qua.json trước/sau lần bấm.
 *
 *   node scripts/tiktok-chrome.mjs duong   --file <clip.mp4> [--config p]
 *   node scripts/tiktok-chrome.mjs bat-dau --file <clip.mp4> --caption-file <caption.txt> --schedule <ISO +07:00>
 *        --account <kenh_tiktok> --result-file <workDir>/<mã>/tiktok-ket-qua.json --project <workDir>/<mã> [--force-rerun] [--config p]
 *   node scripts/tiktok-chrome.mjs bam     --result-file <json> --run-nonce <nonce>
 *   node scripts/tiktok-chrome.mjs ket-qua --result-file <json> --run-nonce <nonce> --state scheduled|maybe_scheduled|failed
 *        [--gio-doc-lai "YYYY-MM-DD HH:MM"] [--caption-khop] [--message <chữ>]
 *
 * In một dòng JSON. Mã thoát:
 *   duong:   0 (in {route: "chrome"|"thu_cong"|"trinh_duyet", bytes, maxBytes, nang?}); 1 đầu vào hỏng.
 *   bat-dau: 0 ghi `started`, được mở trình duyệt (in runNonce); 7 video này đã `scheduled` đúng giờ (alreadyScheduled,
 *            in posted; KHÔNG mở trình duyệt); 6 bản ghi `clicking`/`maybe_scheduled` của video này (CÓ THỂ đã hẹn);
 *            5 giờ hẹn sai/ngoài 20 phút – 10 ngày, hoặc đã hẹn ở giờ khác (scheduleMismatch); 4 clip nặng hơn
 *            chromeUploadMaxBytes (đi đường tay); 3 gói khác review.json.final; 1 đối số/cấu hình/bản ghi không hợp lệ.
 *   bam:     0 ghi `clicking`, được bấm "Lên lịch" đúng một lần; 6 bản ghi không còn là `started` của lần chạy này;
 *            5 giờ hẹn đã qua hay còn dưới 15 phút; 3 clip/bìa/caption khác lúc bat-dau; 1 đối số sai hay không ghi được
 *            bản ghi. Mọi mã khác 0: KHÔNG bấm, không ghi `clicking`.
 *   ket-qua: 0 ghi `scheduled` (in posted); 4 ghi `failed` (chỉ khi chưa bấm: chưa đăng gì);
 *            6 ghi `maybe_scheduled` (sau lần bấm mà không chắc, hay đọc lại lệch), hoặc bản ghi không phải của lần chạy này
 *            (không ghi gì); 1 đối số sai.
 * Sau khi đã ghi `clicking`, kết quả không bao giờ là `failed`: chỉ `scheduled` (đọc lại đúng giờ GMT+7 và caption khớp)
 * hoặc `maybe_scheduled`. Bản ghi không bao giờ bị xoá; --force-rerun sao lưu bản cũ ra <result-file>.<sha8>.bak (.hong.bak).
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { loadConfig } from "./lib/config.mjs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { isDrivePath } from "./lib/risk-frames.mjs";
import { sha256File, writeResultAtomic, inspectResult, rerunGuard, isGuarding, backupResultFile } from "./lib/result-file.mjs";
import { checkSchedule } from "./tiktok-upload.mjs";

export const CHROME_UPLOAD_MAX_BYTES = 10_000_000;
export const TIME_ZONE = "Asia/Ho_Chi_Minh";
const MODES = ["thu_cong", "trinh_duyet", "chrome"];
const VN_OFFSET_MS = 7 * 3600000;
/** `started` của lần chạy khác còn mới hơn mức này thì coi là đang chạy (bat-dau từ chối); cũ hơn = lần chạy đã chết, ghi đè được. */
export const STARTED_STALE_MS = 30 * 60000;
/** Ngay trước lần bấm, giờ hẹn phải còn cách ít nhất chừng này. */
export const BAM_MIN_MS = 15 * 60000;

/** Số MB (thập phân, dấu phẩy) đủ chữ số để luôn khác ngưỡng: 14,6 / 10,05 / 10,000001. */
function mbLon(bytes, maxBytes) {
  for (let d = 1; d <= 6; d++) {
    const s = (Math.floor((bytes / 1e6) * 10 ** d) / 10 ** d).toFixed(d);
    if (bytes <= maxBytes || Number(s) * 1e6 > maxBytes) return s.replace(/\.?0+$/, "").replace(".", ",");
  }
  return String(bytes / 1e6).replace(".", ",");
}
const mbGon = (b) => String(Math.round(b / 1e4) / 100).replace(".", ",");

/** Đường đăng TikTok của một clip. Chế độ chrome: ≤ maxBytes → "chrome", nặng hơn → "thu_cong" (nang: true). Không bao giờ nén lại. */
export function chonDuongTiktok({ mode = "thu_cong", bytes, maxBytes = CHROME_UPLOAD_MAX_BYTES } = {}) {
  if (!MODES.includes(mode)) throw new Error(`tiktokMode không hợp lệ: "${mode}"`);
  if (mode !== "chrome") return { route: mode };
  if (!Number.isInteger(maxBytes) || maxBytes < 1) throw new Error(`chromeUploadMaxBytes không hợp lệ: ${JSON.stringify(maxBytes)}`);
  if (!Number.isFinite(bytes) || bytes < 0) throw new Error(`dung lượng file không hợp lệ: ${bytes}`);
  const base = { bytes, maxBytes, mb: mbLon(bytes, maxBytes), nguong_mb: mbGon(maxBytes) };
  return bytes <= maxBytes ? { route: "chrome", ...base } : { route: "thu_cong", nang: true, ...base };
}

/** Giờ Việt Nam "YYYY-MM-DD HH:MM" và ISO "+07:00" của một thời điểm. */
export function gioVN(date) {
  const s = new Date(date.getTime() + VN_OFFSET_MS).toISOString();
  return { local: `${s.slice(0, 10)} ${s.slice(11, 16)}`, iso: `${s.slice(0, 16)}:00+07:00` };
}

const postedOf = (scheduledAtUtc) => ({ scheduledAt: gioVN(new Date(scheduledAtUtc)).iso, url: "", manual: false, via: "chrome" });
const fail = (exitCode, message, extra = {}) => ({ ok: false, exitCode, message, ...extra });

/** {tên: [đường dẫn, sha256 phải có]} → null nếu khớp hết, không thì chữ lỗi. */
function kiemGoi(goi) {
  for (const [ten, [p, want]] of Object.entries(goi)) {
    let h;
    try { h = sha256File(p); } catch { return `Thiếu ${ten} trong gói (${p}): cần Dựng lại.`; }
    if (!want || h !== want) return `${ten} khác bản đã kiểm (review.json.final): gói đăng đã đổi, cần Kiểm duyệt lại.`;
  }
  return null;
}

/** Kiểm mọi thứ trước khi mở trình duyệt, rồi ghi `started`. Trả {exitCode, …}; không ném lỗi. */
export function batDau({ file, captionFile, schedule, account, resultFile, project, config, forceRerun = false, now = Date.now(), write = writeResultAtomic }) {
  if (!file || !captionFile || !schedule || !account || !resultFile || !project) return fail(1, "Thiếu --file, --caption-file, --schedule, --account, --result-file hoặc --project.");
  if (config?.tiktokMode !== "chrome") return fail(1, `tiktokMode là "${config?.tiktokMode}", không phải "chrome": không dùng đường Chrome.`);
  if (!existsSync(file) || !statSync(file).isFile()) return fail(1, `Không thấy file video: ${file}`);
  const rf = resolve(resultFile);
  if (rf === resolve(file) || rf === resolve(captionFile)) return fail(1, `--result-file không được trùng file video hay caption: ${resultFile}`);
  if (isDrivePath(rf, [config.driveMedia, config.docsDir])) return fail(1, `--result-file không được nằm trong Drive/CloudStorage: ${resultFile}. Dùng <workDir>/<mã>/tiktok-ket-qua.json.`);

  let duong;
  try { duong = chonDuongTiktok({ mode: "chrome", bytes: statSync(file).size, maxBytes: config.chromeUploadMaxBytes }); } catch (e) { return fail(1, e.message); }
  if (duong.route !== "chrome") return fail(4, `Clip nặng ${duong.bytes} byte, quá ngưỡng ${duong.maxBytes} của Chrome: đi đường tay (dang-tiktok.txt, chủ kênh đăng tay). Không nén lại.`, { route: "thu_cong", bytes: duong.bytes, maxBytes: duong.maxBytes });

  // Gói phải đúng bản đã kiểm.
  let fin;
  try { fin = JSON.parse(readFileSync(join(project, "review.json"), "utf8")).final; } catch (e) { return fail(3, `Không đọc được ${join(project, "review.json")}: ${e.message}. Cần Kiểm duyệt lại.`); }
  if (!fin || typeof fin !== "object") return fail(3, "review.json chưa có final: cần Kiểm duyệt lại.");
  const goi = { "clip.mp4": [file, fin.sha256], "cover.jpg": [join(dirname(file), "cover.jpg"), fin.cover_sha256], "caption.txt": [captionFile, fin.caption_sha256] };
  const bad = kiemGoi(goi);
  if (bad) return fail(3, bad);
  const sha256 = fin.sha256;

  const fmt = checkSchedule(schedule, now, { skipWindow: true });
  if (!fmt.ok) return fail(5, `Giờ hẹn sai: ${fmt.reason}`);
  const acc = String(account).replace(/^@/, "");

  const found = inspectResult(resultFile);
  if (found.kind === "foreign") return fail(1, `File ${resultFile} đã có nhưng không phải bản ghi đăng TikTok; từ chối ghi đè.`);
  if ((found.kind === "corrupt" || found.kind === "unreadable") && !forceRerun) {
    return fail(1, `Bản ghi ${resultFile} không đọc được. Không biết bài đã được hẹn chưa: chủ kênh kiểm tay trên TikTok Studio; chỉ chạy lại với --force-rerun sau khi đã kiểm.`);
  }
  const g = rerunGuard(found.record ?? null, sha256, { forceRerun });
  const cu = found.record;
  if (!forceRerun && cu?.state === "started" && cu.sha256 === sha256 && now - Date.parse(cu.startedAt) < STARTED_STALE_MS) {
    return fail(1, `Có lần chạy khác đang làm clip này (bản ghi started lúc ${cu.startedAt}, chưa quá ${STARTED_STALE_MS / 60000} phút): không ghi đè, để lần sau.`, { busy: true });
  }
  if (g.action === "other_video") return fail(1, `Bản ghi ${resultFile} đang ở "${g.record.state}" cho video khác; không ghi đè.`);
  if (g.action === "maybe") return fail(6, `Bản ghi ${resultFile} của video này đang ở "${g.record.state}": bài CÓ THỂ đã được hẹn. KHÔNG mở trình duyệt, KHÔNG đăng lại; chủ kênh kiểm tay.`, { maybeScheduled: true, scheduledAt: g.record.scheduledAt ?? null });
  if (g.action === "scheduled") {
    const r = g.record;
    if (r.account && String(r.account).replace(/^@/, "").toLowerCase() !== acc.toLowerCase()) return fail(1, `Bản ghi ${resultFile} là của tài khoản "${r.account}", không phải "${acc}".`);
    const recMs = Date.parse(r.scheduledAt);
    if (!Number.isFinite(recMs) || Math.abs(recMs - fmt.date.getTime()) > 60000) {
      return fail(5, `Video này đã được hẹn lúc ${r.scheduledLocal ?? r.scheduledAt}, khác giờ yêu cầu ${gioVN(fmt.date).local}. Đổi giờ là việc tay của chủ kênh; không hẹn lại.`, { scheduleMismatch: true, recorded: r.scheduledAt ?? null, requested: fmt.date.toISOString() });
    }
    return { ok: true, exitCode: 7, alreadyScheduled: true, scheduledLocal: r.scheduledLocal ?? gioVN(new Date(recMs)).local, posted: postedOf(r.scheduledAt), message: "Video này đã được hẹn rồi: KHÔNG mở trình duyệt, chỉ ghi posted.json." };
  }
  const win = checkSchedule(schedule, now);
  if (!win.ok) return fail(5, `Giờ hẹn ngoài khoảng cho phép: ${win.reason}`);

  let resultBackup = null;
  if (forceRerun && found.kind !== "absent") {
    if (found.kind === "corrupt" || found.kind === "unreadable") resultBackup = backupResultFile(resultFile, "hong");
    else if (isGuarding(found.record)) resultBackup = backupResultFile(resultFile, String(found.record.sha256 ?? "khong-ro").slice(0, 8));
  }
  const runNonce = randomBytes(8).toString("hex");
  const local = gioVN(win.date).local;
  try {
    write(resultFile, { state: "started", via: "chrome", file, sha256, coverFile: goi["cover.jpg"][0], coverSha256: fin.cover_sha256, captionFile, captionSha256: fin.caption_sha256, scheduledAt: win.date.toISOString(), scheduledLocal: local, timeZone: TIME_ZONE, account: acc, runNonce, startedAt: new Date(now).toISOString() });
  } catch (e) { return fail(1, `Không ghi được bản ghi ${resultFile}: ${e.message}. Chưa mở trình duyệt.`); }
  return { ok: true, exitCode: 0, runNonce, scheduledLocal: local, bytes: duong.bytes, ...(resultBackup ? { resultBackup } : {}) };
}

/** Ngay trước lần bấm "Lên lịch": chỉ cho bấm khi bản ghi vẫn là `started` của chính lần chạy này. */
export function bam({ resultFile, runNonce, now = Date.now(), write = writeResultAtomic }) {
  if (!resultFile || !runNonce) return fail(1, "Thiếu --result-file hoặc --run-nonce.");
  const cur = inspectResult(resultFile);
  if (cur.kind !== "record" || cur.record.state !== "started" || cur.record.runNonce !== runNonce) {
    return fail(6, `Bản ghi ${resultFile} không còn là bản "started" của lần chạy này (${cur.record?.state ?? cur.kind}): KHÔNG bấm. Bài CÓ THỂ đã được hẹn bởi lần khác; chủ kênh kiểm tay.`, { maybeScheduled: true });
  }
  const r = cur.record;
  const con = Date.parse(r.scheduledAt) - now;
  if (!Number.isFinite(con) || con < BAM_MIN_MS) {
    return fail(5, `Giờ hẹn ${r.scheduledLocal} ${con < 0 ? "đã qua" : `còn dưới ${BAM_MIN_MS / 60000} phút`}: KHÔNG bấm. Ghi ket-qua --state failed.`);
  }
  const bad = kiemGoi({ "clip.mp4": [r.file, r.sha256], "cover.jpg": [r.coverFile, r.coverSha256], "caption.txt": [r.captionFile, r.captionSha256] });
  if (bad) return fail(3, `${bad} KHÔNG bấm. Ghi ket-qua --state failed.`);
  try { write(resultFile, { ...cur.record, state: "clicking", clickingAt: new Date(now).toISOString() }); } catch (e) {
    return fail(1, `Không ghi được bản ghi ${resultFile}: ${e.message}. KHÔNG bấm.`);
  }
  return { ok: true, exitCode: 0, message: "Được bấm Lên lịch đúng một lần." };
}

/** Kết quả cuối, ghi ngay sau khi đọc lại ở /tiktokstudio/content (hay ngay khi bỏ dở trước lần bấm). */
export function ketQua({ resultFile, runNonce, state, gioDocLai, captionKhop = false, message, now = Date.now(), write = writeResultAtomic }) {
  if (!resultFile || !runNonce) return fail(1, "Thiếu --result-file hoặc --run-nonce.");
  if (!["scheduled", "maybe_scheduled", "failed"].includes(state)) return fail(1, `--state phải là scheduled, maybe_scheduled hoặc failed (nhận "${state}").`);
  const cur = inspectResult(resultFile);
  const r = cur.record;
  if (cur.kind !== "record" || r.runNonce !== runNonce || !["started", "clicking"].includes(r.state)) {
    return fail(6, `Bản ghi ${resultFile} không phải bản đang chạy của lần này (${r?.state ?? cur.kind}); không ghi gì. Chủ kênh kiểm tay.`, { maybeScheduled: true });
  }
  const finishedAt = new Date(now).toISOString();
  const save = (fields) => write(resultFile, { ...r, ...fields, finishedAt });
  const maybe = (why) => {
    try { save({ state: "maybe_scheduled", exitCode: 6, message: why }); } catch {}
    return fail(6, `Không chắc kết quả: ${why}. KHÔNG đăng lại; chủ kênh kiểm tay trên TikTok Studio.`, { maybeScheduled: true, scheduledLocal: r.scheduledLocal });
  };
  if (r.state === "started") {
    if (state === "failed") {
      try { save({ state: "failed", exitCode: 4, message: message ?? "bỏ dở trước lần bấm Lên lịch" }); } catch (e) { return fail(1, `Không ghi được bản ghi: ${e.message}`); }
      return fail(4, `Đã ghi failed (chưa bấm Lên lịch, chưa đăng gì): ${message ?? ""}`.trim());
    }
    return maybe(`báo "${state}" mà bản ghi chưa ở clicking (chưa chạy bam trước lần bấm)`);
  }
  // r.state === "clicking": đã bấm.
  if (state !== "scheduled") return maybe(message ?? `báo "${state}" sau lần bấm`);
  if (gioDocLai !== r.scheduledLocal) return maybe(`giờ đọc lại ở /tiktokstudio/content là "${gioDocLai ?? "(không có)"}", khác giờ hẹn ${r.scheduledLocal} (GMT+7)`);
  if (captionKhop !== true) return maybe("chưa xác nhận caption đọc lại khớp caption.txt");
  try { save({ state: "scheduled", exitCode: 0, timeZone: TIME_ZONE }); } catch (e) {
    return { ok: true, exitCode: 0, posted: postedOf(r.scheduledAt), warning: `Không ghi được bản ghi scheduled: ${e.message}` };
  }
  return { ok: true, exitCode: 0, scheduledLocal: r.scheduledLocal, posted: postedOf(r.scheduledAt) };
}

if (isMain(import.meta.url)) {
  process.stdout.on("error", () => {});
  const [cmd, ...rest] = process.argv.slice(2);
  const { flags } = parseArgs(rest);
  const str = (k) => (typeof flags[k] === "string" && flags[k].trim() !== "" ? flags[k] : undefined);
  let out;
  try {
    if (cmd === "duong") {
      const config = loadConfig(str("config"));
      const f = str("file");
      if (config.tiktokMode !== "chrome") out = { ok: true, exitCode: 0, mode: config.tiktokMode, ...chonDuongTiktok({ mode: config.tiktokMode }) };   // không cần file: ghi_lich vẫn chạy khi file vắng
      else {
        if (!f || !existsSync(f) || !statSync(f).isFile()) throw new Error(`Không thấy file video: ${f}`);
        out = { ok: true, exitCode: 0, mode: config.tiktokMode, file: basename(f), ...chonDuongTiktok({ mode: config.tiktokMode, bytes: statSync(f).size, maxBytes: config.chromeUploadMaxBytes }) };
      }
    } else if (cmd === "bat-dau") {
      out = batDau({ file: str("file"), captionFile: str("caption-file"), schedule: str("schedule"), account: str("account"), resultFile: str("result-file"), project: str("project"), forceRerun: flags["force-rerun"] === true, config: loadConfig(str("config")) });
    } else if (cmd === "bam") {
      out = bam({ resultFile: str("result-file"), runNonce: str("run-nonce") });
    } else if (cmd === "ket-qua") {
      out = ketQua({ resultFile: str("result-file"), runNonce: str("run-nonce"), state: str("state"), gioDocLai: str("gio-doc-lai"), captionKhop: flags["caption-khop"] === true, message: str("message") });
    } else {
      out = fail(1, "Cách dùng: tiktok-chrome.mjs duong|bat-dau|bam|ket-qua … (xem đầu file).");
    }
  } catch (e) {
    out = fail(1, e.message);
  }
  if (!out.ok) { try { console.error(out.message); } catch {} }
  try { process.stdout.write(`${JSON.stringify(out)}\n`); } catch {}
  process.exit(out.exitCode);
}
