import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chonDuongTiktok, batDau, bam as bamGoc, ketQua as ketQuaGoc, CHROME_UPLOAD_MAX_BYTES } from "../scripts/tiktok-chrome.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, "..", "scripts", "tiktok-chrome.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

const NOW = Date.parse("2026-11-25T10:00:00+07:00");
const SCHEDULE = "2026-12-01T19:30:00+07:00";
const sha = (b) => createHash("sha256").update(b).digest("hex");

/** Dự án giả: gói đăng (clip.mp4 cỡ `bytes`, cover.jpg, caption.txt) + review.json.final khớp. */
function setup({ bytes = 1000, mode = "chrome", maxBytes, review = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), "va-chrome-"));
  roots.push(root);
  const workDir = join(root, "work");
  const out = join(root, "Xuat ra", "Clip 05 - 0912-01_thu");
  const P = join(workDir, "0912-01");
  mkdirSync(out, { recursive: true });
  mkdirSync(P, { recursive: true });
  const clip = Buffer.alloc(bytes, 7);
  const F = join(out, "clip.mp4");
  writeFileSync(F, clip);
  writeFileSync(join(out, "cover.jpg"), "bia");
  writeFileSync(join(out, "caption.txt"), "Ngày 5/90 #a #b #c\n");
  if (review) {
    writeFileSync(join(P, "review.json"), JSON.stringify({ final: { file: F, sha256: sha(clip), cover_sha256: sha("bia"), caption_sha256: sha("Ngày 5/90 #a #b #c\n") } }));
  }
  const config = { workDir, tiktokMode: mode, chromeUploadMaxBytes: maxBytes ?? CHROME_UPLOAD_MAX_BYTES };
  const configPath = join(root, "config.json");
  writeFileSync(configPath, JSON.stringify({ driveMedia: join(root, "media"), workDir, modelPath: "/x", tiktokMode: mode, ...(maxBytes ? { chromeUploadMaxBytes: maxBytes } : {}) }));
  return { root, P, F, out, CAP: join(out, "caption.txt"), R: join(P, "tiktok-ket-qua.json"), config, configPath };
}
const start = (e, extra = {}) => batDau({ file: e.F, captionFile: e.CAP, schedule: SCHEDULE, account: "kenh_ti", resultFile: e.R, project: e.P, config: e.config, now: NOW, ...extra });
// `bam` và `ketQua` mặc định lấy Date.now(). Test phải tất định: mọi lệnh gọi đi qua `NOW` trừ khi
// nói rõ giờ khác. Thiếu chốt này thì test chỉ xanh tới khi đồng hồ thật vượt SCHEDULE rồi đỏ hàng loạt.
const bam = (o) => bamGoc({ now: NOW, ...o });
const ketQua = (o) => ketQuaGoc({ now: NOW, ...o });
const rec = (e) => JSON.parse(readFileSync(e.R, "utf8"));

// ---------- F1: chọn đường theo dung lượng ----------

test("chonDuongTiktok: thu_cong/trinh_duyet giữ nguyên; chrome theo dung lượng, ≤ ngưỡng mới đi Chrome", () => {
  assert.equal(chonDuongTiktok({ mode: "thu_cong", bytes: 1 }).route, "thu_cong");
  assert.equal(chonDuongTiktok({ mode: "trinh_duyet", bytes: 50e6 }).route, "trinh_duyet");
  assert.equal(chonDuongTiktok({ mode: "chrome", bytes: 7_700_000 }).route, "chrome");
  assert.equal(chonDuongTiktok({ mode: "chrome", bytes: 10_000_000 }).route, "chrome");
  const nang = chonDuongTiktok({ mode: "chrome", bytes: 10_000_001 });
  assert.equal(nang.route, "thu_cong");
  assert.equal(nang.nang, true);
  assert.equal(chonDuongTiktok({ mode: "chrome", bytes: 14_600_000 }).route, "thu_cong");
  assert.equal(chonDuongTiktok({ mode: "chrome", bytes: 62e6 }).route, "thu_cong");
  assert.equal(chonDuongTiktok({ mode: "chrome", bytes: 9e6, maxBytes: 8e6 }).route, "thu_cong");
  assert.equal(CHROME_UPLOAD_MAX_BYTES, 10_000_000);
  assert.throws(() => chonDuongTiktok({ mode: "chrome", bytes: -1 }), /dung lượng/);
  assert.throws(() => chonDuongTiktok({ mode: "auto", bytes: 1 }), /tiktokMode/);
});

test("CLI duong: đọc config, in route và dung lượng; không đổi file", () => {
  const nhe = setup({ bytes: 5000, maxBytes: 6000 });
  let r = spawnSync(process.execPath, [SCRIPT, "duong", "--file", nhe.F, "--config", nhe.configPath], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  let j = JSON.parse(r.stdout);
  assert.equal(j.route, "chrome");
  assert.equal(j.bytes, 5000);
  assert.equal(j.maxBytes, 6000);
  const nang = setup({ bytes: 7000, maxBytes: 6000 });
  r = spawnSync(process.execPath, [SCRIPT, "duong", "--file", nang.F, "--config", nang.configPath], { encoding: "utf8" });
  j = JSON.parse(r.stdout);
  assert.equal(j.route, "thu_cong");
  assert.equal(j.nang, true);
  assert.equal(readFileSync(nang.F).length, 7000);
  r = spawnSync(process.execPath, [SCRIPT, "duong", "--file", join(nang.root, "khong-co.mp4"), "--config", nang.configPath], { encoding: "utf8" });
  assert.equal(r.status, 1);
});

// ---------- bat-dau ----------

test("batDau: ghi started (via chrome, runNonce) trước khi mở trình duyệt", () => {
  const e = setup();
  const r = start(e);
  assert.equal(r.exitCode, 0);
  assert.equal(r.ok, true);
  assert.match(r.runNonce, /^[0-9a-f]{16}$/);
  assert.equal(r.scheduledLocal, "2026-12-01 19:30");
  const o = rec(e);
  assert.equal(o.state, "started");
  assert.equal(o.via, "chrome");
  assert.equal(o.runNonce, r.runNonce);
  assert.equal(o.scheduledAt, "2026-12-01T12:30:00.000Z");
  assert.equal(o.account, "kenh_ti");
});

test("batDau: từ chối khi chế độ không phải chrome (1) hay clip nặng hơn ngưỡng (4), chưa ghi bản ghi", () => {
  const e = setup({ mode: "thu_cong" });
  assert.equal(start(e).exitCode, 1);
  const n = setup({ bytes: 2000, maxBytes: 1000 });
  const r = start(n);
  assert.equal(r.exitCode, 4);
  assert.match(r.message, /đăng tay/);
  assert.equal(existsSync(n.R), false);
});

test("batDau: gói khác review.json.final (clip, bìa, caption) hay thiếu review → 3", () => {
  const e = setup();
  writeFileSync(join(e.out, "cover.jpg"), "bia khac");
  let r = start(e);
  assert.equal(r.exitCode, 3);
  assert.match(r.message, /cover\.jpg/);
  const c = setup();
  writeFileSync(c.CAP, "khac #a #b #c");
  assert.equal(start(c).exitCode, 3);
  const k = setup({ review: false });
  assert.equal(start(k).exitCode, 3);
  assert.equal(existsSync(k.R), false);
});

test("batDau: giờ hẹn sai hay ngoài khoảng → 5", () => {
  const e = setup();
  assert.equal(start(e, { schedule: "2026-11-25T10:05:00+07:00" }).exitCode, 5);
  assert.equal(start(e, { schedule: "2026-12-01 19:30" }).exitCode, 5);
  assert.equal(existsSync(e.R), false);
});

test("batDau: bản ghi clicking/maybe_scheduled cùng video → 6, không ghi đè", () => {
  for (const state of ["clicking", "maybe_scheduled"]) {
    const e = setup();
    const r0 = start(e);
    writeFileSync(e.R, JSON.stringify({ ...rec(e), state }));
    const r = start(e);
    assert.equal(r.exitCode, 6);
    assert.equal(r.maybeScheduled, true);
    assert.equal(rec(e).state, state);
    assert.equal(rec(e).runNonce, r0.runNonce);
  }
});

test("batDau: đã scheduled cùng giờ → 7 alreadyScheduled kèm posted; khác giờ → 5; khác tài khoản → 1", () => {
  const e = setup();
  const r0 = start(e);
  bam({ resultFile: e.R, runNonce: r0.runNonce });
  ketQua({ resultFile: e.R, runNonce: r0.runNonce, state: "scheduled", gioDocLai: "2026-12-01 19:30", captionKhop: true });
  const r = start(e);
  assert.equal(r.exitCode, 7);
  assert.equal(r.alreadyScheduled, true);
  assert.deepEqual(r.posted, { scheduledAt: "2026-12-01T19:30:00+07:00", url: "", manual: false, via: "chrome" });
  const m = start(e, { schedule: "2026-12-01T20:30:00+07:00" });
  assert.equal(m.exitCode, 5);
  assert.equal(m.scheduleMismatch, true);
  assert.equal(start(e, { account: "kenh_khac" }).exitCode, 1);
  assert.equal(rec(e).state, "scheduled");
});

test("batDau: bản ghi đang bảo vệ video khác → 1; bản ghi hỏng → 1; --force-rerun sao lưu rồi bắt đầu lại", () => {
  const e = setup();
  writeFileSync(e.R, JSON.stringify({ state: "clicking", sha256: "0".repeat(64), scheduledAt: "x" }));
  assert.equal(start(e).exitCode, 1);
  writeFileSync(e.R, "{hỏng");
  assert.equal(start(e).exitCode, 1);
  const r = start(e, { forceRerun: true });
  assert.equal(r.exitCode, 0);
  assert.ok(r.resultBackup.endsWith(".hong.bak"));
  assert.equal(readFileSync(r.resultBackup, "utf8"), "{hỏng");
  writeFileSync(e.R, JSON.stringify({ ...rec(e), state: "maybe_scheduled" }));
  const r2 = start(e, { forceRerun: true });
  assert.equal(r2.exitCode, 0);
  assert.ok(existsSync(r2.resultBackup));
  assert.equal(rec(e).state, "started");
});

test("batDau: file có sẵn không phải bản ghi, hay bản ghi nằm trong Drive → 1", () => {
  const e = setup();
  writeFileSync(e.R, JSON.stringify({ hello: 1 }));
  assert.equal(start(e, { forceRerun: true }).exitCode, 1);
  const d = setup();
  const inDrive = join(d.root, "Library", "CloudStorage", "GoogleDrive-x", "r.json");
  assert.equal(start(d, { resultFile: inDrive }).exitCode, 1);
});

// ---------- bam (ngay trước lần bấm "Lên lịch") ----------

test("bam: chỉ cho bấm khi bản ghi vẫn là started của chính lần chạy; ghi clicking", () => {
  const e = setup();
  const r0 = start(e);
  const sai = bam({ resultFile: e.R, runNonce: "deadbeefdeadbeef" });
  assert.equal(sai.exitCode, 6);
  assert.equal(rec(e).state, "started");
  const ok = bam({ resultFile: e.R, runNonce: r0.runNonce });
  assert.equal(ok.exitCode, 0);
  assert.equal(rec(e).state, "clicking");
  assert.ok(rec(e).clickingAt);
  assert.equal(bam({ resultFile: e.R, runNonce: r0.runNonce }).exitCode, 6, "bấm lần hai bị chặn");
});

test("bam: lần chạy khác đã ghi đè (nonce khác) → 6, không bấm", () => {
  const e = setup();
  const a = start(e);
  assert.equal(start(e, { now: NOW + 31 * 60000 }).exitCode, 0, "started cũ quá 30 phút: lần sau được ghi đè");
  assert.equal(bam({ resultFile: e.R, runNonce: a.runNonce }).exitCode, 6);
});

// ---------- ket-qua ----------

test("ketQua scheduled: giờ đọc lại đúng GMT+7 và caption khớp → 0, in posted", () => {
  const e = setup();
  const r0 = start(e);
  bam({ resultFile: e.R, runNonce: r0.runNonce });
  const r = ketQua({ resultFile: e.R, runNonce: r0.runNonce, state: "scheduled", gioDocLai: "2026-12-01 19:30", captionKhop: true });
  assert.equal(r.exitCode, 0);
  assert.deepEqual(r.posted, { scheduledAt: "2026-12-01T19:30:00+07:00", url: "", manual: false, via: "chrome" });
  const o = rec(e);
  assert.equal(o.state, "scheduled");
  assert.equal(o.scheduledLocal, "2026-12-01 19:30");
  assert.equal(o.timeZone, "Asia/Ho_Chi_Minh");
  assert.ok(o.finishedAt);
});

test("ketQua sau lần bấm: giờ đọc lại lệch, caption không khớp, hay failed → maybe_scheduled, 6", () => {
  const cases = [
    { state: "scheduled", gioDocLai: "2026-12-01 20:30", captionKhop: true },
    { state: "scheduled", gioDocLai: "2026-12-01 19:30", captionKhop: false },
    { state: "scheduled" },
    { state: "failed", message: "trang treo" },
    { state: "maybe_scheduled" },
  ];
  for (const c of cases) {
    const e = setup();
    const r0 = start(e);
    bam({ resultFile: e.R, runNonce: r0.runNonce });
    const r = ketQua({ resultFile: e.R, runNonce: r0.runNonce, ...c });
    assert.equal(r.exitCode, 6, JSON.stringify(c));
    assert.equal(r.maybeScheduled, true);
    assert.equal(rec(e).state, "maybe_scheduled");
  }
});

test("ketQua trước lần bấm: failed → 4 (chưa đăng gì); scheduled khi chưa ghi clicking → maybe_scheduled, 6", () => {
  const e = setup();
  const r0 = start(e);
  const r = ketQua({ resultFile: e.R, runNonce: r0.runNonce, state: "failed", message: "không thấy nút tải lên" });
  assert.equal(r.exitCode, 4);
  assert.equal(rec(e).state, "failed");
  assert.equal(rec(e).message, "không thấy nút tải lên");
  const f = setup();
  const s0 = start(f);
  const s = ketQua({ resultFile: f.R, runNonce: s0.runNonce, state: "scheduled", gioDocLai: "2026-12-01 19:30", captionKhop: true });
  assert.equal(s.exitCode, 6);
  assert.equal(rec(f).state, "maybe_scheduled");
});

test("ketQua: nonce khác hay bản ghi đã kết thúc → 6, không ghi", () => {
  const e = setup();
  const r0 = start(e);
  bam({ resultFile: e.R, runNonce: r0.runNonce });
  ketQua({ resultFile: e.R, runNonce: r0.runNonce, state: "scheduled", gioDocLai: "2026-12-01 19:30", captionKhop: true });
  const before = readFileSync(e.R, "utf8");
  assert.equal(ketQua({ resultFile: e.R, runNonce: r0.runNonce, state: "failed" }).exitCode, 6);
  assert.equal(ketQua({ resultFile: e.R, runNonce: "x", state: "scheduled" }).exitCode, 6);
  assert.equal(readFileSync(e.R, "utf8"), before);
  assert.equal(ketQua({ resultFile: e.R, runNonce: r0.runNonce, state: "done" }).exitCode, 1);
});

test("CLI: bat-dau → bam → ket-qua chạy hết đường, mã thoát theo bảng", () => {
  const e = setup();
  const sched = new Date(Date.now() + 2 * 86400000);
  sched.setUTCSeconds(0, 0);
  const vn = new Date(sched.getTime() + 7 * 3600000).toISOString().slice(0, 16);
  const iso = `${vn}:00+07:00`;
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a, "--config", e.configPath], { encoding: "utf8" });
  let r = run("bat-dau", "--file", e.F, "--caption-file", e.CAP, "--schedule", iso, "--account", "kenh_ti", "--result-file", e.R, "--project", e.P);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const nonce = JSON.parse(r.stdout).runNonce;
  r = run("bam", "--result-file", e.R, "--run-nonce", nonce);
  assert.equal(r.status, 0, r.stdout);
  r = run("ket-qua", "--result-file", e.R, "--run-nonce", nonce, "--state", "scheduled", "--gio-doc-lai", vn.replace("T", " "), "--caption-khop");
  assert.equal(r.status, 0, r.stdout);
  assert.equal(JSON.parse(r.stdout).posted.via, "chrome");
  r = run("bat-dau", "--file", e.F, "--caption-file", e.CAP, "--schedule", iso, "--account", "kenh_ti", "--result-file", e.R, "--project", e.P);
  assert.equal(r.status, 7);
  r = run("lam-gi");
  assert.equal(r.status, 1);
  assert.ok(readdirSync(e.P).includes("tiktok-ket-qua.json"));
});

// ---------- Fix round 1 ----------

test("M-1 batDau: started của lần chạy khác còn mới (< 30 phút) → 1, không ghi đè; cũ hơn 30 phút hay --force-rerun → được", () => {
  const e = setup();
  const a = start(e);
  const b = start(e, { now: NOW + 10 * 60000 });
  assert.equal(b.exitCode, 1);
  assert.match(b.message, /lần chạy khác/);
  assert.equal(rec(e).runNonce, a.runNonce);
  const c = start(e, { now: NOW + 31 * 60000 });
  assert.equal(c.exitCode, 0);
  assert.notEqual(rec(e).runNonce, a.runNonce);
  const d = start(e, { now: NOW + 32 * 60000, forceRerun: true });
  assert.equal(d.exitCode, 0);
  assert.equal(rec(e).runNonce, d.runNonce);
});

test("M-3 bam: giờ hẹn đã qua hay còn dưới 15 phút → 5; gói đổi sau bat-dau → 3; cả hai không ghi clicking", () => {
  const e = setup();
  const r0 = start(e);
  const T = Date.parse(SCHEDULE);
  const qua = bam({ resultFile: e.R, runNonce: r0.runNonce, now: T + 60000 });
  assert.equal(qua.exitCode, 5);
  assert.equal(bam({ resultFile: e.R, runNonce: r0.runNonce, now: T - 14 * 60000 }).exitCode, 5);
  assert.equal(rec(e).state, "started");
  for (const ten of ["clip.mp4", "cover.jpg", "caption.txt"]) {
    const f = setup();
    const s0 = start(f);
    writeFileSync(join(f.out, ten), "doi sau bat-dau");
    const r = bam({ resultFile: f.R, runNonce: s0.runNonce, now: NOW + 60000 });
    assert.equal(r.exitCode, 3, ten);
    assert.equal(rec(f).state, "started");
    assert.equal(ketQua({ resultFile: f.R, runNonce: s0.runNonce, state: "failed", message: r.message }).exitCode, 4);
  }
  const ok = setup();
  const o0 = start(ok);
  assert.equal(bam({ resultFile: ok.R, runNonce: o0.runNonce, now: T - 16 * 60000 }).exitCode, 0);
});

test("M-7 duong: chế độ thu_cong/trinh_duyet không cần file (ghi_lich chạy được khi file vắng); chrome thiếu file → 1", () => {
  for (const mode of ["thu_cong", "trinh_duyet"]) {
    const e = setup({ mode });
    const r = spawnSync(process.execPath, [SCRIPT, "duong", "--file", join(e.root, "da-doi-ten.mp4"), "--config", e.configPath], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout);
    assert.equal(JSON.parse(r.stdout).route, mode);
  }
  const c = setup();
  const r = spawnSync(process.execPath, [SCRIPT, "duong", "--file", join(c.root, "khong.mp4"), "--config", c.configPath], { encoding: "utf8" });
  assert.equal(r.status, 1);
});

test("M-8 ngưỡng null/sai báo lỗi ở cả chonDuongTiktok và batDau; mô tả dung lượng không bao giờ bằng ngưỡng", () => {
  assert.throws(() => chonDuongTiktok({ mode: "chrome", bytes: 1, maxBytes: null }), /chromeUploadMaxBytes/);
  assert.throws(() => chonDuongTiktok({ mode: "chrome", bytes: 1, maxBytes: 0 }), /chromeUploadMaxBytes/);
  const e = setup();
  assert.equal(start(e, { config: { ...e.config, chromeUploadMaxBytes: null } }).exitCode, 1);
  const n = chonDuongTiktok({ mode: "chrome", bytes: 14_600_000 });
  assert.equal(n.mb, "14,6");
  assert.equal(n.nguong_mb, "10");
  assert.equal(chonDuongTiktok({ mode: "chrome", bytes: 10_000_001 }).mb, "10,000001");
  assert.equal(chonDuongTiktok({ mode: "chrome", bytes: 10_050_000 }).mb, "10,05");
  assert.equal(chonDuongTiktok({ mode: "chrome", bytes: 11_500_000, maxBytes: 8_500_000 }).nguong_mb, "8,5");
});
