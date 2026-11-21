import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { ingest, scanMedia, inboxNames } from "../scripts/ingest.mjs";
import { loadConfig } from "../scripts/lib/config.mjs";
import { makeEnv, makeVideo, makeAudio } from "./helpers.mjs";

const quiet = { stabilityMs: 0 };

test("ingest: video mới -> proxy 1080x1920, frames, meta.json", async () => {
  const env = makeEnv();
  makeVideo(join(env.raw, "IMG_1.mp4"));
  const cfg = loadConfig(env.configPath);
  const res = await ingest({ config: cfg, ...quiet });
  assert.equal(res.clips.length, 1);
  const dir = join(env.workDir, "_inbox", "IMG_1");
  assert.ok(existsSync(join(dir, "proxy.mp4")));
  assert.ok(readdirSync(join(dir, "frames")).length >= 1);
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  assert.equal(meta.source, join(env.raw, "IMG_1.mp4"));
  assert.equal(meta.hasAudio, true);
  assert.ok(meta.duration > 1.5 && meta.duration < 2.5);
  assert.equal(meta.width, 320);
  assert.equal(meta.height, 240);
  assert.ok(meta.sizeBytes > 0);
  assert.ok(!Number.isNaN(Date.parse(meta.createdAt)));
});

test("ingest: file 0 byte bị bỏ qua", async () => {
  const env = makeEnv();
  writeFileSync(join(env.raw, "rong.mov"), "");
  const res = await ingest({ config: loadConfig(env.configPath), ...quiet });
  assert.equal(res.clips.length, 0);
  assert.equal(res.skipped.length, 1);
  assert.ok(!existsSync(join(env.workDir, "_inbox", "rong")));
});

test("ingest: chạy hai lần không nhập trùng", async () => {
  const env = makeEnv();
  makeVideo(join(env.raw, "a.mp4"));
  const cfg = loadConfig(env.configPath);
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 1);
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 0);
});

test("ingest: file đang thay đổi kích thước bị bỏ qua", async () => {
  const env = makeEnv();
  const f = join(env.raw, "dang-chep.mp4");
  makeVideo(f);
  const res = await ingest({
    config: loadConfig(env.configPath),
    stabilityMs: 1,
    sleep: async () => appendFileSync(f, "x"),
  });
  assert.equal(res.clips.length, 0);
  assert.equal(res.skipped.length, 1);
});

test("ingest: file âm thanh chỉ ghi audio.wav", async () => {
  const env = makeEnv();
  makeAudio(join(env.raw, "ghi-am.m4a"));
  const res = await ingest({ config: loadConfig(env.configPath), ...quiet });
  assert.equal(res.clips.length, 1);
  const dir = join(env.workDir, "_inbox", "ghi-am");
  assert.ok(existsSync(join(dir, "audio.wav")));
  assert.ok(!existsSync(join(dir, "proxy.mp4")));
  assert.equal(JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")).hasAudio, true);
});

test("ingest: quét đệ quy, bỏ file ẩn và đuôi lạ, phân biệt trùng tên", async () => {
  const env = makeEnv();
  mkdirSync(join(env.raw, "x"));
  mkdirSync(join(env.raw, "y"));
  writeFileSync(join(env.raw, "x", "IMG.MOV"), "a");
  writeFileSync(join(env.raw, "y", "IMG.mp4"), "b");
  writeFileSync(join(env.raw, ".DS_Store"), "z");
  writeFileSync(join(env.raw, "._hidden.mp4"), "z");
  writeFileSync(join(env.raw, "ghi-chu.txt"), "z");
  const files = scanMedia(env.raw);
  assert.equal(files.length, 2);
  const names = inboxNames(env.raw, files);
  const vals = [...names.values()];
  assert.equal(new Set(vals).size, 2);
  assert.ok(vals.every((n) => n.startsWith("IMG-")));
  assert.deepEqual([...inboxNames(env.raw, files).values()], vals); // xác định
});

test("ingest: không ghi gì vào thư mục nguồn", async () => {
  const env = makeEnv();
  makeVideo(join(env.raw, "a.mp4"));
  const before = readdirSync(env.raw);
  await ingest({ config: loadConfig(env.configPath), ...quiet });
  assert.deepEqual(readdirSync(env.raw), before);
});
