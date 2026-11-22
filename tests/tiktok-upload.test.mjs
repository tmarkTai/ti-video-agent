import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, truncateSync, existsSync, readdirSync, rmSync, statSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  upload, parseUploadArgs, checkSchedule, exitCodeFor, randomPauseMs, TikTokError, postClickSignalHandler, emitAndExit,
  failureJson, pruneDebugDirs, MAX_CAPTION_CHARS,
} from "../scripts/tiktok-upload.mjs";
import { tiktokLogin, parseLoginArgs } from "../scripts/tiktok-login.mjs";
import {
  LABELS, labelRegex, sameAccount, wallClock, fromWallClock, LOGIN_URL, UPLOAD_URL,
  SCHEDULE_MIN_MINUTES, SCHEDULE_MAX_DAYS, PAUSE_MIN_MS, PAUSE_MAX_MS,
} from "../scripts/lib/tiktok-page.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const FAKE = pathToFileURL(join(here, "fixtures", "tiktok-studio-fake.html")).href;
const UPLOAD_SCRIPT = join(here, "..", "scripts", "tiktok-upload.mjs");

const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
function tmp() { const d = mkdtempSync(join(tmpdir(), "va-tiktok-")); roots.push(d); return d; }

const NOW = Date.parse("2026-11-25T10:00:00+07:00");
const SCHEDULE = "2026-12-01T19:30:00+07:00";

// ---------- logic thuần: luôn chạy ----------

test("hằng số khoảng hẹn giờ và thời gian dừng đúng brief", () => {
  assert.equal(SCHEDULE_MIN_MINUTES, 20);
  assert.equal(SCHEDULE_MAX_DAYS, 10);
  assert.equal(PAUSE_MIN_MS, 500);
  assert.equal(PAUSE_MAX_MS, 2000);
  for (let i = 0; i < 200; i++) {
    const ms = randomPauseMs();
    assert.ok(ms >= 500 && ms <= 2000, String(ms));
  }
});

test("checkSchedule: trong khoảng 20 phút – 10 ngày thì nhận", () => {
  const r = checkSchedule(SCHEDULE, NOW);
  assert.equal(r.ok, true);
  assert.equal(r.date.toISOString(), "2026-12-01T12:30:00.000Z");
  assert.equal(checkSchedule(new Date(NOW + 20 * 60000).toISOString(), NOW).ok, true);
  assert.equal(checkSchedule(new Date(NOW + 10 * 86400000).toISOString(), NOW).ok, true);
  assert.equal(checkSchedule("2026-12-01T19:30+07:00", NOW).ok, true, "không ghi giây vẫn nhận");
  assert.equal(checkSchedule("2026-12-01T12:30:00.000Z", NOW).ok, true, "Z và .000 vẫn nhận");
});

test("checkSchedule: 5 phút nữa, quá 10 ngày, quá khứ, thiếu múi giờ, sai cú pháp (cả ngày không có thật, 24:00, giây khác 0) -> từ chối", () => {
  for (const s of [
    new Date(NOW + 5 * 60000).toISOString(),
    new Date(NOW + 19 * 60000).toISOString(),
    new Date(NOW + 10 * 86400000 + 60000).toISOString(),
    new Date(NOW - 3600000).toISOString(),
    "2026-12-01T19:30:00",
    "2026-12-01 19:30",
    "mai 19h30",
    "2026-11-31T19:30:00+07:00",
    "2026-12-01T24:00:00+07:00",
    "2026-12-01T19:60:00+07:00",
    "2026-12-01T19:30:15+07:00",
    "2026-12-01T19:30:00.500+07:00",
    "2026-12-01T19:30:00+25:00",
    "",
    undefined,
  ]) {
    const r = checkSchedule(s, NOW);
    assert.equal(r.ok, false, String(s));
    assert.ok(r.reason, String(s));
  }
});

test("parseUploadArgs: đủ đối số", () => {
  const a = parseUploadArgs(["--file", "a.mp4", "--caption-file", "c.txt", "--schedule", SCHEDULE, "--account", "@kenh_mau", "--dry-run", "--url", "file:///x.html", "--config", "cfg.json"]);
  assert.deepEqual(a, { file: "a.mp4", captionFile: "c.txt", schedule: SCHEDULE, account: "@kenh_mau", dryRun: true, url: "file:///x.html", config: "cfg.json" });
  const b = parseUploadArgs(["--file", "a.mp4", "--caption-file", "c.txt", "--schedule", SCHEDULE, "--account", "ti"]);
  assert.equal(b.dryRun, false);
  assert.equal(b.url, undefined);
  assert.equal(b.config, undefined);
});

test("parseUploadArgs: thiếu đối số -> lỗi mã 1 (không trùng mã 2 'cần đăng nhập')", () => {
  for (const argv of [
    [],
    ["--file", "a.mp4", "--caption-file", "c.txt", "--schedule", SCHEDULE],
    ["--file", "--caption-file", "c.txt", "--schedule", SCHEDULE, "--account", "ti"],
  ]) {
    assert.throws(() => parseUploadArgs(argv), (e) => e instanceof TikTokError && e.exitCode === 1 && /Cách dùng/.test(e.message));
  }
});

test("exitCodeFor: ánh xạ mã thoát", () => {
  assert.equal(exitCodeFor(new TikTokError(2, "x")), 2);
  assert.equal(exitCodeFor(new TikTokError(3, "x")), 3);
  assert.equal(exitCodeFor(new TikTokError(4, "x")), 4);
  assert.equal(exitCodeFor(new TikTokError(5, "x")), 5);
  assert.equal(exitCodeFor(new TikTokError(6, "x")), 6);
  assert.equal(exitCodeFor(new Error("khác")), 1);
  assert.equal(exitCodeFor(Object.assign(new Error("lạ"), { exitCode: 9 })), 1);
  assert.equal(exitCodeFor("chuỗi"), 1);
});

test("labelRegex: khớp cả tiếng Việt lẫn tiếng Anh, không phân biệt hoa thường, đúng nguyên cụm", () => {
  const re = labelRegex(LABELS.selectVideo);
  assert.ok(re.test("Chọn video"));
  assert.ok(re.test("  select VIDEO "));
  assert.ok(!re.test("Chọn video khác ngay"));
  const done = labelRegex(LABELS.scheduledDone);
  assert.ok(done.test("Video của bạn đã được lên lịch"));
  assert.ok(done.test("Your video has been scheduled"));
  const up = labelRegex(LABELS.uploaded);
  assert.ok(up.test("Đã tải lên") && up.test("Uploaded"));
  // Chữ có sẵn ở thanh bên không được khớp
  for (const side of ["Scheduled posts", "Unscheduled", "Scheduled", "Đã lên lịch", "Bài đăng đã lên lịch", "Chưa lên lịch"]) {
    assert.ok(!done.test(side), side);
  }
  for (const side of ["Uploaded videos", "Not uploaded", "Video đã tải lên", "Chưa tải lên"]) assert.ok(!up.test(side), side);
  assert.ok(!LABELS.confirm.some((l) => /^(đăng|post)$/i.test(l)), "nút xác nhận không bao giờ là Đăng/Post");
  assert.ok(labelRegex(["a.b"]).test("a.b") && !labelRegex(["a.b"]).test("axb"), "ký tự đặc biệt được thoát");
  for (const k of ["login", "account", "selectVideo", "uploaded", "caption", "scheduleToggle", "date", "time", "confirm", "scheduledDone"]) {
    assert.ok(Array.isArray(LABELS[k]) && LABELS[k].length >= 2, `LABELS.${k} cần cả hai thứ tiếng`);
  }
});

test("sameAccount: bỏ @, khoảng trắng, hoa thường; không khớp một phần", () => {
  assert.ok(sameAccount("@kenh_mau", "kenh_mau"));
  assert.ok(sameAccount("  @KENH_MAU\n", "@kenh_mau"));
  assert.ok(!sameAccount("TikTok Studio @kenh_mau", "kenh_mau"), "phải đúng nguyên tên, không 'có chứa'");
  assert.ok(!sameAccount("@kenh_mau @khac", "kenh_mau"));
  assert.ok(!sameAccount("@kenh_maux", "kenh_mau"));
  assert.ok(!sameAccount("@tai_khoan_khac", "kenh_mau"));
  assert.ok(!sameAccount("", "kenh_mau"));
  assert.ok(!sameAccount(null, "kenh_mau"));
});

test("wallClock: đổi giờ hẹn sang ngày/giờ theo múi giờ của trình duyệt", () => {
  assert.deepEqual(wallClock(new Date(SCHEDULE), "Asia/Ho_Chi_Minh"), { date: "2026-12-01", time: "19:30" });
  assert.deepEqual(wallClock(new Date(SCHEDULE), "UTC"), { date: "2026-12-01", time: "12:30" });
  assert.deepEqual(wallClock(new Date("2026-12-01T00:05:00+07:00"), "UTC"), { date: "2026-11-30", time: "17:05" });
});

test("fromWallClock: ngày/giờ hiển thị -> thời điểm (ngược của wallClock)", () => {
  assert.equal(fromWallClock("2026-12-01", "19:30", "Asia/Ho_Chi_Minh").toISOString(), "2026-12-01T12:30:00.000Z");
  assert.equal(fromWallClock("2026-12-01", "12:30", "UTC").toISOString(), "2026-12-01T12:30:00.000Z");
  assert.equal(fromWallClock("2026-07-01", "09:00", "Europe/Berlin").toISOString(), "2026-07-01T07:00:00.000Z");
  assert.equal(fromWallClock("2026-13-01", "09:00", "UTC"), null);
  assert.equal(fromWallClock("", "09:00", "UTC"), null);
});

test("failureJson: mã 6 báo maybeScheduled, mã khác không", () => {
  const e6 = Object.assign(new TikTokError(6, "không thấy báo"), { maybeScheduled: true, scheduledAt: "2026-12-01T12:30:00.000Z", screenshot: "/x.png", debugDir: "/d" });
  assert.deepEqual(failureJson(e6), { ok: false, exitCode: 6, maybeScheduled: true, scheduledAt: "2026-12-01T12:30:00.000Z", screenshot: "/x.png", message: "không thấy báo", debugDir: "/d" });
  const e4 = new TikTokError(4, "lạ");
  assert.deepEqual(failureJson(e4), { ok: false, exitCode: 4, maybeScheduled: false, message: "lạ", debugDir: null });
  assert.equal(failureJson(new Error("x")).exitCode, 1);
});

test("pruneDebugDirs: xoá thư mục debug quá 14 ngày, giữ cái mới, quyền 0700", () => {
  const { config } = baseCfg();
  const base = join(config.workDir, "_tiktok_debug");
  const old = join(base, "2026-11-01T00-00-00-000Z");
  const fresh = join(base, "2026-11-24T00-00-00-000Z");
  const stray = join(base, "khong-phai-cua-minh");
  for (const d of [old, fresh, stray]) mkdirSync(d, { recursive: true });
  const t = (NOW - 20 * 86400000) / 1000;
  utimesSync(old, t, t);
  utimesSync(stray, t, t);
  pruneDebugDirs(config.workDir, NOW);
  assert.ok(!existsSync(old));
  assert.ok(existsSync(fresh));
  assert.ok(existsSync(stray), "chỉ xoá thư mục có tên dạng thời điểm");
});

test("upload: cấu hình thiếu profileDir (loadConfig luôn có) -> mã 1, không mở trình duyệt", async () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  await assert.rejects(
    upload({ config: { workDir: config.workDir }, file, captionFile, account: "a", schedule: SCHEDULE, now: NOW, launch: async () => { throw new Error("không được mở"); } }),
    (e) => exitCodeFor(e) === 1 && /profileDir/.test(e.message),
  );
});

test("postClickSignalHandler: bị ngắt sau khi bấm -> in JSON maybeScheduled, thoát 6", () => {
  const out = [];
  let code;
  const h = postClickSignalHandler({ scheduledAt: "2026-12-01T12:30:00.000Z" }, { write: (s) => out.push(s), exit: (c) => { code = c; } });
  h("SIGTERM");
  assert.equal(code, 6);
  const j = JSON.parse(out.join("").trim());
  assert.equal(j.ok, false);
  assert.equal(j.exitCode, 6);
  assert.equal(j.maybeScheduled, true);
  assert.equal(j.scheduledAt, "2026-12-01T12:30:00.000Z");
  assert.match(j.message, /SIGTERM/);
});

test("emitAndExit: ghi stdout lỗi vẫn thoát đúng mã", () => {
  for (const c of [0, 6]) {
    let code;
    emitAndExit({ ok: c === 0 }, c, { write: () => { throw Object.assign(new Error("EPIPE"), { code: "EPIPE" }); }, exit: (x) => { code = x; } });
    assert.equal(code, c);
  }
});

test("UPLOAD_URL và LOGIN_URL là trang TikTok, khác nhau", () => {
  assert.match(UPLOAD_URL, /^https:\/\/www\.tiktok\.com\//);
  assert.match(LOGIN_URL, /^https:\/\/www\.tiktok\.com\/login/);
});

function baseCfg() {
  const root = tmp();
  return { root, config: { workDir: join(root, "work"), profileDir: join(root, "profile") } };
}

function writeInputs(root, { mb = 1, name = "0912-01.mp4", caption = "Nồi canh chua này nấu sao cho ngon? #nauan #congthuc" } = {}) {
  const file = join(root, name);
  writeFileSync(file, "");
  truncateSync(file, mb * 1024 * 1024);
  const captionFile = join(root, "caption.txt");
  writeFileSync(captionFile, caption);
  return { file, captionFile, caption };
}

test("upload: giờ hẹn 5 phút nữa -> mã 5, KHÔNG mở trình duyệt", async () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  let launched = 0;
  await assert.rejects(
    upload({ config, file, captionFile, account: "kenh_mau", schedule: new Date(NOW + 5 * 60000).toISOString(), url: FAKE, now: NOW, launch: async () => { launched++; throw new Error("không được mở"); } }),
    (e) => e instanceof TikTokError && e.exitCode === 5,
  );
  assert.equal(launched, 0);
});

test("upload: thiếu file video hoặc caption -> mã 1, không mở trình duyệt", async () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  const launch = async () => { throw new Error("không được mở"); };
  await assert.rejects(upload({ config, file: join(root, "khong-co.mp4"), captionFile, account: "a", schedule: SCHEDULE, now: NOW, launch }), (e) => exitCodeFor(e) === 1 && /Không thấy file video/.test(e.message));
  await assert.rejects(upload({ config, file, captionFile: join(root, "x.txt"), account: "a", schedule: SCHEDULE, now: NOW, launch }), (e) => exitCodeFor(e) === 1 && /caption/.test(e.message));
  writeFileSync(captionFile, "   \n");
  await assert.rejects(upload({ config, file, captionFile, account: "a", schedule: SCHEDULE, now: NOW, launch }), (e) => exitCodeFor(e) === 1 && /trống/.test(e.message));
});

test("upload: file không phải video, file rỗng, caption quá dài -> mã 1, không mở trình duyệt", async () => {
  const { root, config } = baseCfg();
  const { captionFile } = writeInputs(root);
  const launch = async () => { throw new Error("không được mở"); };
  const txt = join(root, "a.txt"); writeFileSync(txt, "x");
  await assert.rejects(upload({ config, file: txt, captionFile, account: "a", schedule: SCHEDULE, now: NOW, launch }), (e) => exitCodeFor(e) === 1 && /\.mp4/.test(e.message));
  const empty = join(root, "rong.mp4"); writeFileSync(empty, "");
  await assert.rejects(upload({ config, file: empty, captionFile, account: "a", schedule: SCHEDULE, now: NOW, launch }), (e) => exitCodeFor(e) === 1 && /rỗng/.test(e.message));
  const ok = join(root, "b.MOV"); writeFileSync(ok, "x");
  writeFileSync(captionFile, "ạ".repeat(MAX_CAPTION_CHARS + 1));
  await assert.rejects(upload({ config, file: ok, captionFile, account: "a", schedule: SCHEDULE, now: NOW, launch }), (e) => exitCodeFor(e) === 1 && /2200/.test(e.message));
  assert.equal(MAX_CAPTION_CHARS, 2200);
});

test("CLI: giờ hẹn 5 phút nữa thoát mã 5, in JSON ok:false", () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  const cfgPath = join(root, "config.json");
  writeFileSync(cfgPath, JSON.stringify({ ...config, driveMedia: root, modelPath: join(root, "m.bin") }));
  const r = spawnSync(process.execPath, [UPLOAD_SCRIPT, "--file", file, "--caption-file", captionFile, "--schedule", new Date(Date.now() + 5 * 60000).toISOString(), "--account", "kenh_mau", "--url", FAKE, "--config", cfgPath], { encoding: "utf8" });
  assert.equal(r.status, 5, r.stderr);
  const out = JSON.parse(r.stdout.trim());
  assert.equal(out.ok, false);
  assert.equal(out.exitCode, 5);
  assert.match(r.stderr, /Giờ hẹn/);
});

test("CLI: thiếu đối số thoát mã 1 kèm cách dùng", () => {
  const r = spawnSync(process.execPath, [UPLOAD_SCRIPT, "--file", "a.mp4"], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Cách dùng/);
});

// ---------- tiktok-login: chỉ kiểm đối số và bộ mở trình duyệt giả ----------

test("parseLoginArgs", () => {
  assert.deepEqual(parseLoginArgs([]), { config: undefined });
  assert.deepEqual(parseLoginArgs(["--config", "c.json"]), { config: "c.json" });
});

test("tiktokLogin: mở hồ sơ profileDir có giao diện tại trang đăng nhập, chờ chủ kênh đóng cửa sổ, không gõ gì", async () => {
  const { config } = baseCfg();
  const calls = [];
  const typed = [];
  let closeCb;
  const page = {
    goto: async (u) => { calls.push(["goto", u]); },
    fill: async () => typed.push("fill"), type: async () => typed.push("type"),
    keyboard: { type: async () => typed.push("kb") },
    on() {},
  };
  const context = {
    pages: () => [page], newPage: async () => page,
    on: (ev, cb) => { if (ev === "close") closeCb = cb; },
    cookies: async () => { typed.push("cookies"); return []; },
    storageState: async () => { typed.push("storage"); return {}; },
    close: async () => {},
  };
  const launch = async (dir, opts) => { calls.push(["launch", dir, opts]); return context; };
  const logs = [];
  const p = tiktokLogin({ config, launch, log: (m) => logs.push(m) });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(closeCb, "phải chờ sự kiện đóng");
  let done = false;
  p.then(() => { done = true; });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(done, false, "chưa đóng cửa sổ thì chưa xong");
  closeCb();
  const r = await p;
  assert.deepEqual(calls[0], ["launch", config.profileDir, { channel: "chrome", headless: false, viewport: null }]);
  assert.deepEqual(calls[1], ["goto", LOGIN_URL]);
  assert.deepEqual(typed, []);
  assert.equal(r.ok, true);
  assert.equal(r.profileDir, config.profileDir);
  assert.ok(logs.join("\n").includes("đăng nhập"), "in hướng dẫn tiếng Việt");
});

// ---------- cần Chrome thật (chạy ẩn, hồ sơ tạm) ----------

let chromium;
let skipBrowser = false;
try {
  ({ chromium } = await import("playwright-core"));
  const probeDir = tmp();
  const ctx = await chromium.launchPersistentContext(probeDir, { channel: "chrome", headless: true });
  await ctx.close();
} catch (e) {
  skipBrowser = `Bỏ qua test trình duyệt: không mở được Google Chrome ở môi trường này (${String(e.message).split("\n")[0]})`;
  console.error(skipBrowser);
}

// Bộ mở trình duyệt cho test: giữ đúng channel nhưng ẩn cửa sổ, hồ sơ tạm.
const launchedOpts = [];
function testLaunch(dir, opts) {
  launchedOpts.push({ dir, opts });
  return chromium.launchPersistentContext(dir, { ...opts, headless: true });
}
const FAST = { state: 4000, upload: 15000, step: 4000, confirm: 2000 };

async function runFake(query, extra = {}) {
  const { root, config } = baseCfg();
  const inputs = writeInputs(root, extra.inputs);
  const resultFile = extra.resultFile ? join(root, "ketqua.json") : undefined;
  let log;
  let err;
  let res;
  const launch = extra.patchPage
    ? async (dir, opts) => { const ctx = await testLaunch(dir, opts); extra.patchPage(ctx.pages()[0]); return ctx; }
    : testLaunch;
  try {
    res = await upload({
      config, file: inputs.file, captionFile: inputs.captionFile, account: extra.account ?? "kenh_mau",
      schedule: extra.schedule ?? SCHEDULE, now: NOW, clock: extra.clock, url: `${FAKE}?${query}`, dryRun: extra.dryRun ?? false,
      launch, pause: async () => {}, timeouts: { ...FAST, ...extra.timeouts }, resultFile, ...(extra.uploadOpts ?? {}),
      // rawOnBeforeClose: hook truyền thẳng (có thể ném lỗi đồng bộ); khi đó __log được đọc ở patchPage.
      onBeforeClose: extra.rawOnBeforeClose ?? (async (page) => { log = await page.evaluate(() => window.__log).catch(() => null); }),
    });
  } catch (e) { err = e; }
  if (extra.getLog) log = extra.getLog();
  assert.ok(log, "phải đọc được window.__log của trang giả");
  assert.equal(log.postedNow, false, "không bao giờ bấm nút Đăng/Post (đăng ngay)");
  assert.equal(log.suggestionPicked, 0, "không bao giờ chọn nhầm gợi ý hashtag");
  return { root, config, inputs, log, err, res, resultFile };
}

function debugFiles(config) {
  const base = join(config.workDir, "_tiktok_debug");
  if (!existsSync(base)) return [];
  return readdirSync(base).flatMap((d) => readdirSync(join(base, d)).map((f) => join(base, d, f)));
}

test("trình duyệt: tải file 30 MB giả lập, caption có dấu và hashtag, đặt giờ hẹn, bấm xác nhận đúng 1 lần", { skip: skipBrowser }, async () => {
  const { log, err, res, inputs, config } = await runFake("state=ok&account=kenh_mau", { inputs: { mb: 30, name: "0912-01_ban-cuoi.mp4" } });
  assert.equal(err, undefined, err?.stack);
  assert.equal(log.fileName, "0912-01_ban-cuoi.mp4");
  assert.equal(log.fileSize, 30 * 1024 * 1024);
  assert.equal(log.caption.normalize("NFC"), inputs.caption);
  assert.equal(log.scheduleEnabled, true);
  const wc = wallClock(new Date(SCHEDULE), Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.equal(log.schedule, `${wc.date} ${wc.time}`);
  assert.equal(log.confirmClicks, 1);
  assert.equal(res.ok, true);
  assert.equal(res.scheduledAt, "2026-12-01T12:30:00.000Z");
  assert.equal(res.scheduledLocal, `${wc.date} ${wc.time}`);
  assert.equal(res.reference, "Video của bạn đã được lên lịch");
  assert.ok(existsSync(res.screenshot), "có ảnh chụp kết quả");
  assert.ok(res.screenshot.startsWith(config.workDir));
  assert.deepEqual(debugFiles(config), [], "thành công thì không có thư mục debug");
  const lo = launchedOpts.at(-1);
  assert.equal(lo.dir, config.profileDir);
  assert.deepEqual(lo.opts, { channel: "chrome", headless: false, viewport: null });
});

test("trình duyệt: giao diện tiếng Anh cũng nhận ra", { skip: skipBrowser }, async () => {
  const { log, err, res } = await runFake("state=ok&lang=en&account=kenh_mau");
  assert.equal(err, undefined, err?.stack);
  assert.equal(log.confirmClicks, 1);
  assert.equal(res.reference, "Your video has been scheduled", "không lấy nhầm chữ 'Scheduled' ở thanh bên");
});

for (const caption of [
  "Dòng một có dấu: ướt át, ở đâu?\nDòng hai #nauan #tâmsự",
  "Mở đầu #nauan\n\n@ban_be ơi xem nè\n#congthuc #tâmsự",
]) {
  test(`trình duyệt: caption nhiều dòng, hashtag cuối dòng, danh sách gợi ý đang mở -> đến nguyên văn (${JSON.stringify(caption).slice(0, 30)}…)`, { skip: skipBrowser }, async () => {
    const { log, err } = await runFake("state=ok", { inputs: { caption } });
    assert.equal(err, undefined, err?.stack);
    const lines = caption.split("\n");
    // Dựng lại caption từ sự kiện thô (beforeinput) sau lần xoá cuối cùng — không dùng code của script.
    const evs = log.inputs;
    const lastDelete = evs.map((e) => e.inputType).lastIndexOf("deleteContentBackward");
    assert.ok(lastDelete >= 0, "đã xoá chữ có sẵn");
    let rebuilt = "";
    for (const e of evs.slice(lastDelete + 1)) {
      if (e.inputType === "insertText") rebuilt += e.data;
      else if (e.inputType === "insertParagraph" || e.inputType === "insertLineBreak") rebuilt += "\n";
      else assert.fail(`sự kiện lạ trong ô mô tả: ${JSON.stringify(e)}`);
    }
    assert.equal(rebuilt.normalize("NFC"), caption);
    // Cấu trúc khối trong ô: mỗi dòng (kể cả dòng trống) là một nút con.
    assert.equal(log.blocks.length, lines.length, JSON.stringify(log.blocks));
    log.blocks.forEach((b, i) => assert.equal(b.normalize("NFC"), lines[i], `khối ${i}`));
    assert.equal(log.keys.filter((k) => k === "Enter").length, lines.length - 1, "số lần Enter = số dòng − 1");
    assert.ok(log.escapes >= 1, "đã đóng danh sách gợi ý bằng Escape");
    assert.equal(log.confirmClicks, 1);
  });
}

for (const [name, query] of [
  ["công tắc lên lịch không ăn", "state=ok&quirk=toggle_fails"],
  ["gõ giờ làm mất ngày", "state=ok&quirk=reset_date"],
]) {
  test(`trình duyệt: ${name} -> mã 4, không bấm xác nhận`, { skip: skipBrowser }, async () => {
    const { log, err } = await runFake(query);
    assert.ok(err, "phải lỗi");
    assert.equal(exitCodeFor(err), 4, err.stack);
    assert.equal(err.maybeScheduled, undefined);
    assert.equal(log.confirmClicks, 0);
  });
}

test("trình duyệt: công tắc tự tắt sau khi điền ngày giờ (nút vẫn hiện) -> mã 4, không bấm", { skip: skipBrowser }, async () => {
  const { log, err } = await runFake("state=ok&quirk=toggle_off_later");
  assert.ok(err, "phải lỗi");
  assert.equal(exitCodeFor(err), 4, err.stack);
  assert.match(err.message, /Công tắc lên lịch đã tắt/);
  assert.equal(log.confirmClicks, 0);
});

test("trình duyệt: hộp thoại lạ hiện ngay sau khi bật lịch -> mã 4 trước khi điền ô ngày", { skip: skipBrowser }, async () => {
  const { log, err } = await runFake("state=ok&dialog=after_toggle");
  assert.ok(err, "phải lỗi");
  assert.equal(exitCodeFor(err), 4, err.stack);
  assert.equal(log.dateInputs, 0, "guard chạy giữa công tắc và ô ngày");
  assert.equal(log.confirmClicks, 0);
});

test("trình duyệt: tải không bao giờ xong, thanh bên có sẵn chữ 'Đã tải lên' -> mã 4 trước khi bấm", { skip: skipBrowser }, async () => {
  const { log, err } = await runFake("state=ok&quirk=never_uploaded", { timeouts: { upload: 1500 } });
  assert.ok(err, "phải lỗi");
  assert.equal(exitCodeFor(err), 4, err.stack);
  assert.match(err.message, /tải video xong/);
  assert.equal(log.confirmClicks, 0);
});

test("trình duyệt: câu báo thành công có sẵn ở thanh bên, bấm xong không có báo mới -> mã 6", { skip: skipBrowser }, async () => {
  const { log, err } = await runFake("state=ok&quirk=stale_toast", { timeouts: { confirm: 1500 } });
  assert.ok(err, "phải lỗi");
  assert.equal(exitCodeFor(err), 6, err.stack);
  assert.equal(err.maybeScheduled, true);
  assert.equal(log.confirmClicks, 1);
});

test("trình duyệt: lỗi ở lần gọi getByText thứ hai sau khi bấm -> mã 6, bấm đúng 1 lần", { skip: skipBrowser }, async () => {
  const doneSrc = labelRegex(LABELS.scheduledDone).source;
  const { log, err } = await runFake("state=ok", {
    patchPage: (page) => {
      const orig = page.getByText.bind(page);
      let n = 0;
      page.getByText = (t, o) => {
        if (t instanceof RegExp && t.source === doneSrc && ++n === 2) throw new Error("lỗi tiêm vào sau khi bấm");
        return orig(t, o);
      };
    },
  });
  assert.ok(err, "phải lỗi");
  assert.equal(exitCodeFor(err), 6, err.stack);
  assert.equal(err.maybeScheduled, true);
  assert.equal(log.confirmClicks, 1);
});

test("trình duyệt: sau khi bấm có trình bắt SIGINT/SIGTERM/SIGHUP, xong thì gỡ; onBeforeClose ném lỗi đồng bộ vẫn thành công", { skip: skipBrowser }, async () => {
  const sigs = ["SIGINT", "SIGTERM", "SIGHUP"];
  const ours = (s) => process.listeners(s).filter((f) => f.name === "tiktokPostClickSignal").length;
  let during;
  let shotLog;
  const { log, err, res } = await runFake("state=ok", {
    // Đọc __log lúc chụp ảnh kết quả (sau khi bấm), vì hook dưới đây ném lỗi đồng bộ.
    patchPage: (page) => {
      const orig = page.screenshot.bind(page);
      page.screenshot = async (o) => { shotLog = await page.evaluate(() => window.__log); return orig(o); };
    },
    getLog: () => shotLog,
    rawOnBeforeClose: () => {
      during = sigs.map(ours);
      // Bộ bắt tín hiệu in JSON maybeScheduled và thoát 6
      const h = process.listeners("SIGTERM").find((f) => f.name === "tiktokPostClickSignal");
      assert.equal(typeof h, "function");
      throw new Error("hook ném lỗi đồng bộ");
    },
  });
  assert.equal(err, undefined, err?.stack);
  assert.equal(res.ok, true);
  assert.equal(log.confirmClicks, 1);
  assert.deepEqual(during, [1, 1, 1], "đang cài trình bắt tín hiệu sau khi bấm");
  assert.deepEqual(sigs.map(ours), [0, 0, 0], "đã gỡ khi xong");
});

test("trình duyệt: lỗi Playwright trước khi bấm (gõ phím hỏng) -> mã 4 kèm ảnh chụp, không phải 1", { skip: skipBrowser }, async () => {
  const { log, err, config } = await runFake("state=ok", {
    patchPage: (page) => { page.keyboard.insertText = async () => { throw new Error("page.keyboard.insertText: Timeout 15000ms exceeded."); }; },
  });
  assert.ok(err, "phải lỗi");
  assert.equal(exitCodeFor(err), 4, err.stack);
  assert.ok(debugFiles(config).some((f) => f.endsWith(".png")));
  assert.equal(log.confirmClicks, 0);
});

test("trình duyệt: tới lúc xác nhận thì giờ hẹn đã quá gần -> mã 4, không bấm", { skip: skipBrowser }, async () => {
  const schedule = new Date(NOW + 25 * 60000).toISOString();
  let calls = 0;
  const { log, err } = await runFake("state=ok", { schedule, clock: () => NOW + (calls++ ? 10 * 60000 : 0) });
  assert.ok(err, "phải lỗi");
  assert.equal(exitCodeFor(err), 4, err.stack);
  assert.match(err.message, /20 phút/);
  assert.equal(log.confirmClicks, 0);
});

test("trình duyệt: đã bấm xác nhận nhưng không thấy báo thành công -> mã 6, maybeScheduled", { skip: skipBrowser }, async () => {
  const { log, err, config } = await runFake("state=ok&quirk=no_success");
  assert.ok(err, "phải lỗi");
  assert.equal(exitCodeFor(err), 6, err.stack);
  assert.equal(err.maybeScheduled, true);
  assert.equal(err.scheduledAt, "2026-12-01T12:30:00.000Z");
  assert.ok(err.screenshot && existsSync(err.screenshot));
  assert.equal(log.confirmClicks, 1, "bấm đúng một lần, không thử lại");
  const j = failureJson(err);
  assert.equal(j.ok, false);
  assert.equal(j.maybeScheduled, true);
  assert.ok(debugFiles(config).some((f) => f.endsWith(".html")));
});

test("trình duyệt: lỗi khi chụp ảnh sau khi đã thấy báo thành công vẫn là thành công (screenshot null)", { skip: skipBrowser }, async () => {
  const { log, err, res } = await runFake("state=ok", {
    patchPage: (page) => { page.screenshot = async () => { throw new Error("hỏng chụp ảnh"); }; },
  });
  assert.equal(err, undefined, err?.stack);
  assert.equal(res.ok, true);
  assert.equal(res.screenshot, null);
  assert.equal(log.confirmClicks, 1);
});

test("trình duyệt: --dry-run làm mọi bước nhưng không bấm xác nhận", { skip: skipBrowser }, async () => {
  const { log, err, res } = await runFake("state=ok", { dryRun: true });
  assert.equal(err, undefined, err?.stack);
  assert.equal(log.fileSize, 1024 * 1024);
  assert.ok(log.schedule);
  assert.equal(log.confirmClicks, 0);
  assert.equal(res.ok, true);
  assert.equal(res.dryRun, true);
  assert.equal(res.reference, null);
  assert.ok(existsSync(res.screenshot));
});

for (const [name, query, account, code] of [
  ["trạng thái đăng nhập -> mã 2", "state=login", "kenh_mau", 2],
  ["tài khoản khác -> mã 3", "state=other_account", "kenh_mau", 3],
  ["đúng trang nhưng tên khác tham số --account -> mã 3", "state=ok&account=kenh_mau", "kenh_khac", 3],
  ["thiếu nút tải lên -> mã 4", "state=no_upload", "kenh_mau", 4],
  ["hộp thoại lạ sau khi tải -> mã 4, không bấm xác nhận", "state=ok&dialog=after_upload", "kenh_mau", 4],
]) {
  test(`trình duyệt: ${name}, có ảnh chụp và HTML`, { skip: skipBrowser }, async () => {
    const { err, log, config } = await runFake(query, { account });
    assert.equal(log.postedNow, false);
    assert.ok(err, "phải lỗi");
    assert.equal(exitCodeFor(err), code, err.stack);
    const files = debugFiles(config);
    assert.ok(files.some((f) => f.endsWith(".png")), "có ảnh chụp");
    assert.ok(files.some((f) => f.endsWith(".html")), "có HTML");
    assert.ok(err.debugDir && files.every((f) => f.startsWith(err.debugDir)));
    if (log) assert.equal(log.confirmClicks, 0);
    assert.notEqual(err.maybeScheduled, true);
    if (process.platform !== "win32") assert.equal(statSync(err.debugDir).mode & 0o777, 0o700);
  });
}

// ---------- tệp kết quả (--result-file): chống đăng đúp sau khi sập ----------

import { readFileSync } from "node:fs";
import { sha256File, writeResultAtomic, readResult, rerunGuard } from "../scripts/lib/result-file.mjs";

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const noLaunch = (n) => async () => { n.count++; throw new Error("không được mở trình duyệt"); };

test("parseUploadArgs: --result-file và --force-rerun chỉ xuất hiện khi được cho", () => {
  const a = parseUploadArgs(["--file", "a.mp4", "--caption-file", "c.txt", "--schedule", SCHEDULE, "--account", "x", "--result-file", "r.json", "--force-rerun"]);
  assert.equal(a.resultFile, "r.json");
  assert.equal(a.forceRerun, true);
  const b = parseUploadArgs(["--file", "a.mp4", "--caption-file", "c.txt", "--schedule", SCHEDULE, "--account", "x"]);
  assert.ok(!("resultFile" in b) && !("forceRerun" in b));
});

test("result-file: sha256File, ghi nguyên tử (.part rồi đổi tên), đọc lại; file hỏng -> null", () => {
  const root = tmp();
  const f = join(root, "v.mp4");
  writeFileSync(f, "abc");
  assert.equal(sha256File(f), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  const r = join(root, "sub", "r.json");
  writeResultAtomic(r, { state: "started" });
  assert.deepEqual(readResult(r), { state: "started" });
  assert.ok(!existsSync(`${r}.part`));
  assert.equal(readResult(join(root, "khong-co.json")), null);
  writeFileSync(r, "{hỏng");
  assert.equal(readResult(r), null);
});

test("rerunGuard: clicking/maybe_scheduled -> mã 6; scheduled -> trả bản ghi; started/failed/dry_run/khác sha -> cho chạy; --force-rerun bỏ qua", () => {
  const rec = (state, sha = "S") => ({ state, sha256: sha });
  assert.equal(rerunGuard(rec("clicking"), "S").action, "maybe");
  assert.equal(rerunGuard(rec("maybe_scheduled"), "S").action, "maybe");
  assert.equal(rerunGuard(rec("scheduled"), "S").action, "scheduled");
  for (const st of ["started", "failed", "dry_run"]) assert.equal(rerunGuard(rec(st), "S").action, "allow", st);
  for (const st of ["clicking", "scheduled", "maybe_scheduled"]) assert.equal(rerunGuard(rec(st, "KHAC"), "S").action, "other_video", st);
  for (const st of ["started", "failed", "dry_run"]) assert.equal(rerunGuard(rec(st, "KHAC"), "S").action, "allow", st);
  assert.equal(rerunGuard(null, "S").action, "allow");
  assert.equal(rerunGuard(rec("clicking"), "S", { forceRerun: true }).action, "allow");
});

for (const [state, code] of [["clicking", 6], ["maybe_scheduled", 6]]) {
  test(`upload: result-file đã có state ${state} cho cùng video -> mã ${code} maybeScheduled, không mở trình duyệt, không ghi đè`, async () => {
    const { root, config } = baseCfg();
    const { file, captionFile } = writeInputs(root);
    const resultFile = join(root, "ketqua.json");
    const old = { state, file, sha256: sha256File(file), scheduledAt: "2026-12-01T12:30:00.000Z" };
    writeFileSync(resultFile, JSON.stringify(old));
    const n = { count: 0 };
    await assert.rejects(
      upload({ config, file, captionFile, account: "kenh_mau", schedule: SCHEDULE, url: FAKE, now: NOW, resultFile, launch: noLaunch(n) }),
      (e) => { assert.equal(e.exitCode, 6); assert.equal(e.maybeScheduled, true); assert.equal(failureJson(e).maybeScheduled, true); assert.equal(e.scheduledAt, old.scheduledAt); return true; },
    );
    assert.equal(n.count, 0);
    assert.deepEqual(readJson(resultFile), old);
  });
}

test("upload: result-file đã có state scheduled cho cùng video -> thoát 0 kèm kết quả đã ghi, không mở trình duyệt", async () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  const resultFile = join(root, "ketqua.json");
  const old = { state: "scheduled", exitCode: 0, file, sha256: sha256File(file), scheduledAt: "2026-12-01T12:30:00.000Z", scheduledLocal: "2026-12-01 19:30", timeZone: "Asia/Ho_Chi_Minh", reference: "Video của bạn đã được lên lịch" };
  writeFileSync(resultFile, JSON.stringify(old));
  const n = { count: 0 };
  const r = await upload({ config, file, captionFile, account: "kenh_mau", schedule: SCHEDULE, url: FAKE, now: NOW, resultFile, launch: noLaunch(n) });
  assert.equal(n.count, 0);
  assert.equal(r.ok, true);
  assert.equal(r.alreadyScheduled, true);
  assert.equal(r.scheduledAt, old.scheduledAt);
  assert.equal(r.scheduledLocal, old.scheduledLocal);
  assert.equal(r.reference, old.reference);
  assert.deepEqual(readJson(resultFile), old);
});

test("upload: --force-rerun vượt qua bản ghi cũ (đi tới bước mở trình duyệt)", async () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  const resultFile = join(root, "ketqua.json");
  writeFileSync(resultFile, JSON.stringify({ state: "clicking", sha256: sha256File(file) }));
  const n = { count: 0 };
  await assert.rejects(upload({ config, file, captionFile, account: "kenh_mau", schedule: SCHEDULE, url: FAKE, now: NOW, resultFile, forceRerun: true, launch: noLaunch(n) }), (e) => exitCodeFor(e) === 1);
  assert.equal(n.count, 1);
  assert.equal(readJson(resultFile).state, "failed");
});

test("upload: ghi được state started TRƯỚC khi mở trình duyệt; thất bại giữa chừng ghi failed kèm exitCode", async () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  const resultFile = join(root, "ketqua.json");
  let seenAtLaunch;
  await assert.rejects(upload({
    config, file, captionFile, account: "kenh_mau", schedule: SCHEDULE, url: FAKE, now: NOW, resultFile,
    launch: async () => { seenAtLaunch = readJson(resultFile); throw new Error("không mở được"); },
  }));
  assert.equal(seenAtLaunch.state, "started");
  assert.equal(seenAtLaunch.file, file);
  assert.equal(seenAtLaunch.sha256, sha256File(file));
  assert.equal(seenAtLaunch.scheduledAt, "2026-12-01T12:30:00.000Z");
  assert.ok(Date.parse(seenAtLaunch.startedAt) > 0);
  const fin = readJson(resultFile);
  assert.equal(fin.state, "failed");
  assert.equal(fin.exitCode, 1);
  assert.ok(fin.message);
  assert.ok(Date.parse(fin.finishedAt) > 0);
});

test("upload: không ghi được state started -> mã 1, không mở trình duyệt", async () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  const n = { count: 0 };
  await assert.rejects(
    upload({ config, file, captionFile, account: "kenh_mau", schedule: SCHEDULE, url: FAKE, now: NOW, resultFile: join(root, "r.json"), launch: noLaunch(n), writeResult: () => { throw new Error("đĩa đầy"); } }),
    (e) => e.exitCode === 1 && /kết quả/.test(e.message),
  );
  assert.equal(n.count, 0);
});

test("upload: lỗi kiểm tra đối số (mã 5) xảy ra trước khi đụng tới result-file", async () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  const resultFile = join(root, "r.json");
  await assert.rejects(upload({ config, file, captionFile, account: "kenh_mau", schedule: new Date(NOW + 5 * 60000).toISOString(), url: FAKE, now: NOW, resultFile, launch: noLaunch({ count: 0 }) }), (e) => e.exitCode === 5);
  assert.ok(!existsSync(resultFile));
});

test("trình duyệt: chạy thật trên trang giả ghi started -> clicking -> scheduled; chạy lại cùng video bị chặn", { skip: skipBrowser }, async () => {
  const states = [];
  const writeResult = (p, o) => { states.push(o.state); writeResultAtomic(p, o); };
  const { res, err, log, resultFile, inputs, config } = await runFake("state=ok&account=kenh_mau", { resultFile: true, uploadOpts: { writeResult } });
  assert.equal(err, undefined, err?.stack);
  assert.equal(log.confirmClicks, 1);
  assert.deepEqual(states, ["started", "clicking", "scheduled"]);
  const fin = readJson(resultFile);
  assert.equal(fin.state, "scheduled");
  assert.equal(fin.exitCode, 0);
  assert.equal(fin.scheduledAt, res.scheduledAt);
  assert.equal(fin.scheduledLocal, res.scheduledLocal);
  assert.equal(fin.timeZone, res.timeZone);
  assert.equal(fin.reference, res.reference);
  assert.equal(fin.sha256, sha256File(inputs.file));
  assert.ok(Date.parse(fin.finishedAt) > 0);
  const again = await upload({ config, file: inputs.file, captionFile: inputs.captionFile, account: "kenh_mau", schedule: SCHEDULE, now: NOW, url: `${FAKE}?state=ok`, resultFile, launch: noLaunch({ count: 0 }) });
  assert.equal(again.alreadyScheduled, true);
});

test("trình duyệt: không ghi được state clicking -> mã 1, KHÔNG bấm lần nào, maybeScheduled false", { skip: skipBrowser }, async () => {
  const writeResult = (p, o) => { if (o.state === "clicking") throw new Error("đĩa đầy"); writeResultAtomic(p, o); };
  const { err, log, resultFile } = await runFake("state=ok&account=kenh_mau", { resultFile: true, uploadOpts: { writeResult } });
  assert.equal(err.exitCode, 1);
  assert.equal(err.maybeScheduled, undefined);
  assert.equal(log.confirmClicks, 0);
  assert.equal(readJson(resultFile).state, "failed");
});

test("trình duyệt: không ghi được kết quả cuối SAU lần bấm -> vẫn trả kết quả thật (scheduled), không thành lỗi", { skip: skipBrowser }, async () => {
  let calls = 0;
  const writeResult = (p, o) => { calls++; if (o.state === "scheduled") throw new Error("đĩa đầy"); writeResultAtomic(p, o); };
  const { err, res, log, resultFile } = await runFake("state=ok&account=kenh_mau", { resultFile: true, uploadOpts: { writeResult } });
  assert.equal(err, undefined);
  assert.equal(res.ok, true);
  assert.equal(log.confirmClicks, 1);
  assert.equal(readJson(resultFile).state, "clicking", "bản ghi còn ở clicking: lần sau vẫn bị chặn (an toàn)");
  assert.ok(calls >= 3);
});

test("trình duyệt: bấm rồi không thấy báo thành công (mã 6) -> ghi maybe_scheduled; chạy lại bị chặn mã 6", { skip: skipBrowser }, async () => {
  const { err, resultFile, inputs, config } = await runFake("state=ok&account=kenh_mau&quirk=no_success", { resultFile: true });
  assert.equal(err.exitCode, 6);
  const fin = readJson(resultFile);
  assert.equal(fin.state, "maybe_scheduled");
  assert.equal(fin.exitCode, 6);
  assert.ok(fin.message);
  await assert.rejects(upload({ config, file: inputs.file, captionFile: inputs.captionFile, account: "kenh_mau", schedule: SCHEDULE, now: NOW, url: `${FAKE}?state=ok`, resultFile, launch: noLaunch({ count: 0 }) }), (e) => e.exitCode === 6 && e.maybeScheduled === true);
});

test("trình duyệt: lỗi trước khi bấm (sai tài khoản, mã 3) -> ghi failed; --dry-run ghi dry_run và không chặn lần chạy thật", { skip: skipBrowser }, async () => {
  const bad = await runFake("state=other_account", { resultFile: true });
  assert.equal(bad.err.exitCode, 3);
  const f = readJson(bad.resultFile);
  assert.equal(f.state, "failed");
  assert.equal(f.exitCode, 3);
  const dry = await runFake("state=ok&account=kenh_mau", { resultFile: true, dryRun: true });
  assert.equal(dry.err, undefined, dry.err?.stack);
  assert.equal(readJson(dry.resultFile).state, "dry_run");
  assert.equal(rerunGuard(readJson(dry.resultFile), sha256File(dry.inputs.file)).action, "allow");
});

test("upload: --dry-run không ghi đè bản ghi đã có state scheduled của cùng video", async () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  const resultFile = join(root, "ketqua.json");
  const old = { state: "scheduled", sha256: sha256File(file), scheduledAt: "2026-12-01T12:30:00.000Z" };
  writeFileSync(resultFile, JSON.stringify(old));
  await assert.rejects(upload({ config, file, captionFile, account: "kenh_mau", schedule: SCHEDULE, url: FAKE, now: NOW, resultFile, dryRun: true, launch: async () => { throw new Error("x"); } }));
  assert.deepEqual(readJson(resultFile), old);
});

test("CLI: --result-file có bản ghi clicking -> thoát 6 maybeScheduled; scheduled -> thoát 0; --force-rerun đi tiếp (không chặn)", () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  const cfgPath = join(root, "config.json");
  writeFileSync(cfgPath, JSON.stringify({ ...config, driveMedia: join(root, "drive-khac"), modelPath: join(root, "m.bin") }));
  const when = new Date(Math.ceil((Date.now() + 2 * 86400000) / 3600000) * 3600000).toISOString().replace(/\.\d+Z$/, "Z");
  const resultFile = join(root, "ketqua.json");
  const run = (...extra) => spawnSync(process.execPath, [UPLOAD_SCRIPT, "--file", file, "--caption-file", captionFile, "--schedule", when, "--account", "kenh_mau", "--url", "file:///khong-ton-tai.html", "--config", cfgPath, "--result-file", resultFile, ...extra], { encoding: "utf8" });
  writeFileSync(resultFile, JSON.stringify({ state: "clicking", sha256: sha256File(file), scheduledAt: when }));
  const a = run();
  assert.equal(a.status, 6, a.stderr);
  assert.equal(JSON.parse(a.stdout).maybeScheduled, true);
  writeFileSync(resultFile, JSON.stringify({ state: "scheduled", sha256: sha256File(file), scheduledAt: when, scheduledLocal: "x", timeZone: "UTC", reference: "r" }));
  const b = run();
  assert.equal(b.status, 0, b.stderr);
  assert.equal(JSON.parse(b.stdout).alreadyScheduled, true);
});

// ---------- vòng sửa 1: an toàn hơn cho bản ghi ----------

function run(inputs, extra = {}) {
  return upload({ config: inputs.config, file: inputs.file, captionFile: inputs.captionFile, account: "kenh_mau", schedule: SCHEDULE, url: FAKE, now: NOW, ...extra });
}
function ctx() {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  return { root, config, file, captionFile, resultFile: join(root, "ketqua.json"), sha: sha256File(file) };
}

test("bản ghi hỏng (không đọc được JSON) -> thoát 1, chưa mở trình duyệt, dặn kiểm tay + --force-rerun", async () => {
  const c = ctx();
  writeFileSync(c.resultFile, "{hỏng");
  const n = { count: 0 };
  await assert.rejects(run(c, { resultFile: c.resultFile, launch: noLaunch(n) }), (e) => exitCodeFor(e) === 1 && /TikTok/.test(e.message) && /--force-rerun/.test(e.message));
  assert.equal(n.count, 0);
  assert.equal(readFileSync(c.resultFile, "utf8"), "{hỏng");
  // có --force-rerun thì đi tiếp và ghi đè
  await assert.rejects(run(c, { resultFile: c.resultFile, forceRerun: true, launch: noLaunch(n) }));
  assert.equal(n.count, 1);
  assert.equal(readJson(c.resultFile).state, "failed");
});

for (const st of ["clicking", "maybe_scheduled", "scheduled"]) {
  test(`bản ghi ${st} của video KHÁC (sha256 khác) -> từ chối mã 1 nêu 8 ký tự đầu hai mã băm; --force-rerun cho đi tiếp`, async () => {
    const c = ctx();
    const old = { state: st, sha256: "abcdef0123456789".repeat(4), scheduledAt: "2026-12-01T12:30:00.000Z" };
    writeFileSync(c.resultFile, JSON.stringify(old));
    const n = { count: 0 };
    await assert.rejects(run(c, { resultFile: c.resultFile, launch: noLaunch(n) }), (e) => exitCodeFor(e) === 1 && e.message.includes("abcdef01") && e.message.includes(c.sha.slice(0, 8)));
    assert.equal(n.count, 0);
    assert.deepEqual(readJson(c.resultFile), old);
    await assert.rejects(run(c, { resultFile: c.resultFile, forceRerun: true, launch: noLaunch(n) }));
    assert.equal(n.count, 1);
  });
}

test("bản ghi không bảo vệ (failed/started/dry_run) của video khác thì được ghi đè", async () => {
  for (const st of ["failed", "started", "dry_run"]) {
    const c = ctx();
    writeFileSync(c.resultFile, JSON.stringify({ state: st, sha256: "khac" }));
    const n = { count: 0 };
    await assert.rejects(run(c, { resultFile: c.resultFile, launch: noLaunch(n) }));
    assert.equal(n.count, 1, st);
    assert.equal(readJson(c.resultFile).sha256, c.sha);
  }
});

test("scheduled lệch giờ hẹn quá 60 s -> mã 5 scheduleMismatch, không ghi đè; lệch trong 60 s thì trả kết quả đã ghi", async () => {
  const c = ctx();
  const old = { state: "scheduled", sha256: c.sha, scheduledAt: "2026-12-01T13:30:00.000Z", scheduledLocal: "x", timeZone: "UTC", reference: "r" };
  writeFileSync(c.resultFile, JSON.stringify(old));
  const n = { count: 0 };
  let err;
  await assert.rejects(run(c, { resultFile: c.resultFile, launch: noLaunch(n) }), (e) => { err = e; return e.exitCode === 5 && e.scheduleMismatch === true; });
  assert.equal(n.count, 0);
  const j = failureJson(err);
  assert.equal(j.ok, false);
  assert.equal(j.exitCode, 5);
  assert.equal(j.scheduleMismatch, true);
  assert.equal(j.recorded, "2026-12-01T13:30:00.000Z");
  assert.equal(j.requested, "2026-12-01T12:30:00.000Z");
  assert.ok(j.message);
  assert.deepEqual(readJson(c.resultFile), old);
  writeFileSync(c.resultFile, JSON.stringify({ ...old, scheduledAt: "2026-12-01T12:30:50.000Z" }));
  const r = await run(c, { resultFile: c.resultFile, launch: noLaunch(n) });
  assert.equal(r.alreadyScheduled, true);
});

test("đã hẹn xong thì kiểm trước khoảng 20 phút: giờ hẹn sát giờ lên sóng vẫn trả kết quả đã ghi; clicking sát giờ vẫn mã 6", async () => {
  const c = ctx();
  const soon = new Date(NOW + 5 * 60000).toISOString();
  writeFileSync(c.resultFile, JSON.stringify({ state: "scheduled", sha256: c.sha, scheduledAt: soon }));
  const r = await run(c, { schedule: soon, resultFile: c.resultFile, launch: noLaunch({ count: 0 }) });
  assert.equal(r.alreadyScheduled, true);
  writeFileSync(c.resultFile, JSON.stringify({ state: "clicking", sha256: c.sha, scheduledAt: soon }));
  await assert.rejects(run(c, { schedule: soon, resultFile: c.resultFile, launch: noLaunch({ count: 0 }) }), (e) => e.exitCode === 6);
  rmSync(c.resultFile);
  await assert.rejects(run(c, { schedule: soon, resultFile: c.resultFile, launch: noLaunch({ count: 0 }) }), (e) => e.exitCode === 5);
});

test("--result-file trùng file video/caption, hoặc file có sẵn không phải bản ghi -> mã 1, không đụng tới", async () => {
  const c = ctx();
  const n = { count: 0 };
  await assert.rejects(run(c, { resultFile: c.file, launch: noLaunch(n) }), (e) => exitCodeFor(e) === 1);
  await assert.rejects(run(c, { resultFile: c.captionFile, launch: noLaunch(n) }), (e) => exitCodeFor(e) === 1);
  assert.equal(readFileSync(c.captionFile, "utf8").includes("canh chua"), true);
  const other = join(c.root, "khac.json");
  writeFileSync(other, JSON.stringify({ ten: "không phải bản ghi" }));
  await assert.rejects(run(c, { resultFile: other, launch: noLaunch(n) }), (e) => exitCodeFor(e) === 1);
  await assert.rejects(run(c, { resultFile: other, forceRerun: true, launch: noLaunch(n) }), (e) => exitCodeFor(e) === 1);
  assert.deepEqual(readJson(other), { ten: "không phải bản ghi" });
  assert.equal(n.count, 0);
});

test("--dry-run trên bản ghi clicking / maybe_scheduled: vẫn chạy, không ghi đè", async () => {
  for (const st of ["clicking", "maybe_scheduled"]) {
    const c = ctx();
    const old = { state: st, sha256: c.sha, scheduledAt: "2026-12-01T12:30:00.000Z" };
    writeFileSync(c.resultFile, JSON.stringify(old));
    const n = { count: 0 };
    await assert.rejects(run(c, { resultFile: c.resultFile, dryRun: true, launch: noLaunch(n) }));
    assert.equal(n.count, 1, st);
    assert.deepEqual(readJson(c.resultFile), old);
  }
});

test("writeResultAtomic: fsync file .part trước khi đổi tên và fsync thư mục sau đó (lỗi EINVAL bị bỏ qua)", () => {
  const root = tmp();
  const calls = [];
  const io = { fsyncSync: (fd) => { calls.push("fsync"); } };
  writeResultAtomic(join(root, "r.json"), { state: "clicking" }, io);
  assert.equal(calls.length, 2);
  const bad = { fsyncSync: (fd) => { const e = new Error("x"); e.code = "EINVAL"; throw e; } };
  writeResultAtomic(join(root, "r2.json"), { state: "clicking" }, bad);
  assert.equal(readJson(join(root, "r2.json")).state, "clicking");
});

// ---------- review vòng 3: khoá chạy, đối chiếu trước khi bấm, sao lưu khi --force-rerun ----------
import { existsSync as exists2 } from "node:fs";

test("khoá chạy <result>.lock: đang có lần chạy khác (khoá còn mới) -> mã 1, chưa mở trình duyệt, không đụng khoá", async () => {
  const c = ctx();
  const lock = `${c.resultFile}.lock`;
  writeFileSync(lock, JSON.stringify({ pid: process.pid, nonce: "lan-khac", at: Date.now() }));
  const n = { count: 0 };
  await assert.rejects(run(c, { resultFile: c.resultFile, launch: noLaunch(n) }), (e) => exitCodeFor(e) === 1 && /lần chạy khác/.test(e.message));
  assert.equal(n.count, 0);
  assert.equal(readJson(lock).nonce, "lan-khac", "không xoá khoá của người khác");
  assert.ok(!exists2(c.resultFile));
});

test("khoá chạy cũ quá 30 phút bị phá; xong (kể cả lỗi) khoá được gỡ", async () => {
  const c = ctx();
  const lock = `${c.resultFile}.lock`;
  writeFileSync(lock, JSON.stringify({ pid: 1, nonce: "cu", at: 0 }));
  const old = new Date(Date.now() - 31 * 60000);
  utimesSync(lock, old, old);
  const n = { count: 0 };
  await assert.rejects(run(c, { resultFile: c.resultFile, launch: noLaunch(n) }));
  assert.equal(n.count, 1, "đã đi tới bước mở trình duyệt");
  assert.ok(!exists2(lock), "khoá được gỡ sau khi chạy");
  await assert.rejects(run(c, { resultFile: c.resultFile, launch: noLaunch(n) }));
  assert.ok(!exists2(lock));
});

test("hai lần chạy cùng lúc cho một clip: lần hai bị chặn ngay, chỉ một lần mở trình duyệt", async () => {
  const c = ctx();
  const n = { count: 0 };
  let second;
  const first = run(c, {
    resultFile: c.resultFile,
    launch: async () => {
      n.count++;
      second = await run(c, { resultFile: c.resultFile, launch: async () => { n.count++; throw new Error("lần hai không được mở"); } }).then(() => "ok", (e) => e);
      throw new Error("dừng lần một");
    },
  });
  await assert.rejects(first, /dừng lần một/);
  assert.equal(n.count, 1);
  assert.equal(exitCodeFor(second), 1);
  assert.match(second.message, /lần chạy khác/);
  assert.ok(!exists2(`${c.resultFile}.lock`));
});

test("--force-rerun không bao giờ huỷ bản ghi bảo vệ của video khác: sao lưu ra <result>.<sha8>.bak và báo đường dẫn", async () => {
  const c = ctx();
  const old = { state: "scheduled", sha256: "abcdef0123456789".repeat(4), scheduledAt: "2026-12-01T12:30:00.000Z", reference: "r" };
  writeFileSync(c.resultFile, JSON.stringify(old));
  const logs = [];
  const n = { count: 0 };
  await assert.rejects(run(c, { resultFile: c.resultFile, forceRerun: true, launch: noLaunch(n), log: (m) => logs.push(m) }));
  const bak = `${c.resultFile}.abcdef01.bak`;
  assert.ok(exists2(bak), "có file sao lưu");
  assert.deepEqual(readJson(bak), old);
  assert.equal(readJson(c.resultFile).sha256, c.sha, "bản ghi mới của video này");
  assert.ok(logs.some((m) => m.includes(bak)), "đường dẫn bản sao lưu được in");
});

test("--force-rerun trên bản ghi hỏng cũng sao lưu nội dung cũ", async () => {
  const c = ctx();
  writeFileSync(c.resultFile, "rác không phải JSON");
  await assert.rejects(run(c, { resultFile: c.resultFile, forceRerun: true, launch: noLaunch({ count: 0 }), log: () => {} }));
  assert.equal(readFileSync(`${c.resultFile}.hong.bak`, "utf8"), "rác không phải JSON");
});

test("trình duyệt: bản ghi bị lần chạy khác thay giữa started và clicking -> mã 6, KHÔNG bấm, không ghi đè bản ghi của họ", { skip: skipBrowser }, async () => {
  const writeResult = (p, o) => {
    writeResultAtomic(p, o);
    if (o.state === "started") writeResultAtomic(p, { ...o, state: "started", runNonce: "lan-khac" }); // lần khác ghi chen vào
  };
  const { err, log, resultFile } = await runFake("state=ok&account=kenh_mau", { resultFile: true, uploadOpts: { writeResult } });
  assert.equal(err.exitCode, 6);
  assert.equal(err.maybeScheduled, true);
  assert.equal(log.confirmClicks, 0);
  assert.equal(readJson(resultFile).runNonce, "lan-khac", "bản ghi của lần khác không bị ghi đè");
});

test("trình duyệt: chạy bình thường vẫn ghi started -> clicking -> scheduled với cùng một runNonce", { skip: skipBrowser }, async () => {
  const seen = [];
  const writeResult = (p, o) => { seen.push([o.state, o.runNonce]); writeResultAtomic(p, o); };
  const { err, log } = await runFake("state=ok&account=kenh_mau", { resultFile: true, uploadOpts: { writeResult } });
  assert.equal(err, undefined, err?.stack);
  assert.equal(log.confirmClicks, 1);
  assert.deepEqual(seen.map((x) => x[0]), ["started", "clicking", "scheduled"]);
  assert.equal(new Set(seen.map((x) => x[1])).size, 1);
  assert.match(seen[0][1], /^[0-9a-f]{16}$/);
});

test("bản ghi scheduled của tài khoản khác với --account -> từ chối mã 1 (không trả 'đã hẹn' cho nhầm kênh); thiếu account trong bản ghi cũ thì cho qua", async () => {
  const c = ctx();
  const rec = { state: "scheduled", sha256: c.sha, scheduledAt: "2026-12-01T12:30:00.000Z", account: "kenh_khac" };
  writeFileSync(c.resultFile, JSON.stringify(rec));
  await assert.rejects(run(c, { resultFile: c.resultFile, launch: noLaunch({ count: 0 }) }), (e) => exitCodeFor(e) === 1 && /kenh_khac/.test(e.message));
  writeFileSync(c.resultFile, JSON.stringify({ ...rec, account: "@KENH_MAU" }));
  assert.equal((await run(c, { resultFile: c.resultFile, launch: noLaunch({ count: 0 }) })).alreadyScheduled, true);
  const { account, ...old } = rec;
  writeFileSync(c.resultFile, JSON.stringify(old));
  assert.equal((await run(c, { resultFile: c.resultFile, launch: noLaunch({ count: 0 }) })).alreadyScheduled, true);
});

test("bản ghi mới ghi kèm account của lần chạy", async () => {
  const c = ctx();
  await assert.rejects(run(c, { resultFile: c.resultFile, launch: noLaunch({ count: 0 }) }));
  assert.equal(readJson(c.resultFile).account, "kenh_mau");
});

test("--result-file nằm trong Drive/CloudStorage hoặc trong driveMedia của cấu hình -> mã 1, không tạo gì", async () => {
  const c = ctx();
  const drive = join(c.root, "CloudStorage", "GoogleDrive-x");
  await assert.rejects(run(c, { resultFile: join(drive, "r.json"), launch: noLaunch({ count: 0 }) }), (e) => exitCodeFor(e) === 1 && /Drive|CloudStorage/.test(e.message));
  assert.ok(!exists2(drive));
  const media = join(c.root, "media-drive");
  await assert.rejects(upload({ config: { ...c.config, driveMedia: media }, file: c.file, captionFile: c.captionFile, account: "kenh_mau", schedule: SCHEDULE, url: FAKE, now: NOW, resultFile: join(media, "x", "r.json"), launch: noLaunch({ count: 0 }) }), (e) => exitCodeFor(e) === 1);
  assert.ok(!exists2(media));
});
