import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, appendFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { ingest, scanMedia } from "../scripts/ingest.mjs";
import { loadConfig } from "../scripts/lib/config.mjs";
import { execFileSync } from "node:child_process";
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

test("ingest: quét đệ quy, bỏ file ẩn và đuôi lạ", () => {
  const env = makeEnv();
  mkdirSync(join(env.raw, "x"));
  writeFileSync(join(env.raw, "x", "IMG.MOV"), "a");
  writeFileSync(join(env.raw, ".DS_Store"), "z");
  writeFileSync(join(env.raw, "._hidden.mp4"), "z");
  writeFileSync(join(env.raw, "ghi-chu.txt"), "z");
  assert.equal(scanMedia(env.raw).length, 1);
});

test("ingest: thêm file trùng tên gốc ở thư mục khác -> chỉ nhập đúng 1 clip mới, clip cũ giữ nguyên", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  mkdirSync(join(env.raw, "a"));
  mkdirSync(join(env.raw, "b"));
  makeVideo(join(env.raw, "a", "IMG.mp4"));
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 1);
  const inbox = join(env.workDir, "_inbox");
  assert.deepEqual(readdirSync(inbox), ["IMG"]);
  const before = readFileSync(join(inbox, "IMG", "meta.json"), "utf8");
  makeVideo(join(env.raw, "b", "img.mp4"));
  const r = await ingest({ config: cfg, ...quiet });
  assert.equal(r.clips.length, 1);
  assert.equal(readdirSync(inbox).length, 2);
  assert.equal(readFileSync(join(inbox, "IMG", "meta.json"), "utf8"), before);
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 0);
});

test("ingest: thư mục inbox có tên khác basename vẫn được nhận ra qua meta.source", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const f = join(env.raw, "IMG_9.mp4");
  makeVideo(f);
  const d = join(env.workDir, "_inbox", "01_IMG_9");
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "meta.json"), JSON.stringify({ source: f }));
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 0);
});

test("ingest: file đã được chuyển thư mục (source cũ không còn, cùng tên và kích thước) không bị nhập lại", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const f = join(env.raw, "IMG_7.mp4");
  makeVideo(f);
  await ingest({ config: cfg, ...quiet });
  mkdirSync(join(env.raw, "gom"));
  renameSync(f, join(env.raw, "gom", "IMG_7.mp4"));
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 0);
  assert.deepEqual(readdirSync(join(env.workDir, "_inbox")), ["IMG_7"]);
  const meta = JSON.parse(readFileSync(join(env.workDir, "_inbox", "IMG_7", "meta.json"), "utf8"));
  assert.equal(meta.source, join(env.raw, "gom", "IMG_7.mp4"));
});

test("ingest: source ghi dạng Unicode NFC vẫn khớp đường dẫn quét dạng NFD", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const f = join(env.raw, "Vì sao.mp4".normalize("NFD"));
  makeVideo(f);
  await ingest({ config: cfg, ...quiet });
  const mp = join(env.workDir, "_inbox", readdirSync(join(env.workDir, "_inbox"))[0], "meta.json");
  const m = JSON.parse(readFileSync(mp, "utf8"));
  writeFileSync(mp, JSON.stringify({ ...m, source: m.source.normalize("NFC") }));
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 0);
  assert.equal(readdirSync(join(env.workDir, "_inbox")).length, 1);
});

test("ingest: tên file chứa % vẫn ra frames", async () => {
  const env = makeEnv();
  makeVideo(join(env.raw, "50%_sale.mp4"), { seconds: 4 });
  const res = await ingest({ config: loadConfig(env.configPath), ...quiet });
  assert.equal(res.clips.length, 1, JSON.stringify(res.errors));
  assert.ok(readdirSync(join(env.workDir, "_inbox", "50%_sale", "frames")).length >= 1);
});

function probeJson(f) {
  return JSON.parse(execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", f], { encoding: "utf8" })).streams;
}

for (const [label, size] of [["ngang", "320x180"], ["dọc", "180x320"]]) {
  test(`ingest: định dạng proxy từ nguồn ${label}`, async () => {
    const env = makeEnv();
    makeVideo(join(env.raw, "s.mp4"), { size, rate: 25 });
    await ingest({ config: loadConfig(env.configPath), ...quiet });
    const st = probeJson(join(env.workDir, "_inbox", "s", "proxy.mp4"));
    const v = st.find((x) => x.codec_type === "video");
    const a = st.find((x) => x.codec_type === "audio");
    assert.equal(v.codec_name, "h264");
    assert.equal(v.width, 1080);
    assert.equal(v.height, 1920);
    assert.equal(v.pix_fmt, "yuv420p");
    assert.ok(Math.abs(eval(v.avg_frame_rate) - 30) < 0.01);
    assert.equal(a.codec_name, "aac");
  });
}

test("ingest: không ghi gì vào thư mục nguồn", async () => {
  const env = makeEnv();
  makeVideo(join(env.raw, "a.mp4"));
  const before = readdirSync(env.raw);
  await ingest({ config: loadConfig(env.configPath), ...quiet });
  assert.deepEqual(readdirSync(env.raw), before);
});
