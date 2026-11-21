import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { ingest } from "../scripts/ingest.mjs";
import { transcribe, mergeTokens, WHISPER_HALLUCINATIONS } from "../scripts/transcribe.mjs";
import { loadConfig } from "../scripts/lib/config.mjs";
import { makeEnv, makeVideo } from "./helpers.mjs";

const tok = (text, from, to, p) => ({ text, offsets: { from, to }, p });
const seg = (from, to, text, tokens) => ({ offsets: { from, to }, text, tokens });

async function setup(kind) {
  const env = makeEnv();
  makeVideo(join(env.raw, "c.mp4"), { audio: kind });
  const cfg = loadConfig(env.configPath);
  await ingest({ config: cfg, stabilityMs: 0 });
  return { env, cfg, dir: join(env.workDir, "_inbox", "c") };
}

test("mergeTokens: gộp token thành từ, p = min, bỏ token đặc biệt", () => {
  const words = mergeTokens([
    tok("[_BEG_]", 0, 0, 0.9),
    tok(" Xin", 0, 300, 0.9),
    tok(" ch", 300, 400, 0.8),
    tok("ào", 400, 600, 0.3),
    tok(",", 600, 650, 0.99),
    tok(" bạn", 700, 900, 0.7),
    tok("[_TT_150]", 900, 900, 0.1),
  ]);
  assert.deepEqual(words, [
    { start: 0, end: 0.3, text: "Xin", p: 0.9 },
    { start: 0.3, end: 0.65, text: "chào,", p: 0.3 },
    { start: 0.7, end: 0.9, text: "bạn", p: 0.7 },
  ]);
});

test("transcribe: có lời -> segments, words, lowConfidence", async () => {
  const { dir, cfg } = await setup("sine");
  const whisper = async () => ({
    transcription: [seg(0, 900, " Xin chào", [tok(" Xin", 0, 400, 0.9), tok(" chào", 400, 900, 0.4)])],
  });
  const out = await transcribe(dir, { config: cfg, whisper });
  assert.equal(out.segments.length, 1);
  assert.equal(out.segments[0].text, "Xin chào");
  assert.equal(out.segments[0].start, 0);
  assert.equal(out.segments[0].end, 0.9);
  assert.deepEqual(out.lowConfidence, [{ start: 0.4, end: 0.9, text: "chào" }]);
  assert.equal(out.language, "vi");
  assert.equal(out.text, "Xin chào");
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "transcript.json"), "utf8")), out);
});

test("transcribe: clip câm (có track âm thanh im lặng) -> segments rỗng, không gọi whisper", async () => {
  const { dir, cfg } = await setup("silent");
  let called = 0;
  const out = await transcribe(dir, { config: cfg, whisper: async () => { called++; return { transcription: [] }; } });
  assert.deepEqual(out.segments, []);
  assert.equal(called, 0);
  assert.ok(existsSync(join(dir, "transcript.json")));
});

test("transcribe: video không có âm thanh -> segments rỗng, không gọi whisper", async () => {
  const { dir, cfg } = await setup("none");
  let called = 0;
  const out = await transcribe(dir, { config: cfg, whisper: async () => { called++; return { transcription: [] }; } });
  assert.deepEqual(out.segments, []);
  assert.equal(called, 0);
});

test("transcribe: bỏ câu ảo giác quen thuộc của whisper", async () => {
  const { dir, cfg } = await setup("sine");
  const bad = " Hãy subscribe cho kênh Ghiền Mì Gõ Để không bỏ lỡ những video hấp dẫn";
  const whisper = async () => ({
    transcription: [
      seg(0, 1000, bad, [tok(" Hãy", 0, 500, 0.9), tok(" subscribe", 500, 1000, 0.9)]),
      seg(1000, 2000, " Hôm nay trời đẹp", [tok(" Hôm", 1000, 1500, 0.9), tok(" nay", 1500, 2000, 0.9)]),
    ],
  });
  const out = await transcribe(dir, { config: cfg, whisper });
  assert.equal(out.segments.length, 1);
  assert.equal(out.segments[0].text, "Hôm nay trời đẹp");
  assert.ok(Array.isArray(WHISPER_HALLUCINATIONS) && WHISPER_HALLUCINATIONS.length >= 4);
});

test("transcribe: dùng voice16k.wav khi có và truyền prompt từ vựng cho whisper", async () => {
  const { dir, cfg } = await setup("sine");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=1:sample_rate=16000", join(dir, "voice16k.wav")]);
  let seen;
  const whisper = async (wav, opts) => { seen = { wav, opts }; return { transcription: [] }; };
  await transcribe(dir, { config: cfg, whisper });
  assert.equal(seen.wav, join(dir, "voice16k.wav"));
  assert.match(seen.opts.prompt, /bảo hiểm/);
});

test("config: vocabulary mặc định và ghi đè được", () => {
  const env = makeEnv();
  assert.match(loadConfig(env.configPath).vocabulary, /Ti, bảo hiểm/);
  const p = join(env.root, "c2.json");
  writeFileSync(p, JSON.stringify({ driveMedia: "/x", workDir: "/y", modelPath: "/z", vocabulary: "abc" }));
  assert.equal(loadConfig(p).vocabulary, "abc");
});
