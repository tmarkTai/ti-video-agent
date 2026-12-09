import test from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../scripts/lib/config.mjs";

test("loadConfig áp mặc định và mở rộng ~", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, JSON.stringify({ driveMedia: "~/media", workDir: "~/work", modelPath: "~/m.bin", sheetId: "x" }));
  const c = loadConfig(p);
  assert.equal(c.driveMedia, join(homedir(), "media"));
  assert.equal(c.workDir, join(homedir(), "work"));
  assert.equal(c.postTimeTiktok, "20:00");
  assert.equal(c.postTimeFacebook, "12:00");
  assert.equal(c.tiktokMode, "thu_cong");
  assert.equal(c.channelHashtag, "");
  assert.deepEqual(c.postDays, [1, 2, 3, 4, 5]);
  assert.equal(c.fbDelayDays, 1);
  assert.equal(c.maxUploadsPerRun, 3);
  assert.deepEqual(c.bannedTerms, []);
  assert.deepEqual(c.holidays, []);
  assert.equal(c.phase, "an_danh");
});

test("loadConfig ghi đè mặc định bằng giá trị trong file", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, JSON.stringify({ phase: "lo_dien", postTime: "21:15" }));
  const c = loadConfig(p);
  assert.equal(c.phase, "lo_dien");
  assert.equal(c.postTimeTiktok, "21:15");
  assert.equal(c.postTimeFacebook, "21:15");
});

test("loadConfig báo lỗi tiếng Việt khi thiếu file", () => {
  assert.throws(() => loadConfig("/khong/ton/tai/config.json"), /Không tìm thấy file cấu hình/);
});

test("loadConfig: mảng mặc định không dùng chung giữa các lần gọi", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, "{}");
  const a = loadConfig(p);
  a.postDays.push(6); a.bannedTerms.push("x"); a.holidays.push("2026-01-01");
  const b = loadConfig(p);
  assert.deepEqual(b.postDays, [1, 2, 3, 4, 5]);
  assert.deepEqual(b.bannedTerms, []);
  assert.deepEqual(b.holidays, []);
});

test("loadConfig: phase không hợp lệ báo lỗi, null bị bỏ qua", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, JSON.stringify({ phase: "abc" }));
  assert.throws(() => loadConfig(p), /phase/);
  writeFileSync(p, JSON.stringify({ phase: null, postTime: null, bannedTerms: null }));
  const c = loadConfig(p);
  assert.equal(c.phase, "an_danh");
  assert.equal(c.postTimeTiktok, "20:00");
  assert.equal(c.postTimeFacebook, "12:00");
  assert.deepEqual(c.bannedTerms, []);
});

test("config: profileDir mặc định ~/VideoAgent/browser-profile và mở rộng ~", async () => {
  const { loadConfig } = await import("../scripts/lib/config.mjs");
  const { homedir } = await import("node:os");
  const { makeEnv } = await import("./helpers.mjs");
  const { writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const env = makeEnv();
  assert.equal(loadConfig(env.configPath).profileDir, join(homedir(), "VideoAgent", "browser-profile"));
  const p = join(env.root, "c3.json");
  writeFileSync(p, JSON.stringify({ driveMedia: "/x", workDir: "/y", modelPath: "/z", profileDir: "~/prof" }));
  assert.equal(loadConfig(p).profileDir, join(homedir(), "prof"));
});

test("loadConfig: telegram.tokenFile mở rộng ~; thiếu telegram thì không có khoá", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, JSON.stringify({ telegram: { chatId: "123", tokenFile: "~/x/telegram.env" } }));
  const c = loadConfig(p);
  assert.equal(c.telegram.chatId, "123");
  assert.equal(c.telegram.tokenFile, join(homedir(), "x", "telegram.env"));
  writeFileSync(p, "{}");
  assert.equal(loadConfig(p).telegram, undefined);
});

test("loadConfig: giờ đăng riêng cho TikTok và Facebook, postTime chỉ là dự phòng", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, JSON.stringify({ postTime: "18:00", postTimeFacebook: "09:30" }));
  const c = loadConfig(p);
  assert.equal(c.postTimeTiktok, "18:00");
  assert.equal(c.postTimeFacebook, "09:30");
});

test("loadConfig: giờ đăng sai định dạng báo lỗi", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  for (const k of ["postTime", "postTimeTiktok", "postTimeFacebook"]) {
    writeFileSync(p, JSON.stringify({ [k]: "8h" }));
    assert.throws(() => loadConfig(p), new RegExp(k));
  }
});

test("loadConfig: tiktokMode hợp lệ hoặc báo lỗi tiếng Việt", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, JSON.stringify({ tiktokMode: "trinh_duyet", channelHashtag: "#abc" }));
  const c = loadConfig(p);
  assert.equal(c.tiktokMode, "trinh_duyet");
  assert.equal(c.channelHashtag, "#abc");
  writeFileSync(p, JSON.stringify({ tiktokMode: "auto" }));
  assert.throws(() => loadConfig(p), /tiktokMode không hợp lệ/);
});

test("loadConfig: kiểm tra fbDelayDays, postDays, maxUploadsPerRun", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  const bad = [
    [{ fbDelayDays: 8 }, /fbDelayDays/], [{ fbDelayDays: -1 }, /fbDelayDays/], [{ fbDelayDays: 1.5 }, /fbDelayDays/], [{ fbDelayDays: "1" }, /fbDelayDays/],
    [{ postDays: [7] }, /postDays/], [{ postDays: "1,2" }, /postDays/], [{ postDays: [1.5] }, /postDays/], [{ postDays: [-1] }, /postDays/],
    [{ maxUploadsPerRun: 0 }, /maxUploadsPerRun/], [{ maxUploadsPerRun: 11 }, /maxUploadsPerRun/], [{ maxUploadsPerRun: 2.5 }, /maxUploadsPerRun/],
  ];
  for (const [o, re] of bad) {
    writeFileSync(p, JSON.stringify(o));
    assert.throws(() => loadConfig(p), re, JSON.stringify(o));
  }
  writeFileSync(p, JSON.stringify({ fbDelayDays: 0, postDays: [0, 6], maxUploadsPerRun: 10 }));
  const c = loadConfig(p);
  assert.equal(c.fbDelayDays, 0);
  assert.deepEqual(c.postDays, [0, 6]);
  assert.equal(c.maxUploadsPerRun, 10);
});

test("loadConfig: giờ không thể có như 25:99 bị từ chối", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  for (const v of ["25:99", "24:00", "12:60"]) {
    writeFileSync(p, JSON.stringify({ postTimeTiktok: v }));
    assert.throws(() => loadConfig(p), /postTimeTiktok/, v);
  }
  writeFileSync(p, JSON.stringify({ postTimeTiktok: "23:59", postTimeFacebook: "00:00" }));
  assert.equal(loadConfig(p).postTimeTiktok, "23:59");
});

test("loadConfig: repoPath tuỳ chọn, mở rộng ~", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, JSON.stringify({ repoPath: "~/VideoAgent/repo" }));
  assert.equal(loadConfig(p).repoPath, join(homedir(), "VideoAgent", "repo"));
  writeFileSync(p, "{}");
  assert.equal(loadConfig(p).repoPath, undefined);
});

test("loadConfig: tiktokMode chrome và chromeUploadMaxBytes (mặc định 10 000 000)", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, JSON.stringify({ tiktokMode: "chrome" }));
  const c = loadConfig(p);
  assert.equal(c.tiktokMode, "chrome");
  assert.equal(c.chromeUploadMaxBytes, 10000000);
  writeFileSync(p, JSON.stringify({ tiktokMode: "chrome", chromeUploadMaxBytes: 8000000 }));
  assert.equal(loadConfig(p).chromeUploadMaxBytes, 8000000);
  for (const v of [0, -1, 1.5, "10000000", true]) {
    writeFileSync(p, JSON.stringify({ chromeUploadMaxBytes: v }));
    assert.throws(() => loadConfig(p), /chromeUploadMaxBytes không hợp lệ/, JSON.stringify(v));
  }
});

test("loadConfig: contentHinh có mặc định, điền thiếu, và chặn giờ sai", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  const viet = (o) => writeFileSync(p, JSON.stringify({ sheetId: "x", ...o }));

  viet({});
  assert.deepEqual(loadConfig(p).contentHinh, { bat: false, gio: "08:00", gioTiktok: "12:00", giaiDoan3: false, tinFacebook: true });

  // chỉ ghi một khoá thì các khoá còn lại vẫn có mặc định
  viet({ contentHinh: { bat: true } });
  assert.deepEqual(loadConfig(p).contentHinh, { bat: true, gio: "08:00", gioTiktok: "12:00", giaiDoan3: false, tinFacebook: true });

  viet({ contentHinh: { gio: "8h" } });
  assert.throws(() => loadConfig(p), /contentHinh\.gio không hợp lệ/);

  // Tin Facebook bật sẵn: bài hình tắt thì clip vẫn chia sẻ lên Tin được.
  viet({ contentHinh: { tinFacebook: false } });
  assert.equal(loadConfig(p).contentHinh.tinFacebook, false);

  viet({ contentHinh: { tinFacebook: "co" } });
  assert.throws(() => loadConfig(p), /contentHinh\.tinFacebook không hợp lệ/);

  viet({ contentHinh: { bat: "co" } });
  assert.throws(() => loadConfig(p), /contentHinh\.bat không hợp lệ/);

  viet({ contentHinh: [] });
  assert.throws(() => loadConfig(p), /contentHinh không hợp lệ/);

  // bài hình không được chen giờ Reel Facebook
  viet({ contentHinh: { gio: "12:00" } });
  assert.throws(() => loadConfig(p), /trùng giờ đăng Reel Facebook/);
  viet({ postTimeFacebook: "08:00" });
  assert.throws(() => loadConfig(p), /trùng giờ đăng Reel Facebook/);
});

test("thuongHieuChoLo: mặc định rỗng; nhận mảng tên; sai dạng thì báo lỗi", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, JSON.stringify({}));
  assert.deepEqual(loadConfig(p).thuongHieuChoLo, []);
  writeFileSync(p, JSON.stringify({ thuongHieuChoLo: ["Hãng A"] }));
  assert.deepEqual(loadConfig(p).thuongHieuChoLo, ["Hãng A"]);
  writeFileSync(p, JSON.stringify({ thuongHieuChoLo: "Hãng A" }));
  assert.throws(() => loadConfig(p), /thuongHieuChoLo/);
});
