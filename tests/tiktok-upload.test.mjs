import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, truncateSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  upload, parseUploadArgs, checkSchedule, exitCodeFor, resolveProfileDir, randomPauseMs, TikTokError,
} from "../scripts/tiktok-upload.mjs";
import { tiktokLogin, parseLoginArgs } from "../scripts/tiktok-login.mjs";
import {
  LABELS, labelRegex, sameAccount, wallClock, LOGIN_URL, UPLOAD_URL,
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
});

test("checkSchedule: 5 phút nữa, quá 10 ngày, quá khứ, thiếu múi giờ, sai cú pháp -> từ chối", () => {
  for (const s of [
    new Date(NOW + 5 * 60000).toISOString(),
    new Date(NOW + 19 * 60000).toISOString(),
    new Date(NOW + 10 * 86400000 + 60000).toISOString(),
    new Date(NOW - 3600000).toISOString(),
    "2026-12-01T19:30:00",
    "2026-12-01 19:30",
    "mai 19h30",
    "",
    undefined,
  ]) {
    const r = checkSchedule(s, NOW);
    assert.equal(r.ok, false, String(s));
    assert.ok(r.reason, String(s));
  }
});

test("parseUploadArgs: đủ đối số", () => {
  const a = parseUploadArgs(["--file", "a.mp4", "--caption-file", "c.txt", "--schedule", SCHEDULE, "--account", "@ti_u40", "--dry-run", "--url", "file:///x.html", "--config", "cfg.json"]);
  assert.deepEqual(a, { file: "a.mp4", captionFile: "c.txt", schedule: SCHEDULE, account: "@ti_u40", dryRun: true, url: "file:///x.html", config: "cfg.json" });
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
  assert.equal(exitCodeFor(new Error("khác")), 1);
  assert.equal(exitCodeFor(Object.assign(new Error("lạ"), { exitCode: 9 })), 1);
  assert.equal(exitCodeFor("chuỗi"), 1);
});

test("labelRegex: khớp cả tiếng Việt lẫn tiếng Anh, không phân biệt hoa thường, đúng nguyên cụm", () => {
  const re = labelRegex(LABELS.selectVideo);
  assert.ok(re.test("Chọn video"));
  assert.ok(re.test("  select VIDEO "));
  assert.ok(!re.test("Chọn video khác ngay"));
  const loose = labelRegex(LABELS.scheduledDone, { exact: false });
  assert.ok(loose.test("Video của bạn đã được lên lịch"));
  assert.ok(loose.test("Your video has been scheduled"));
  assert.ok(labelRegex(["a.b"]).test("a.b") && !labelRegex(["a.b"]).test("axb"), "ký tự đặc biệt được thoát");
  for (const k of ["login", "account", "selectVideo", "uploaded", "caption", "scheduleToggle", "date", "time", "confirm", "scheduledDone"]) {
    assert.ok(Array.isArray(LABELS[k]) && LABELS[k].length >= 2, `LABELS.${k} cần cả hai thứ tiếng`);
  }
});

test("sameAccount: bỏ @, khoảng trắng, hoa thường; không khớp một phần", () => {
  assert.ok(sameAccount("@ti_u40", "ti_u40"));
  assert.ok(sameAccount("  @TI_U40\n", "@ti_u40"));
  assert.ok(sameAccount("TikTok Studio @ti_u40", "ti_u40"));
  assert.ok(!sameAccount("@ti_u40x", "ti_u40"));
  assert.ok(!sameAccount("@tai_khoan_khac", "ti_u40"));
  assert.ok(!sameAccount("", "ti_u40"));
  assert.ok(!sameAccount(null, "ti_u40"));
});

test("wallClock: đổi giờ hẹn sang ngày/giờ theo múi giờ của trình duyệt", () => {
  assert.deepEqual(wallClock(new Date(SCHEDULE), "Asia/Ho_Chi_Minh"), { date: "2026-12-01", time: "19:30" });
  assert.deepEqual(wallClock(new Date(SCHEDULE), "UTC"), { date: "2026-12-01", time: "12:30" });
  assert.deepEqual(wallClock(new Date("2026-12-01T00:05:00+07:00"), "UTC"), { date: "2026-11-30", time: "17:05" });
});

test("resolveProfileDir: mặc định ~/VideoAgent/browser-profile, tự mở rộng ~", () => {
  assert.equal(resolveProfileDir({}), join(homedir(), "VideoAgent", "browser-profile"));
  assert.equal(resolveProfileDir({ profileDir: "~/x/y" }), join(homedir(), "x", "y"));
  assert.equal(resolveProfileDir({ profileDir: "/abs/p" }), "/abs/p");
});

test("UPLOAD_URL và LOGIN_URL là trang TikTok, khác nhau", () => {
  assert.match(UPLOAD_URL, /^https:\/\/www\.tiktok\.com\//);
  assert.match(LOGIN_URL, /^https:\/\/www\.tiktok\.com\/login/);
});

function baseCfg() {
  const root = tmp();
  return { root, config: { workDir: join(root, "work"), profileDir: join(root, "profile") } };
}

function writeInputs(root, { mb = 1, name = "2612-01.mp4", caption = "Ai mà nghe một thằng U40 khóc? #U40 #bảohiểm" } = {}) {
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
    upload({ config, file, captionFile, account: "ti_u40", schedule: new Date(NOW + 5 * 60000).toISOString(), url: FAKE, now: NOW, launch: async () => { launched++; throw new Error("không được mở"); } }),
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

test("CLI: giờ hẹn 5 phút nữa thoát mã 5, in JSON ok:false", () => {
  const { root, config } = baseCfg();
  const { file, captionFile } = writeInputs(root);
  const cfgPath = join(root, "config.json");
  writeFileSync(cfgPath, JSON.stringify({ ...config, driveMedia: root, modelPath: join(root, "m.bin") }));
  const r = spawnSync(process.execPath, [UPLOAD_SCRIPT, "--file", file, "--caption-file", captionFile, "--schedule", new Date(Date.now() + 5 * 60000).toISOString(), "--account", "ti_u40", "--url", FAKE, "--config", cfgPath], { encoding: "utf8" });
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
const FAST = { state: 4000, upload: 15000, step: 4000 };

async function runFake(query, extra = {}) {
  const { root, config } = baseCfg();
  const inputs = writeInputs(root, extra.inputs);
  let log;
  let err;
  let res;
  try {
    res = await upload({
      config, file: inputs.file, captionFile: inputs.captionFile, account: extra.account ?? "ti_u40",
      schedule: SCHEDULE, now: NOW, url: `${FAKE}?${query}`, dryRun: extra.dryRun ?? false,
      launch: testLaunch, pause: async () => {}, timeouts: FAST,
      onBeforeClose: async (page) => { log = await page.evaluate(() => window.__log).catch(() => null); },
    });
  } catch (e) { err = e; }
  return { root, config, inputs, log, err, res };
}

function debugFiles(config) {
  const base = join(config.workDir, "_tiktok_debug");
  if (!existsSync(base)) return [];
  return readdirSync(base).flatMap((d) => readdirSync(join(base, d)).map((f) => join(base, d, f)));
}

test("trình duyệt: tải file 30 MB giả lập, caption có dấu và hashtag, đặt giờ hẹn, bấm xác nhận đúng 1 lần", { skip: skipBrowser }, async () => {
  const { log, err, res, inputs, config } = await runFake("state=ok&account=ti_u40", { inputs: { mb: 30, name: "2612-01_ban-cuoi.mp4" } });
  assert.equal(err, undefined, err?.stack);
  assert.equal(log.fileName, "2612-01_ban-cuoi.mp4");
  assert.equal(log.fileSize, 30 * 1024 * 1024);
  assert.equal(log.caption.normalize("NFC").trim(), inputs.caption);
  assert.equal(log.scheduleEnabled, true);
  const wc = wallClock(new Date(SCHEDULE), Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.equal(log.schedule, `${wc.date} ${wc.time}`);
  assert.equal(log.confirmClicks, 1);
  assert.equal(res.ok, true);
  assert.equal(res.scheduledAt, "2026-12-01T12:30:00.000Z");
  assert.match(res.reference, /lên lịch/);
  assert.ok(existsSync(res.screenshot), "có ảnh chụp kết quả");
  assert.ok(res.screenshot.startsWith(config.workDir));
  assert.deepEqual(debugFiles(config), [], "thành công thì không có thư mục debug");
  const lo = launchedOpts.at(-1);
  assert.equal(lo.dir, config.profileDir);
  assert.deepEqual(lo.opts, { channel: "chrome", headless: false, viewport: null });
});

test("trình duyệt: giao diện tiếng Anh cũng nhận ra", { skip: skipBrowser }, async () => {
  const { log, err, res } = await runFake("state=ok&lang=en&account=ti_u40");
  assert.equal(err, undefined, err?.stack);
  assert.equal(log.confirmClicks, 1);
  assert.match(res.reference, /scheduled/);
});

test("trình duyệt: caption nhiều dòng giữ xuống dòng", { skip: skipBrowser }, async () => {
  const caption = "Dòng một có dấu: ướt át, ở đâu?\nDòng hai #U40 #tâmsự";
  const { log, err } = await runFake("state=ok", { inputs: { caption } });
  assert.equal(err, undefined, err?.stack);
  assert.equal(log.caption.normalize("NFC").replace(/\n+$/, ""), caption);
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
  ["trạng thái đăng nhập -> mã 2", "state=login", "ti_u40", 2],
  ["tài khoản khác -> mã 3", "state=other_account", "ti_u40", 3],
  ["đúng trang nhưng tên khác tham số --account -> mã 3", "state=ok&account=ti_u40", "kenh_khac", 3],
  ["thiếu nút tải lên -> mã 4", "state=no_upload", "ti_u40", 4],
  ["hộp thoại lạ sau khi tải -> mã 4, không bấm xác nhận", "state=ok&dialog=after_upload", "ti_u40", 4],
]) {
  test(`trình duyệt: ${name}, có ảnh chụp và HTML`, { skip: skipBrowser }, async () => {
    const { err, log, config } = await runFake(query, { account });
    assert.ok(err, "phải lỗi");
    assert.equal(exitCodeFor(err), code, err.stack);
    const files = debugFiles(config);
    assert.ok(files.some((f) => f.endsWith(".png")), "có ảnh chụp");
    assert.ok(files.some((f) => f.endsWith(".html")), "có HTML");
    assert.ok(err.debugDir && files.every((f) => f.startsWith(err.debugDir)));
    if (log) assert.equal(log.confirmClicks, 0);
  });
}
