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
  assert.equal(c.postTime, "19:30");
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
  writeFileSync(p, JSON.stringify({ phase: "lo_dien", postTime: "20:00" }));
  const c = loadConfig(p);
  assert.equal(c.phase, "lo_dien");
  assert.equal(c.postTime, "20:00");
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
  assert.equal(c.postTime, "19:30");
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
