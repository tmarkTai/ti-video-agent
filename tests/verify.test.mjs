import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { verifyOutput } from "../scripts/verify-output.mjs";
import { cleanup } from "../scripts/cleanup.mjs";
import { loadConfig } from "../scripts/lib/config.mjs";
import { makeEnv, makeVideo } from "./helpers.mjs";

test("verify-output: 1080x1920 30fps có tiếng 20 giây -> không cảnh báo (khoảng nên dùng 20–35 s)", async () => {
  const env = makeEnv();
  const f = join(env.root, "ok.mp4");
  makeVideo(f, { seconds: 20, size: "1080x1920" });
  const r = await verifyOutput(f);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
});

test("verify-output: 40 giây -> ok kèm cảnh báo ngoài 20–35 giây", async () => {
  const env = makeEnv();
  const f = join(env.root, "ok40.mp4");
  makeVideo(f, { seconds: 40, size: "1080x1920" });
  const r = await verifyOutput(f);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /20–35 giây/);
});

test("verify-output: file 1920x1080 bị từ chối (CLI thoát mã 1)", async () => {
  const env = makeEnv();
  const f = join(env.root, "ngang.mp4");
  makeVideo(f, { seconds: 20, size: "1920x1080" });
  const r = await verifyOutput(f);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => /1080x1920/.test(e)));
  const p = spawnSync("node", ["scripts/verify-output.mjs", f], { encoding: "utf8" });
  assert.equal(p.status, 1);
  assert.equal(JSON.parse(p.stdout).ok, false);
});

test("verify-output: sai fps, không tiếng, quá ngắn đều báo lỗi", async () => {
  const env = makeEnv();
  const f = join(env.root, "bad.mp4");
  makeVideo(f, { seconds: 3, size: "1080x1920", rate: 25, audio: "none" });
  const r = await verifyOutput(f);
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 3);
});

function cleanupEnv() {
  const env = makeEnv();
  return { env, cfg: loadConfig(env.configPath) };
}

test("cleanup: từ chối đường dẫn ngoài workDir", async () => {
  const { env, cfg } = cleanupEnv();
  const outside = join(env.root, "ngoai");
  mkdirSync(outside);
  writeFileSync(join(outside, "posted.json"), JSON.stringify({ postedAt: "2000-01-01T00:00:00Z" }));
  for (const bad of ["../ngoai", "..", ".", "", "a/b", outside, "a\\b"]) {
    await assert.rejects(() => cleanup({ config: cfg, code: bad, days: 14 }), /từ chối/i, `mã: ${bad}`);
  }
  assert.ok(existsSync(outside));
  const p = spawnSync("node", ["scripts/cleanup.mjs", "--config", env.configPath, "--posted", "../ngoai", "--days", "14"], { encoding: "utf8" });
  assert.equal(p.status, 1);
  assert.ok(existsSync(outside));
});

test("cleanup: từ chối symlink trỏ ra ngoài workDir", async () => {
  const { env, cfg } = cleanupEnv();
  const outside = join(env.root, "ngoai2");
  mkdirSync(outside);
  writeFileSync(join(outside, "posted.json"), JSON.stringify({ postedAt: "2000-01-01T00:00:00Z" }));
  symlinkSync(outside, join(env.workDir, "lnk"));
  await assert.rejects(() => cleanup({ config: cfg, code: "lnk", days: 14 }), /từ chối/i);
  assert.ok(existsSync(join(outside, "posted.json")));
});

test("cleanup: xoá khi posted.json đủ cũ, giữ khi còn mới hoặc thiếu", async () => {
  const { env, cfg } = cleanupEnv();
  const now = Date.parse("2026-11-21T00:00:00Z");
  const mk = (code, postedAt) => {
    mkdirSync(join(env.workDir, code));
    if (postedAt) writeFileSync(join(env.workDir, code, "posted.json"), JSON.stringify({ postedAt }));
  };
  mk("cu", "2026-11-01T00:00:00Z");
  mk("moi", "2026-11-15T00:00:00Z");
  mk("chuadang", null);
  assert.equal((await cleanup({ config: cfg, code: "cu", days: 14, now })).removed, true);
  assert.equal((await cleanup({ config: cfg, code: "moi", days: 14, now })).removed, false);
  assert.equal((await cleanup({ config: cfg, code: "chuadang", days: 14, now })).removed, false);
  assert.ok(!existsSync(join(env.workDir, "cu")));
  assert.ok(existsSync(join(env.workDir, "moi")));
  assert.ok(existsSync(join(env.workDir, "chuadang")));
});

test("cleanup: từ chối mã bắt đầu bằng _ (ví dụ _inbox)", async () => {
  const { env, cfg } = cleanupEnv();
  mkdirSync(join(env.workDir, "_inbox"));
  writeFileSync(join(env.workDir, "_inbox", "posted.json"), JSON.stringify({ postedAt: "2000-01-01T00:00:00Z" }));
  await assert.rejects(() => cleanup({ config: cfg, code: "_inbox", days: 14 }), /từ chối/i);
  assert.ok(existsSync(join(env.workDir, "_inbox")));
});

test("cleanup: --days không hợp lệ -> thoát mã 2, không xoá", async () => {
  const { env } = cleanupEnv();
  mkdirSync(join(env.workDir, "cu"));
  writeFileSync(join(env.workDir, "cu", "posted.json"), JSON.stringify({ postedAt: "2000-01-01T00:00:00Z" }));
  for (const d of ["abc", "-1", ""]) {
    const p = spawnSync("node", ["scripts/cleanup.mjs", "--config", env.configPath, "--posted", "cu", "--days", d], { encoding: "utf8" });
    assert.equal(p.status, 2, `days=${d}`);
    assert.ok(existsSync(join(env.workDir, "cu")));
  }
  const cfg = loadConfig(env.configPath);
  await assert.rejects(() => cleanup({ config: cfg, code: "cu", days: NaN }), /days|ngày/i);
  await assert.rejects(() => cleanup({ config: cfg, code: "cu", days: -3 }), /days|ngày/i);
});
