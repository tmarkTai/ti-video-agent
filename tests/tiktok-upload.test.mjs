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

function writeInputs(root, { mb = 1, name = "2612-01.mp4", caption = "Nồi canh chua này nấu sao cho ngon? #nauan #congthuc" } = {}) {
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
      launch, pause: async () => {}, timeouts: { ...FAST, ...extra.timeouts },
      // rawOnBeforeClose: hook truyền thẳng (có thể ném lỗi đồng bộ); khi đó __log được đọc ở patchPage.
      onBeforeClose: extra.rawOnBeforeClose ?? (async (page) => { log = await page.evaluate(() => window.__log).catch(() => null); }),
    });
  } catch (e) { err = e; }
  if (extra.getLog) log = extra.getLog();
  assert.ok(log, "phải đọc được window.__log của trang giả");
  assert.equal(log.postedNow, false, "không bao giờ bấm nút Đăng/Post (đăng ngay)");
  assert.equal(log.suggestionPicked, 0, "không bao giờ chọn nhầm gợi ý hashtag");
  return { root, config, inputs, log, err, res };
}

function debugFiles(config) {
  const base = join(config.workDir, "_tiktok_debug");
  if (!existsSync(base)) return [];
  return readdirSync(base).flatMap((d) => readdirSync(join(base, d)).map((f) => join(base, d, f)));
}

test("trình duyệt: tải file 30 MB giả lập, caption có dấu và hashtag, đặt giờ hẹn, bấm xác nhận đúng 1 lần", { skip: skipBrowser }, async () => {
  const { log, err, res, inputs, config } = await runFake("state=ok&account=kenh_mau", { inputs: { mb: 30, name: "2612-01_ban-cuoi.mp4" } });
  assert.equal(err, undefined, err?.stack);
  assert.equal(log.fileName, "2612-01_ban-cuoi.mp4");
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
