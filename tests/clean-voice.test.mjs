import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, copyFileSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join, basename, dirname } from "node:path";
import { ingest } from "../scripts/ingest.mjs";
import { cleanVoice, demucsArgs, VOICE_FILTER } from "../scripts/clean-voice.mjs";
import { loadConfig } from "../scripts/lib/config.mjs";
import { probe, run } from "../scripts/lib/media.mjs";
import { makeEnv, makeVideo } from "./helpers.mjs";

async function setup(kind) {
  const env = makeEnv();
  makeVideo(join(env.raw, "c.mp4"), { audio: kind });
  const cfg = loadConfig(env.configPath);
  await ingest({ config: cfg, stabilityMs: 0 });
  return { env, cfg, dir: join(env.workDir, "_inbox", "c") };
}

// demucs giả: chép wav đầu vào thành vocals.wav ở đúng chỗ demucs thật ghi
function fakeDemucs(calls) {
  return async (input, outDir) => {
    calls.push({ input, outDir });
    const d = join(outDir, "htdemucs", basename(input, ".wav"));
    mkdirSync(d, { recursive: true });
    copyFileSync(input, join(d, "vocals.wav"));
    return join(d, "vocals.wav");
  };
}

test("demucsArgs: đúng lệnh uvx, dùng cpu, segment 7", () => {
  const a = demucsArgs("/a b/in.wav", "/out dir");
  assert.deepEqual(a.slice(0, 8), ["--python", "3.12", "--with", "torch<2.6", "--with", "torchaudio<2.6", "--with", "soundfile"]);
  assert.ok(a.includes("demucs") && a.includes("-d") && a[a.indexOf("-d") + 1] === "cpu");
  assert.ok(a.includes("--two-stems") && a.includes("htdemucs") && a.includes("--segment"));
  assert.equal(a.at(-1), "/a b/in.wav");
});

test("clean-voice: có tiếng -> voice.wav 48k, dọn file trung gian", async () => {
  const { dir, cfg } = await setup("sine");
  const calls = [];
  const r = await cleanVoice(dir, { config: cfg, demucs: fakeDemucs(calls) });
  assert.equal(calls.length, 1);
  assert.ok(existsSync(join(dir, "voice.wav")));
  assert.equal(r.voice, join(dir, "voice.wav"));
  assert.equal(Number((await probe(join(dir, "voice.wav"))).duration > 1.5), 1);
  assert.equal(r.skipped, undefined);
  assert.ok(!existsSync(calls[0].outDir), "thư mục trung gian phải bị xoá");
});

test("clean-voice: voice.wav đã có và mới hơn nguồn -> bỏ qua, không chạy demucs", async () => {
  const { dir, cfg } = await setup("sine");
  const calls = [];
  await cleanVoice(dir, { config: cfg, demucs: fakeDemucs(calls) });
  const r = await cleanVoice(dir, { config: cfg, demucs: fakeDemucs(calls) });
  assert.equal(r.skipped, "up_to_date");
  assert.equal(calls.length, 1);
  // nguồn mới hơn -> chạy lại
  const future = new Date(Date.now() + 60000);
  utimesSync(join(dir, "proxy.mp4"), future, future);
  await cleanVoice(dir, { config: cfg, demucs: fakeDemucs(calls) });
  assert.equal(calls.length, 2);
});

test("clean-voice: clip câm -> {skipped:'no_speech'}, không chạy demucs", async () => {
  for (const kind of ["silent", "none"]) {
    const { dir, cfg } = await setup(kind);
    let called = 0;
    const r = await cleanVoice(dir, { config: cfg, demucs: async () => { called++; } });
    assert.deepEqual(r, { skipped: "no_speech" });
    assert.equal(called, 0);
    assert.ok(!existsSync(join(dir, "voice.wav")));
  }
});

test("clean-voice: đã chép lời mà rỗng (ồn/nhạc, không có lời) -> no_speech dù đủ to", async () => {
  const { dir, cfg } = await setup("sine");
  writeFileSync(join(dir, "transcript.json"), JSON.stringify({ segments: [], lowConfidence: [], text: "" }));
  let called = 0;
  const r = await cleanVoice(dir, { config: cfg, demucs: async () => { called++; } });
  assert.deepEqual(r, { skipped: "no_speech" });
  assert.equal(called, 0);
});

test("chuỗi lọc giọng đúng như thiết kế", () => {
  assert.match(VOICE_FILTER, /^highpass=f=80,afftdn=nr=8:nf=-35,acompressor=.*loudnorm=I=-14:TP=-1.5:LRA=9$/);
});

test("clean-voice: voice.wav là 48000 Hz mono", async () => {
  const { dir, cfg } = await setup("sine");
  await cleanVoice(dir, { config: cfg, demucs: fakeDemucs([]) });
  const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate,channels", "-of", "csv=p=0", join(dir, "voice.wav")]);
  assert.equal(stdout.trim(), "48000,1");
});

test("clean-voice: hỏng sau bước chép -> không có voice.wav, không còn .part; .part cũ bị dọn", async () => {
  const { dir, cfg } = await setup("sine");
  writeFileSync(join(dir, `voice.wav.${process.pid}.part`), "rác");
  await assert.rejects(cleanVoice(dir, { config: cfg, demucs: fakeDemucs([]), afterCopy: () => { throw new Error("sập"); } }), /sập/);
  assert.ok(!existsSync(join(dir, "voice.wav")));
  assert.ok(!existsSync(join(dir, `voice.wav.${process.pid}.part`)));
  writeFileSync(join(dir, `voice.wav.${process.pid}.part`), "rác");
  await cleanVoice(dir, { config: cfg, demucs: fakeDemucs([]) });
  assert.ok(existsSync(join(dir, "voice.wav")) && !existsSync(join(dir, `voice.wav.${process.pid}.part`)));
});

test("clean-voice: no_speech xoá voice.wav cũ (chỉ file đó)", async () => {
  const { dir, cfg } = await setup("sine");
  writeFileSync(join(dir, "voice.wav"), "cũ");
  writeFileSync(join(dir, "keep.txt"), "x");
  writeFileSync(join(dir, "transcript.json"), JSON.stringify({ segments: [] }));
  assert.deepEqual(await cleanVoice(dir, { config: cfg, demucs: async () => {} }), { skipped: "no_speech" });
  assert.ok(!existsSync(join(dir, "voice.wav")));
  assert.ok(existsSync(join(dir, "keep.txt")) && existsSync(join(dir, "meta.json")));
});

test("clean-voice: demucs ném lỗi -> thư mục tạm bị xoá", async () => {
  const { dir, cfg } = await setup("sine");
  let outDir;
  await assert.rejects(cleanVoice(dir, { config: cfg, demucs: async (_i, o) => { outDir = o; throw new Error("demucs hỏng"); } }), /demucs hỏng/);
  assert.ok(!existsSync(dirname(outDir)));
  assert.ok(!existsSync(join(dir, "voice.wav")));
});

test("clean-voice: .part cũ (quá 1 giờ, mọi pid) bị dọn ở nhánh no_speech và up_to_date; .part mới của tiến trình khác giữ lại", async () => {
  const { dir, cfg } = await setup("sine");
  const old = new Date(Date.now() - 2 * 3600 * 1000);
  const stale = join(dir, "voice.wav.99999.part");
  writeFileSync(stale, "cũ"); utimesSync(stale, old, old);
  writeFileSync(join(dir, "transcript.json"), JSON.stringify({ segments: [] }));
  await cleanVoice(dir, { config: cfg, demucs: async () => {} });
  assert.ok(!existsSync(stale), "no_speech");
  writeFileSync(join(dir, "transcript.json"), JSON.stringify({ segments: [{}] }));
  await cleanVoice(dir, { config: cfg, demucs: fakeDemucs([]) });
  writeFileSync(stale, "cũ"); utimesSync(stale, old, old);
  const fresh = join(dir, "voice.wav.88888.part");
  writeFileSync(fresh, "đang chạy");
  const r = await cleanVoice(dir, { config: cfg, demucs: fakeDemucs([]) });
  assert.equal(r.skipped, "up_to_date");
  assert.ok(!existsSync(stale), "up_to_date");
  assert.ok(existsSync(fresh), "tiến trình khác đang chạy không bị đụng");
});

test("clean-voice: .part dùng tên riêng theo pid", async () => {
  const { dir, cfg } = await setup("sine");
  let seen;
  await cleanVoice(dir, { config: cfg, demucs: fakeDemucs([]), afterCopy: (p) => { seen = p; } });
  assert.equal(basename(seen), `voice.wav.${process.pid}.part`);
});
