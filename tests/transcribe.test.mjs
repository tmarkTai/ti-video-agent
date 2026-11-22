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

test("transcribe: luôn chép từ audio.wav gốc (không dùng giọng đã tách) và truyền prompt từ vựng", async () => {
  const { dir, cfg } = await setup("sine");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=1:sample_rate=16000", join(dir, "voice16k.wav")]);
  const calls = [];
  const whisper = async (wav, opts) => { calls.push({ wav, prompt: opts.prompt }); return { transcription: [] }; };
  await transcribe(dir, { config: { ...cfg, vocabulary: "canh chua, Bếp" }, whisper });
  assert.ok(calls.every((c) => c.wav === join(dir, "audio.wav")));
  assert.deepEqual([...new Set(calls.map((c) => c.prompt))], ["", "canh chua, Bếp"]);
});

test("transcribe: prompt làm sụp lời (ít từ hơn hẳn) -> giữ bản không prompt; không có vocabulary thì chạy một lần", async () => {
  const { dir, cfg } = await setup("sine");
  const many = { transcription: [seg(0, 2000, " a b c d e f g h i j", Array.from("abcdefghij", (c, i) => tok(" " + c, i * 100, i * 100 + 90, 0.9)))] };
  const few = { transcription: [seg(0, 2000, " a b", [tok(" a", 0, 90, 0.9), tok(" b", 100, 190, 0.9)])] };
  const out = await transcribe(dir, { config: { ...cfg, vocabulary: "x" }, whisper: async (_w, o) => (o.prompt ? few : many) });
  assert.equal(out.segments[0].words.length, 10);
  const none = await transcribe(dir, { config: { ...cfg, vocabulary: "x" }, whisper: async (_w, o) => (o.prompt ? few : { transcription: [] }) });
  assert.equal(none.segments.length, 0, "bản không prompt rỗng thì giữ rỗng");
  const prompts = [];
  await transcribe(dir, { config: { ...cfg, vocabulary: "" }, whisper: async (_w, o) => { prompts.push(o.prompt); return many; } });
  assert.deepEqual([...new Set(prompts)], [""], "không vocabulary thì không chạy lượt có prompt");
});

test("transcribe: đoạn dài thật có chứa câu ảo giác không bị bỏ; đoạn ngắn ảo giác vẫn bị bỏ", async () => {
  const { dir, cfg } = await setup("sine");
  const long = " Hôm nay mình đi thi chứng nhận rồi mình quay clip và mình nói hãy subscribe cho kênh nhé mọi người ơi cảm ơn nhiều lắm";
  const whisper = async () => ({
    transcription: [
      seg(0, 3000, long, [tok(" Hôm", 0, 500, 0.9), tok(" nay", 500, 1000, 0.9)]),
      seg(3000, 4000, " Hãy subscribe cho kênh Ghiền Mì Gõ", [tok(" Hãy", 3000, 3500, 0.9)]),
    ],
  });
  const out = await transcribe(dir, { config: cfg, whisper });
  assert.equal(out.segments.length, 1);
  assert.match(out.segments[0].text, /thi chứng nhận/);
});

test("config: vocabulary mặc định rỗng, ghi đè được, docsDir mở rộng ~", () => {
  const env = makeEnv();
  assert.equal(loadConfig(env.configPath).vocabulary, "");
  const p = join(env.root, "c2.json");
  writeFileSync(p, JSON.stringify({ driveMedia: "/x", workDir: "/y", modelPath: "/z", vocabulary: "abc", docsDir: "~/Docs" }));
  const c = loadConfig(p);
  assert.equal(c.vocabulary, "abc");
  assert.ok(!c.docsDir.startsWith("~") && c.docsDir.endsWith("Docs"));
});


import { pickBetter } from "../scripts/transcribe.mjs";
const T = (words, low = 0, text, tag = "w") => {
  const ws = Array.from({ length: words }, (_, i) => ({ start: i, end: i + 0.5, text: tag + i, p: i < low ? 0.2 : 0.9 }));
  return { segments: words ? [{ start: 0, end: words, text: text ?? ws.map((w) => w.text).join(" "), words: ws }] : [], lowConfidence: ws.filter((w) => w.p < 0.5), text: "", language: "vi" };
};

test("pickBetter: chênh <= 10% -> ít lowConfidence thắng; hoà hẳn -> bản có prompt", () => {
  const plain = T(100, 5), prompt = T(105, 2);
  assert.equal(pickBetter(plain, prompt).lowConfidence.length, 2);
  const prompt2 = T(95, 9);
  assert.equal(pickBetter(plain, prompt2).lowConfidence.length, 5);
  const a = T(100, 4, undefined, "plain"), b = T(100, 4, undefined, "prompt");
  const r = pickBetter(a, b);
  assert.equal(r.segments[0].words[0].text, "prompt0", "hoà hẳn phải trả bản có prompt");
});

test("pickBetter: quy tắc khác với \"nhiều từ hơn thắng\"", () => {
  // nhiều từ hơn nhưng nhiều lowConfidence hơn (trong 10%) -> bản thường
  const r1 = pickBetter(T(100, 2, undefined, "plain"), T(105, 9, undefined, "prompt"));
  assert.equal(r1.segments[0].words[0].text, "plain0");
  // ít từ hơn nhưng ít lowConfidence hơn (trong 10%) -> bản prompt
  const r2 = pickBetter(T(100, 5, undefined, "plain"), T(95, 2, undefined, "prompt"));
  assert.equal(r2.segments[0].words[0].text, "prompt0");
});

test("pickBetter: bản có prompt nhiều từ hơn hẳn thì thắng", () => {
  assert.equal(pickBetter(T(50, 1), T(80, 10)).segments[0].words.length, 80);
});

test("pickBetter: bản prompt chỉ lặp lại từ vựng thì thua", () => {
  const vocab = "Bếp, canh chua, chứng nhận, nhà hàng";
  const echo = T(300, 0, "canh chua, chứng nhận");
  echo.segments[0].words = Array.from({ length: 300 }, (_, i) => ({ start: i, end: i + 1, text: "x", p: 0.9 }));
  const plain = T(40, 3);
  const r = pickBetter(plain, echo, vocab);
  assert.equal(r.segments[0].words.length, 40);
});

test("pickBetter: đoạn lặp liền kề của bản prompt chỉ tính một lần", () => {
  const p = T(60, 0, "lặp lại câu này");
  const dup = { ...p, segments: [p.segments[0], { ...p.segments[0] }, { ...p.segments[0] }] };
  const r = pickBetter(T(50, 5), dup);
  assert.equal(r.segments.length, 1);
});

import { cleanPromptRun } from "../scripts/transcribe.mjs";
const VOCAB = "Bếp, canh chua, chứng nhận, Bộ Tài chính, nhà hàng, công thức canh chua";
const run1 = (text) => {
  const ws = text.split(/\s+/).map((t, i) => ({ start: i, end: i + 0.5, text: t, p: 0.9 }));
  return { segments: [{ start: 0, end: ws.length, text, words: ws }], lowConfidence: [], text, language: "vi" };
};
const keeps = (text) => cleanPromptRun(run1(text), VOCAB).segments.length === 1;

test("echo: câu ngắn thật không bị coi là lặp từ vựng", () => {
  assert.ok(keeps("Dạ"));
  assert.ok(keeps("à"));
  assert.ok(keeps("chứng nhận nhà"), "khớp một phần cụm từ vựng không phải echo");
  assert.ok(keeps("canh chua"), "dưới 3 từ giữ lại");
});

test("echo: đoạn là cả từ vựng (lặp lại) thì bị bỏ", () => {
  assert.ok(!keeps("Bếp, canh chua, chứng nhận"));
  assert.ok(!keeps(VOCAB + ", " + VOCAB));
});

test("echo: vòng lặp trong một đoạn (tỉ lệ từ khác nhau < 0,3, >= 8 từ) bị bỏ", () => {
  assert.ok(!keeps("cảm ơn cảm ơn cảm ơn cảm ơn cảm ơn cảm ơn cảm ơn cảm ơn"));
  assert.ok(keeps("hôm nay mình đi thi chứng nhận đầu bếp canh chua rất vui"));
});

test("echo: cùng một đoạn >= 4 từ lặp từ 3 lần trở lên (không liền kề) chỉ giữ một", () => {
  const mk = (t, i) => ({ start: i, end: i + 1, text: t, words: t.split(" ").map((w, j) => ({ start: i, end: i + 1, text: w, p: 0.9 })) });
  const t = { segments: [mk("hãy đăng ký kênh nhé", 0), mk("xin chào các bạn", 1), mk("hãy đăng ký kênh nhé", 2), mk("tạm biệt nhé mọi người", 3), mk("hãy đăng ký kênh nhé", 4)], lowConfidence: [], text: "", language: "vi" };
  const r = cleanPromptRun(t, "");
  assert.equal(r.segments.filter((x) => x.text === "hãy đăng ký kênh nhé").length, 1);
  assert.equal(r.segments.length, 3);
  const two = cleanPromptRun({ ...t, segments: t.segments.slice(0, 3) }, "");
  assert.equal(two.segments.length, 3, "chỉ lặp 2 lần thì giữ nguyên");
});

import { buildWhisperArgs, dtwPresetFor, buildTranscript } from "../scripts/transcribe.mjs";

test("dtwPresetFor: suy ra preset DTW từ tên file model", () => {
  assert.equal(dtwPresetFor("/m/ggml-large-v3-turbo.bin"), "large.v3.turbo");
  assert.equal(dtwPresetFor("/m/ggml-large-v3.bin"), "large.v3");
  assert.equal(dtwPresetFor("/m/ggml-base.bin"), "base");
  assert.equal(dtwPresetFor("/m/model-la.bin"), null);
});

test("buildWhisperArgs: bật DTW cần -nfa -dtw <preset>; không có preset thì không thêm", () => {
  const a = buildWhisperArgs("/x/a.wav", "/m/ggml-large-v3-turbo.bin", "", "/o", { dtw: true });
  const i = a.indexOf("-dtw");
  assert.ok(i > 0 && a[i + 1] === "large.v3.turbo" && a.includes("-nfa"));
  assert.ok(!buildWhisperArgs("/x/a.wav", "/m/ggml-large-v3-turbo.bin", "", "/o", { dtw: false }).includes("-dtw"));
  assert.ok(!buildWhisperArgs("/x/a.wav", "/m/lạ.bin", "", "/o", { dtw: true }).includes("-dtw"));
  assert.equal(buildWhisperArgs("/x/a.wav", "/m/ggml-base.bin", "gợi ý", "/o", {}).includes("--prompt"), true);
});

const dtok = (text, from, to, p, dtw) => ({ text, offsets: { from, to }, p, t_dtw: dtw });

test("buildTranscript: có t_dtw -> timing 'dtw', mốc từ lấy từ t_dtw - 0,2 s; không có -> 'token'", () => {
  const j = { transcription: [seg(0, 1000, " Mắc cười", [dtok("[_BEG_]", 0, 0, 0.7, -1), dtok(" M", 80, 440, 0.9, 280), dtok("ắc", 440, 900, 0.9, 288), dtok(" cười", 900, 1000, 0.9, 302)])] };
  const t = buildTranscript(j);
  assert.equal(t.timing, "dtw");
  assert.equal(t.segments[0].words[0].text, "Mắc");
  assert.equal(t.segments[0].words[0].start, 2.6, "t_dtw trừ 0,2 s (DTW trễ so với lúc bắt đầu phát âm)");
  assert.equal(t.segments[0].words[1].start, 2.82);
  assert.ok(t.segments[0].start <= 2.6, "đoạn phải bắt đầu không muộn hơn từ đầu, để lọc theo start không làm rơi chữ đầu câu");
  assert.ok(t.segments[0].end >= t.segments[0].words.at(-1).end);
  const t2 = buildTranscript({ transcription: [seg(0, 900, " Xin", [tok(" Xin", 0, 400, 0.9)])] });
  assert.equal(t2.timing, "token");
});

test("transcribe: ghi timing; chạy DTW hỏng -> quay về mốc token", async () => {
  const { dir, cfg } = await setup("sine");
  const good = { transcription: [seg(0, 900, " Xin chào", [dtok(" Xin", 0, 400, 0.9, 10), dtok(" chào", 400, 900, 0.9, 50)])] };
  const plainJson = { transcription: [seg(0, 900, " Xin chào", [tok(" Xin", 0, 400, 0.9), tok(" chào", 400, 900, 0.9)])] };
  const out = await transcribe(dir, { config: cfg, whisper: async () => good, detect: async () => [] });
  assert.equal(out.timing, "dtw");
  assert.equal(JSON.parse(readFileSync(join(dir, "transcript.json"), "utf8")).timing, "dtw");
  const calls = [];
  const fb = await transcribe(dir, { config: cfg, detect: async () => [], whisper: async (_w, o) => { calls.push(!!o.dtw); if (o.dtw) throw new Error("dtw hỏng"); return plainJson; } });
  assert.equal(fb.timing, "token");
  assert.ok(calls.includes(true) && calls.includes(false));
});

test("transcribe: mốc từ được chỉnh theo đoạn có tiếng (từ sớm 1 s kéo về đúng chỗ)", async () => {
  const { dir, cfg } = await setup("sine");
  const early = { transcription: [seg(0, 1500, " Xin chào", [dtok(" Xin", 0, 400, 0.9, 180), dtok(" chào", 400, 900, 0.9, 240)])] };
  const out = await transcribe(dir, { config: cfg, whisper: async () => early, detect: async () => [{ start: 2, end: 3 }] });
  assert.ok(out.segments[0].words[0].start >= 1.85 - 1e-9);
  assert.ok(out.alignment && typeof out.alignment.moved === "number", "ghi tóm tắt chỉnh mốc");
  assert.equal(out.segments[0].words.length, 2);
});

test("transcribe: bản DTW làm sụp lời (< 90% số từ của bản thường) -> dùng bản thường, timing token", async () => {
  const { dir, cfg } = await setup("sine");
  const words = (n, dtw) => ({ transcription: [seg(0, 2000, " " + "a ".repeat(n).trim(), Array.from({ length: n }, (_, i) => (dtw ? dtok : tok)(" a", i * 10, i * 10 + 9, 0.9, i)))] });
  const out = await transcribe(dir, { config: cfg, detect: async () => [], whisper: async (_w, o) => (o.dtw ? words(3, true) : words(20, false)) });
  assert.equal(out.timing, "token");
  assert.equal(out.segments[0].words.length, 20);
  const ok = await transcribe(dir, { config: cfg, detect: async () => [], whisper: async (_w, o) => (o.dtw ? words(20, true) : words(20, false)) });
  assert.equal(ok.timing, "dtw");
});

import { scoreOnsets } from "../scripts/transcribe.mjs";

test("scoreOnsets: trung vị/p90 sai lệch giữa đầu đoạn tiếng và từ gần nhất (chỉ tính khi có từ trong 1 s)", () => {
  const words = [1.1, 3.2, 5.0, 7.3, 9.0].map((s) => ({ start: s, end: s + 0.2 }));
  const r = scoreOnsets(words, [1, 3, 5, 7, 9, 40]);
  assert.equal(r.n, 5);
  near2(r.median, 0.1); assert.ok(r.p90 >= 0.3 - 1e-9);
  assert.deepEqual(scoreOnsets([], [1, 2]), { median: null, p90: null, n: 0 });
});
const near2 = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

const ONSETS = [1, 3, 5, 7, 9, 11];
const mk = (kind, lag) => ({ transcription: ONSETS.map((o, i) => seg(i * 2000, i * 2000 + 800, " từ" + i + " nữa", [
  kind === "dtw" ? dtok(" từ" + i, 0, 100, 0.9, Math.round((o + lag) * 100)) : tok(" từ" + i, Math.round(o * 1000), Math.round(o * 1000) + 100, 0.9),
  kind === "dtw" ? dtok(" nữa", 100, 200, 0.9, Math.round((o + lag + 0.3) * 100)) : tok(" nữa", Math.round(o * 1000) + 300, Math.round(o * 1000) + 400, 0.9)])) });
const speech = ONSETS.map((o) => ({ start: o, end: o + 0.8 }));

test("transcribe: chọn DTW + độ lead đo theo clip khi nó khớp đầu đoạn tiếng hơn mốc token", async () => {
  const { dir, cfg } = await setup("sine");
  const out = await transcribe(dir, { config: cfg, detect: async () => speech, whisper: async (_w, o) => (o.dtw ? mk("dtw", 0.3) : mk("token", 0).transcription.length ? tokenLate() : null) });
  assert.equal(out.timing, "dtw");
  assert.equal(out.lead, 0.3);
  assert.ok(out.onsetError.n >= 5 && out.onsetError.median <= 0.15, JSON.stringify(out.onsetError));
  assert.ok(typeof out.alignment.moved === "number");
});
function tokenLate() { // mốc token sớm 0,8 s (kiểu lỗi cũ)
  return { transcription: ONSETS.map((o, i) => seg(i * 2000, i * 2000 + 800, " từ" + i + " nữa", [tok(" từ" + i, Math.round((o - 0.8) * 1000), Math.round((o - 0.8) * 1000) + 100, 0.9), tok(" nữa", Math.round((o - 0.5) * 1000), Math.round((o - 0.5) * 1000) + 100, 0.9)])) };
}

test("transcribe: DTW trễ có hệ thống (kể cả lead tốt nhất) thì không được chọn khi mốc token khớp hơn", async () => {
  const { dir, cfg } = await setup("sine");
  const out = await transcribe(dir, { config: cfg, detect: async () => speech, whisper: async (_w, o) => (o.dtw ? mk("dtw", 0.9) : mk("token", 0)) });
  assert.equal(out.timing, "token");
  assert.equal(out.lead, null);
  assert.ok(out.onsetError.median <= 0.15);
});

test("transcribe: ít hơn 5 đầu đoạn đo được -> ghi onsetError.n, chọn bản nhiều từ hơn (hoà -> DTW)", async () => {
  const { dir, cfg } = await setup("sine");
  const few = [{ start: 1, end: 2 }];
  const out = await transcribe(dir, { config: cfg, detect: async () => few, whisper: async (_w, o) => (o.dtw ? mk("dtw", 0.2) : mk("token", 0)) });
  assert.ok(out.onsetError.n < 5);
  assert.equal(out.timing, "dtw");
});

test("transcribe: ghi transcript.json nguyên tử (không để .part), lỗi whisper thì giữ bản cũ", async () => {
  const { dir, cfg } = await setup("sine");
  await transcribe(dir, { config: cfg, detect: async () => [], whisper: async () => mk("token", 0) });
  const { readdirSync } = await import("node:fs");
  assert.ok(!readdirSync(dir).some((f) => f.endsWith(".part")));
  const before = readFileSync(join(dir, "transcript.json"), "utf8");
  await assert.rejects(transcribe(dir, { config: cfg, detect: async () => [], whisper: async () => { throw new Error("hỏng"); } }));
  assert.equal(readFileSync(join(dir, "transcript.json"), "utf8"), before);
});

// ---- Task 21 (E2): mốc chữ DTW chạy trên media/loi.wav (đường chuẩn của Dựng) ----
import { timeWav } from "../scripts/transcribe.mjs";
import { mkdtempSync as mkd2, rmSync as rm2 } from "node:fs";
import { tmpdir as tmpd2 } from "node:os";

function loiWav() {
  const d = mkd2(join(tmpd2(), "va-tw-"));
  const f = join(d, "loi.wav");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=300:duration=3", "-ar", "48000", "-ac", "1", f]);
  return { d, f };
}

test("E2 timeWav: luôn chạy DTW trên file lời (16 kHz tạm ngoài Drive), timing dtw, không đụng thư mục inbox; ghi --out nguyên tử", async () => {
  const { d, f } = loiWav();
  const seen = [];
  const dtwJson = { transcription: [seg(0, 1500, " Ti chọn nghề", [dtok(" Ti", 0, 300, 0.9, 95), dtok(" chọn", 300, 800, 0.9, 130), dtok(" nghề", 800, 1500, 0.9, 170)])] };
  const plainJson = { transcription: [seg(0, 1500, " Ti chọn nghề", [tok(" Ti", 0, 300, 0.9), tok(" chọn", 300, 800, 0.9), tok(" nghề", 800, 1500, 0.9)])] };
  const whisper = async (w, o) => { seen.push({ w, dtw: !!o.dtw, rate: execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=sample_rate", "-of", "csv=p=0", w], { encoding: "utf8" }).trim() }); return o.dtw ? dtwJson : plainJson; };
  const out = join(d, "loi-chep.json");
  const t = await timeWav(f, { config: { modelPath: "/x/ggml-large-v3-turbo.bin" }, whisper, detect: async () => [{ start: 0.75, end: 2.5 }], out });
  assert.equal(t.timing, "dtw");
  assert.ok(seen.some((x) => x.dtw), "có chạy DTW");
  assert.ok(seen.every((x) => x.rate === "16000" && x.w !== f && !x.w.includes("CloudStorage")), JSON.stringify(seen));
  assert.equal(t.segments[0].words[0].text, "Ti");
  assert.ok(Math.abs(t.segments[0].words[0].start - 0.75) < 0.01, `từ đầu = lúc tiếng bắt đầu: ${t.segments[0].words[0].start}`);
  assert.equal(t.nguon, f);
  assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), t);
  rm2(d, { recursive: true, force: true });
});

test("E2 timeWav: DTW làm sụp lời hoặc lỗi → giữ bản thường, timing token, ghi dtw_loi; từ chối --out trong Drive", async () => {
  const { d, f } = loiWav();
  const many = (n, dtw) => ({ transcription: [seg(0, 2000, " " + "a ".repeat(n).trim(), Array.from({ length: n }, (_, i) => (dtw ? dtok : tok)(" a", i * 10, i * 10 + 9, 0.9, i)))] });
  const a = await timeWav(f, { config: {}, detect: async () => [], whisper: async (_w, o) => (o.dtw ? many(3, true) : many(20, false)) });
  assert.equal(a.timing, "token");
  assert.match(a.dtw_loi, /sụp|ít/);
  const b = await timeWav(f, { config: {}, detect: async () => [], whisper: async (_w, o) => { if (o.dtw) throw new Error("dtw hỏng"); return many(5, false); } });
  assert.equal(b.timing, "token");
  assert.match(b.dtw_loi, /dtw hỏng/);
  await assert.rejects(timeWav(f, { config: {}, detect: async () => [], whisper: async () => many(2, false), out: join(d, "CloudStorage", "GoogleDrive-x", "a.json") }), /Drive|CloudStorage/);
  rm2(d, { recursive: true, force: true });
});
