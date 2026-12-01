import test from "node:test";
import assert from "node:assert/strict";
import { planCuts, remapTime, PRESETS } from "../scripts/lib/silence.mjs";

const w = (start, end, text = "x") => ({ start, end, text });
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);

test("PRESETS có đúng giá trị", () => {
  assert.deepEqual(PRESETS, { gon: { maxGap: 0.45, keepGap: 0.18 }, tam_su: { maxGap: 1.2, keepGap: 0.7 } });
});

test("danh sách từ rỗng -> keep rỗng", () => {
  assert.deepEqual(planCuts([], "gon"), { keep: [], removedSeconds: 0 });
});

test("khoảng lặng 2 giây: gon còn 0,18; tam_su còn 0,7", () => {
  const words = [w(1, 2), w(4, 5)];
  const g = planCuts(words, "gon");
  assert.equal(g.keep.length, 2);
  near(2 - (g.keep[1].start - g.keep[0].end), 0.18); // phần còn lại của khoảng lặng
  near(g.removedSeconds, 2 - 0.18);
  const t = planCuts(words, PRESETS.tam_su);
  near(2 - (t.keep[1].start - t.keep[0].end), 0.7);
  near(t.removedSeconds, 2 - 0.7);
});

test("chừa 0,08 giây trước từ đầu và 0,15 giây sau từ cuối", () => {
  const { keep } = planCuts([w(1, 2), w(2.1, 3)], "gon");
  assert.equal(keep.length, 1);
  near(keep[0].start, 1 - 0.08);
  near(keep[0].end, 3 + 0.15);
});

test("khoảng lặng 0,3 giây giữ nguyên ở cả hai chế độ", () => {
  for (const mode of ["gon", "tam_su"]) {
    const r = planCuts([w(1, 2), w(2.3, 3)], mode);
    assert.equal(r.keep.length, 1);
    assert.equal(r.removedSeconds, 0);
  }
});

test("đoạn giữ ngắn hơn 0,3 giây thì gộp với đoạn kề", () => {
  // từ lẻ 0.05s đứng một mình giữa hai khoảng lặng dài
  const r = planCuts([w(0.5, 2), w(4, 4.05), w(6, 8)], "gon");
  assert.ok(r.keep.every((k) => k.end - k.start >= 0.3));
  assert.equal(r.keep.length, 2);
});

test("keep đã sắp xếp, không chồng nhau", () => {
  const r = planCuts([w(0, 1), w(3, 4), w(7, 8), w(8.2, 9)], "gon");
  for (let i = 1; i < r.keep.length; i++) assert.ok(r.keep[i].start >= r.keep[i - 1].end);
});

test("remapTime: sau chỗ cắt lùi đúng phần đã cắt; trong đoạn bị cắt -> null", () => {
  const { keep, removedSeconds } = planCuts([w(1, 2), w(4, 5)], "gon");
  near(remapTime(4, keep), 4 - keep[0].start - removedSeconds);
  near(remapTime(1.5, keep), 1.5 - keep[0].start);
  assert.equal(remapTime(3, keep), null);
  assert.equal(remapTime(0.1, keep), null);
  assert.equal(remapTime(99, keep), null);
});

import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detectSpeech, planCutsFromSpeech } from "../scripts/lib/silence.mjs";
import { cutPlan } from "../scripts/cut-plan.mjs";

function toneGapTone(out, gap) {
  const f = `sine=frequency=440:duration=1[a];anullsrc=r=44100:cl=mono,atrim=duration=${gap}[s];sine=frequency=440:duration=1[b];[a][s][b]concat=n=3:v=0:a=1`;
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-filter_complex", f, "-ar", "48000", "-ac", "1", out]);
}

test("detectSpeech: tone - lặng 2s - tone -> hai đoạn có tiếng", async () => {
  const d = mkdtempSync(join(tmpdir(), "sil-"));
  toneGapTone(join(d, "voice.wav"), 2);
  const sp = await detectSpeech(join(d, "voice.wav"));
  assert.equal(sp.length, 2);
  near(sp[0].start, 0, 0.02); near(sp[0].end, 1, 0.02); near(sp[1].start, 3, 0.02); near(sp[1].end, 4, 0.02);
});

test("detectSpeech: dùng runner được tiêm", async () => {
  const fake = async () => ({ stderr: "Duration: 00:00:10.00, start\n[silencedetect] silence_start: 2\n[silencedetect] silence_end: 4 | silence_duration: 2\n[silencedetect] silence_start: 9" });
  assert.deepEqual(await detectSpeech("x.wav", { runner: fake }), [{ start: 0, end: 2 }, { start: 4, end: 9 }]);
});

test("cutPlan từ audio thật: lặng 2s -> 0,18s ở gon, 0,7s ở tam_su; lặng 0,3s giữ nguyên", async () => {
  const d = mkdtempSync(join(tmpdir(), "sil-"));
  toneGapTone(join(d, "voice.wav"), 2);
  const g = await cutPlan(d, "gon");
  near(g.removedSeconds, 2 - 0.18, 0.02); near(g.duration, 4, 0.02);
  assert.ok(g.keep.at(-1).end <= g.duration, "đoạn giữ cuối không vượt quá độ dài file");
  const t = await cutPlan(d, "tam_su");
  near(t.removedSeconds, 2 - 0.7, 0.02);
  toneGapTone(join(d, "voice.wav"), 0.3);
  assert.equal((await cutPlan(d, "gon")).removedSeconds, 0);
  assert.equal((await cutPlan(d, "tam_su")).removedSeconds, 0);
});

test("planCutsFromSpeech giống planCuts trên cùng đoạn", () => {
  assert.deepEqual(planCutsFromSpeech([w(1, 2), w(4, 5)], "gon"), planCuts([w(1, 2), w(4, 5)], "gon"));
});

test("remapTime snap: mốc rơi vào chỗ cắt dính vào chỗ nối, không mất từ", () => {
  const { keep } = planCuts([w(1, 2), w(4, 5)], "gon");
  const join_ = remapTime(keep[0].end, keep);
  near(remapTime(3, keep, { snap: true }), join_);
  assert.equal(remapTime(0.1, keep, { snap: true }), 0);
  near(remapTime(99, keep, { snap: true }), keep.reduce((a, k) => a + k.end - k.start, 0));
  assert.equal(remapTime(3, keep), null);
});

test("remapTime: biên chính xác", () => {
  const keep = [{ start: 1, end: 2 }, { start: 2.5, end: 3 }];
  assert.equal(remapTime(1, keep), 0);
  assert.equal(remapTime(2, keep), 1);
  assert.equal(remapTime(2.5, keep), 1);
  assert.equal(remapTime(3, keep), 1.5);
  assert.equal(remapTime(2.2, keep), null);
  assert.equal(remapTime(2.2, keep, { snap: true }), 1);
  assert.equal(remapTime(9, keep), null);
  assert.equal(remapTime(9, keep, { snap: true }), 1.5);
  assert.equal(remapTime(0.2, keep, { snap: true }), 0);
  assert.equal(remapTime(5, [], { snap: true }), 0);
  assert.equal(remapTime(5, []), null);
});

test("planCutsFromSpeech: đệm đuôi không vượt quá độ dài file", () => {
  const r = planCutsFromSpeech([w(0, 1), w(3, 4)], "gon", 4.05);
  assert.equal(r.keep.at(-1).end, 4.05);
  const free = planCutsFromSpeech([w(0, 1), w(3, 4)], "gon");
  near(free.keep.at(-1).end, 4.15);
});

import { spawnSync } from "node:child_process";
test("cut-plan CLI: inbox không có voice.wav -> mã thoát 3 và thông báo tiếng Việt", () => {
  const d = mkdtempSync(join(tmpdir(), "sil-"));
  const r = spawnSync(process.execPath, [new URL("../scripts/cut-plan.mjs", import.meta.url).pathname, d, "--mode", "gon"], { encoding: "utf8" });
  assert.equal(r.status, 3);
  assert.match(r.stderr, /voice\.wav/);
  assert.match(r.stderr, /không có lời|chưa có/i);
  assert.match(r.stderr, /node .*scripts\/clean-voice\.mjs/, "E1: in đúng lệnh clean-voice cần chạy");
  assert.ok(r.stderr.includes(d), "E1: nêu thư mục inbox");
  assert.doesNotMatch(r.stderr, /at .*\.mjs:\d+/, "không in stack trace");
  const usage = spawnSync(process.execPath, [new URL("../scripts/cut-plan.mjs", import.meta.url).pathname], { encoding: "utf8" });
  assert.equal(usage.status, 2);
  assert.match(usage.stderr, /3/);
});

import { alignWordsToSpeech, alignWordsToSpeechDetailed } from "../scripts/lib/silence.mjs";

test("alignWordsToSpeech: từ đầu sớm <= 0,6 s được kéo vào đoạn, từ đúng chỗ giữ nguyên", () => {
  const speech = [{ start: 2, end: 5 }];
  const r = alignWordsToSpeech([w(1.6, 1.9, "a"), w(2.4, 2.8, "b"), w(3.0, 3.3, "c")], speech);
  near(r[0].start, 1.85); // tối thiểu cần thiết: 2 - 0,15
  near(r[1].start, 2.4); near(r[2].start, 3.0);
});

test("alignWordsToSpeech: một từ đầu sớm lạc loài không đẩy cả câu muộn; quá 0,6 s thì để nguyên và đếm unplaced", () => {
  const words = [w(0, 0.3, "a"), w(1.1, 1.4, "b"), w(1.5, 1.8, "c"), w(1.9, 2.2, "d")];
  const d = alignWordsToSpeechDetailed(words, [{ start: 1, end: 10 }]);
  assert.deepEqual(d.words.map((x) => x.start), [0, 1.1, 1.5, 1.9]);
  assert.equal(d.unplaced, 1);
  const near1 = alignWordsToSpeechDetailed([w(0.6, 0.9, "a"), ...words.slice(1)], [{ start: 1, end: 10 }]);
  assert.deepEqual(near1.words.map((x) => x.start), [0.85, 1.1, 1.5, 1.9]);
  assert.deepEqual({ moved: near1.moved, unplaced: near1.unplaced }, { moved: 1, unplaced: 0 });
  near(near1.maxShift, 0.25);
});

test("alignWordsToSpeech: không từ nào bị đẩy qua cuối đoạn / cuối file", () => {
  const r = alignWordsToSpeechDetailed([w(0, 0.3, "a"), w(0.5, 0.8, "b"), w(21.5, 21.8, "c")], [{ start: 20, end: 22 }]);
  assert.ok(r.words.every((x) => x.start <= 22), JSON.stringify(r.words));
  assert.deepEqual(r.words.map((x) => x.start), [0, 0.5, 21.5]);
  const e = alignWordsToSpeechDetailed([w(9.9, 10.4, "a")], [{ start: 9.5, end: 10 }], { duration: 10 });
  assert.ok(e.words[0].end <= 10 && e.words[0].start <= 10 - 0.08 + 1e-9, JSON.stringify(e.words));
});

test("alignWordsToSpeech: fuzz - đủ từ, đơn điệu, >= 0,08 s, hữu hạn, trong file", () => {
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  for (let n = 0; n < 500; n++) {
    const duration = 20 + rnd() * 20;
    const sp = []; let t = rnd() * 3;
    while (t < duration - 1) { const l = 0.3 + rnd() * 4; sp.push({ start: t, end: Math.min(duration, t + l) }); t += l + 0.25 + rnd() * 2; }
    const words = []; let c = rnd() * 2;
    while (c < duration - 0.5 && words.length < 60) { const l = rnd() * 0.5; words.push({ start: c, end: c + l, text: "x" }); c += l + rnd() * 0.6; }
    const r = alignWordsToSpeechDetailed(words, sp, { duration });
    assert.equal(r.words.length, words.length);
    r.words.forEach((x, i) => {
      assert.ok(Number.isFinite(x.start) && Number.isFinite(x.end));
      assert.ok(x.end - x.start >= 0.08 - 1e-6);
      if (i) assert.ok(x.start >= r.words[i - 1].start - 1e-9);
      assert.ok(x.start <= duration + 1e-9);
      assert.ok(x.end <= Math.max(duration, x.start + 0.08) + 1e-6);
    });
    assert.ok(r.moved >= 0 && r.unplaced >= 0 && r.maxShift <= 0.6 + 1e-9);
  }
});

test("alignWordsToSpeech: không bao giờ bỏ từ đầu cụm; từ độ dài 0 được tối thiểu 0,08 s", () => {
  const speech = [{ start: 1, end: 2 }, { start: 4, end: 5 }];
  const words = [w(4.0, 4.0, "Chắc"), w(4.2, 4.5, "là")];
  const r = alignWordsToSpeech(words, speech);
  assert.deepEqual(r.map((x) => x.text), ["Chắc", "là"]);
  assert.ok(r[0].end - r[0].start >= 0.08 - 1e-9);
});

test("alignWordsToSpeech: từ nằm giữa hai đoạn thì thuộc đoạn trùm nhiều hơn; từ đã đúng chỗ thì giữ nguyên", () => {
  const speech = [{ start: 1, end: 2 }, { start: 2.2, end: 4 }];
  const r = alignWordsToSpeech([w(1.02, 1.8, "a"), w(1.9, 2.9, "b")], speech); // b: trùm 0.1 đoạn 1, 0.7 đoạn 2
  near(r[0].start, 1.02); near(r[0].end, 1.8);
  assert.ok(r[1].end <= 4.3 + 1e-9 && r[1].start >= 2.2 - 0.15 - 1e-9, `b = ${r[1].start}-${r[1].end}`);
});

test("alignWordsToSpeech: không có đoạn tiếng -> trả nguyên", () => {
  const words = [w(1, 1.2)];
  assert.deepEqual(alignWordsToSpeech(words, []), words);
});

test("alignWordsToSpeech: từ đầu một đoạn tiếng bị trễ <= 0,6 s thì kéo về lúc bắt đầu tiếng; trễ hơn thì giữ", () => {
  const speech = [{ start: 2.3, end: 6 }];
  const r = alignWordsToSpeech([w(2.8, 3.1, "Mắc"), w(3.2, 3.5, "cười")], speech);
  near(r[0].start, 2.3); near(r[1].start, 3.2);
  const far = alignWordsToSpeech([w(3.5, 3.8, "x")], speech);
  near(far[0].start, 3.5);
});

test("B2: từ không đặt được chỗ (unplaced) được đánh dấu placed:false trên chính từ; từ khác không có trường này", () => {
  const w = (start, end, text) => ({ start, end, text });
  const d = alignWordsToSpeechDetailed([w(0, 0.3, "Nhưng"), w(1.05, 1.3, "đối"), w(1.3, 1.6, "với")], [{ start: 1, end: 10 }]);
  assert.equal(d.unplaced, 1);
  assert.equal(d.words[0].placed, false);
  assert.ok(!("placed" in d.words[1]) && !("placed" in d.words[2]));
});

// ---- Task 21 (E3): cut-plan không giữ khoảng gần như lặng > 1,5 s (hơi thở, lách cách nhỏ làm silencedetect tưởng có tiếng) ----
import { writeFileSync } from "node:fs";
import { capLongPauses, MAX_PAUSE } from "../scripts/lib/silence.mjs";

function writeWav16(file, f, secs) {
  const n = Math.round(48000 * secs), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, f(i / 48000))) * 32767), 44 + i * 2);
  writeFileSync(file, b);
}
// lời 0–1 s, 3 s gần như lặng có hai tiếng thở/lách cách nhỏ (−35 dBFS, 50 ms) ở 1,9 và 2,9 s, lời 4–5 s
const breathy = (t) => (t < 1 || (t >= 4 && t < 5) ? 0.4 * Math.sin(2 * Math.PI * 300 * t) : (t >= 1.9 && t < 1.95) || (t >= 2.9 && t < 2.95) ? 0.025 * Math.sin(2 * Math.PI * 900 * t) : 0);

test("E3 cutPlan tam_su: 3 s gần như lặng xen tiếng thở không được giữ nguyên; còn ≤ 1,5 s (rút về keepGap)", async () => {
  assert.equal(MAX_PAUSE, 1.5);
  const d = mkdtempSync(join(tmpdir(), "sil-"));
  writeWav16(join(d, "voice.wav"), breathy, 5);
  for (const mode of ["tam_su", "gon"]) {
    const p = await cutPlan(d, mode);
    let gapKept = 0; // phần của 1–4 s còn giữ
    for (const k of p.keep) gapKept += Math.max(0, Math.min(k.end, 4) - Math.max(k.start, 1));
    assert.ok(gapKept <= MAX_PAUSE + 0.01, `${mode}: còn giữ ${gapKept} s của khoảng gần như lặng 3 s`);
    assert.ok(p.keep[0].start <= 0.001 && p.keep.at(-1).end >= 4.99, `${mode}: lời hai đầu giữ đủ ${JSON.stringify(p.keep)}`);
    assert.ok(Array.isArray(p.capped) && p.capped.length >= 1, `${mode}: báo chỗ đã rút ${JSON.stringify(p)}`);
  }
});

test("E3 capLongPauses (hàm thuần): chỉ rút khoảng gần như lặng dài hơn maxPause nằm TRONG đoạn giữ, chừa keepGap/2 mỗi bên", () => {
  // lưới 10 ms: lời 0–1 s (−12 dB), gần lặng 1–4 s (−45 dB), lời 4–5 s
  const dbs = Array.from({ length: 500 }, (_, k) => (k < 100 || k >= 400 ? -12 : -45));
  const r = capLongPauses([{ start: 0, end: 5 }], dbs, { threshold: -34, maxPause: 1.5, keepGap: 0.7 });
  assert.deepEqual(r.keep, [{ start: 0, end: 1.35 }, { start: 3.65, end: 5 }]);
  assert.deepEqual(r.capped, [{ start: 1, end: 4 }]);
  const short = capLongPauses([{ start: 0, end: 5 }], Array.from({ length: 500 }, (_, k) => (k < 100 || k >= 220 ? -12 : -45)), { threshold: -34, maxPause: 1.5, keepGap: 0.7 });
  assert.deepEqual(short.keep, [{ start: 0, end: 5 }], "khoảng 1,2 s ≤ 1,5 s: giữ nguyên");
});

test("Fix I3: cutPlan {cap:false} và CLI --no-cap giữ cách cắt cũ (không rút khoảng gần như lặng)", async () => {
  const d = mkdtempSync(join(tmpdir(), "sil-"));
  writeWav16(join(d, "voice.wav"), breathy, 5);
  const co = await cutPlan(d, "tam_su");
  const khong = await cutPlan(d, "tam_su", { cap: false });
  assert.ok(co.capped.length >= 1);
  assert.deepEqual(khong.capped, []);
  assert.ok(khong.keep.length < co.keep.length || khong.removedSeconds < co.removedSeconds, "không rút thì giữ nhiều hơn");
  const cli = JSON.parse(execFileSync(process.execPath, [join(import.meta.dirname, "..", "scripts", "cut-plan.mjs"), d, "--mode", "tam_su", "--no-cap"], { encoding: "utf8" }));
  assert.deepEqual(cli.keep, khong.keep);
  assert.equal(cli.cap, false);
  assert.equal(co.cap, true);
});

test("Lỗi 10 capLongPauses: không rút vào chữ nói nhỏ ở đầu câu (\"Úi\" 12,1–12,8 s của lời 'Clip 13 them', thấp hơn ngưỡng gần như lặng)", () => {
  // dạng năng lượng đo từ voice.wav thật (10 ms): lời to tới 11,0; tắt dần; nền ồn −49…−54 tới 12,1; "Úi" nói nhỏ −40…−45 tới 12,8;
  // rồi lời to lại. Ngưỡng gần như lặng −34,5 (p95 − 22) nên cả 11,05–12,81 dưới ngưỡng.
  const nen = [-49, -53, -51, -53, -54, -51, -51, -49, -50, -52];
  const ui = [-45, -41, -45, -43, -43, -44, -42, -40, -41, -41, -43, -47, -46];
  const dbs = Array.from({ length: 1400 }, (_, k) => {
    const t = k / 100;
    if (t < 10.95) return -13;
    if (t < 11.05) return -30;
    if (t < 12.1) return nen[k % nen.length];
    if (t < 12.8) return ui[Math.floor((t - 12.1) * 20) % ui.length];
    return -15;
  });
  const r = capLongPauses([{ start: 9, end: 14 }], dbs, { threshold: -34.5, maxPause: 1.5, keepGap: 0.18 });
  // mọi giây có chữ nhỏ 12,1–12,8 vẫn nằm trong đoạn giữ
  for (let t = 12.1; t < 12.8; t += 0.01) assert.ok(r.keep.some((k) => k.start <= t + 1e-9 && t < k.end), `rơi ${t.toFixed(2)} s: ${JSON.stringify(r.keep)}`);
  // nền thật (11,05–12,1 ≈ 1,05 s) không dài hơn 1,5 s → không rút gì
  assert.deepEqual(r.capped, []);
  // khoảng lặng thật dài vẫn bị rút như cũ, chừa lề trước chữ nhỏ
  const dai = dbs.map((d, k) => (k >= 1105 && k < 1210 ? d : d)).slice(0, 1105).concat(Array.from({ length: 200 }, (_, i) => nen[i % nen.length]), dbs.slice(1210));
  const r2 = capLongPauses([{ start: 9, end: 16 }], dai, { threshold: -34.5, maxPause: 1.5, keepGap: 0.18 });
  assert.equal(r2.capped.length, 1, JSON.stringify(r2));
  const uiStart = 11.05 + 2.0; // chữ nhỏ bắt đầu ngay sau 2,0 s nền
  for (let t = uiStart; t < uiStart + 0.7; t += 0.01) assert.ok(r2.keep.some((k) => k.start <= t + 1e-9 && t < k.end), `rơi ${t.toFixed(2)} s: ${JSON.stringify(r2.keep)}`);
  // ồn nền dao động (gió −42…−52) suốt 4 s cuối file, không giáp lời to phía sau: vẫn là lặng, vẫn bị rút
  const gio = [-43, -44, -48, -51, -51, -47, -46, -42, -39, -46, -43, -45, -46, -43, -46, -45, -47, -50, -49, -45, -42, -46, -48, -52];
  const duoi = Array.from({ length: 600 }, (_, k) => (k < 200 ? -14 : gio[Math.floor((k - 200) / 10) % gio.length]));
  const r3 = capLongPauses([{ start: 0, end: 6 }], duoi, { threshold: -34.5, maxPause: 1.5, keepGap: 0.18 });
  assert.equal(r3.capped.length, 1, JSON.stringify(r3));
  assert.ok(r3.capped[0].end - r3.capped[0].start > 3, JSON.stringify(r3));
});
