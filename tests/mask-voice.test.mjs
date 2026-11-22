import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { maskVoice, mergeRanges, goertzelAmp, TONE_DOWN_DB, FADE_SECONDS, EFFECT_FADE_SECONDS } from "../scripts/lib/mask-voice.mjs";
import { decode } from "../scripts/lib/cut-voice.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "mask-voice.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
function tmp() { const d = mkdtempSync(join(tmpdir(), "va-mask-")); roots.push(d); return d; }
const SR = 48000;
const db = (x) => 20 * Math.log10(x);

/** Tiếng "nói" giả: sine 440 Hz biên 0,5 dài `sec` giây, ghi bằng chính test (PCM16 mono 48 kHz). */
function writeTone(file, sec = 4, { freq = 440, amp = 0.5 } = {}) {
  const n = Math.round(sec * SR);
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(amp * Math.sin((2 * Math.PI * freq * i) / SR) * 32767), 44 + i * 2);
  writeFileSync(file, b);
}
const read = (f) => decode(f);
const slice = (a, s, e) => a.subarray(Math.round(s * SR), Math.round(e * SR));
const rms = (a) => { let t = 0; for (const x of a) t += x * x; return Math.sqrt(t / a.length); };
const maxStep = (a) => { let m = 0; for (let i = 1; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - a[i - 1])); return m; };
function setup(sec = 4, opts) {
  const d = tmp();
  const voice = join(d, "voice.wav");
  writeTone(voice, sec, opts);
  return { d, voice, out: join(d, "ra.wav") };
}

test("hằng số: lờ 15 ms ở hai mép, effect 10 ms, hạ 30 dB", () => {
  assert.equal(FADE_SECONDS, 0.015);
  assert.equal(EFFECT_FADE_SECONDS, 0.01);
  assert.equal(TONE_DOWN_DB, 30);
});

test("mergeRanges: gộp chồng/chạm nhau, sắp xếp, kiểm dạng và nằm trong file", () => {
  assert.deepEqual(mergeRanges([{ start: 2, end: 3 }, { start: 1, end: 2.5 }, { start: 5, end: 6 }], 10), [{ start: 1, end: 3 }, { start: 5, end: 6 }]);
  assert.deepEqual(mergeRanges([{ start: 1, end: 2 }, { start: 2, end: 3 }], 10), [{ start: 1, end: 3 }], "chạm nhau cũng gộp");
  for (const bad of [{ start: 3, end: 2 }, { start: "a", end: 2 }, { start: -1, end: 2 }, { start: 1, end: 11 }, { start: 11, end: 12 }, { start: NaN, end: 2 }, null, { start: 1 }]) {
    assert.throws(() => mergeRanges([bad], 10), /ranges|khoảng/i, JSON.stringify(bad));
  }
  assert.throws(() => mergeRanges([], 10), /ranges|khoảng/i);
  assert.throws(() => mergeRanges("x", 10), /ranges|khoảng/i);
});

test("beep: giọng gốc trong khoảng bị hạ ≥ 30 dB, có hiệu ứng ~1 kHz, độ dài giữ nguyên, 48 kHz mono", async () => {
  const { voice, out } = setup(4);
  const r = await maskVoice({ voice, ranges: [{ start: 1.5, end: 2.5 }], out });
  assert.equal(r.mode, "beep");
  assert.equal(r.out, out);
  assert.ok(Math.abs(r.duration - 4) < 0.002);
  assert.deepEqual(r.ranges, [{ start: 1.5, end: 2.5 }]);
  assert.equal(execFileSync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate,channels", "-of", "csv=p=0", out], { encoding: "utf8" }).trim(), "48000,1");
  const o = read(out);
  const orig = read(voice);
  assert.equal(o.length, orig.length);
  const inner = [1.5 + FADE_SECONDS + 0.005, 2.5 - FADE_SECONDS - 0.005];
  const a0 = goertzelAmp(slice(orig, ...inner), 440);
  const a1 = goertzelAmp(slice(o, ...inner), 440);
  assert.ok(db(a0 / Math.max(a1, 1e-9)) >= 30, `giọng gốc chỉ giảm ${db(a0 / a1).toFixed(1)} dB`);
  const fx = goertzelAmp(slice(o, ...inner), 1000);
  assert.ok(fx > 0.05, `hiệu ứng 1 kHz quá nhỏ (${fx})`);
  // mức hiệu ứng khớp mức lời xung quanh (lời RMS ≈ −9 dBFS): hiệu ứng nhỏ hơn lời, không "chói"
  assert.ok(rms(slice(o, ...inner)) < rms(slice(orig, 0.2, 1.0)), "hiệu ứng nhẹ hơn lời");
  // ngoài khoảng giữ nguyên
  assert.ok(Math.abs(o[Math.round(0.5 * SR) + 7] - orig[Math.round(0.5 * SR) + 7]) < 1e-6);
  assert.ok(Math.abs(o[Math.round(3.5 * SR) + 7] - orig[Math.round(3.5 * SR) + 7]) < 1e-6);
});

test("beep: không có tiếng lách tách ở hai mép (mép đặt lệch điểm 0 của sóng để cắt cụt sẽ nhảy ~0,4)", async () => {
  const { voice, out } = setup(4);
  const R = { start: 1.50057, end: 2.50057 }; // sin(2π·440·t) ≈ ±0,5 ở hai mép: nếu không mờ thì bước nhảy cỡ 0,4
  await maskVoice({ voice, ranges: [R], out });
  const o = read(out);
  for (const edge of [R.start, R.end]) {
    const step = maxStep(slice(o, edge - 0.04, edge + 0.04));
    assert.ok(step < 0.08, `bước nhảy ${step} ở mép ${edge}`);
  }
  assert.ok(maxStep(read(voice)) < 0.04, "xác nhận phép đo: tín hiệu gốc trơn");
});

test("beep với khoảng ngắn hơn 30 ms: mờ co lại, vẫn không lách tách và không lỗi", async () => {
  const { voice, out } = setup(2);
  await maskVoice({ voice, ranges: [{ start: 1, end: 1.02 }], out });
  const o = read(out);
  assert.ok(maxStep(slice(o, 0.95, 1.07)) < 0.08);
});

test("tone_down: hạ 30 dB có mờ mép, KHÔNG có hiệu ứng; độ dài giữ nguyên", async () => {
  const { voice, out } = setup(4);
  const r = await maskVoice({ voice, ranges: [{ start: 1, end: 2 }], out, mode: "tone_down" });
  assert.equal(r.mode, "tone_down");
  const o = read(out);
  const orig = read(voice);
  const inner = [1 + 0.03, 2 - 0.03];
  assert.ok(db(rms(slice(orig, ...inner)) / rms(slice(o, ...inner))) >= TONE_DOWN_DB - 0.2);
  assert.ok(goertzelAmp(slice(o, ...inner), 1000) < 0.002, "không có hiệu ứng 1 kHz");
  assert.ok(Math.abs(r.duration - 4) < 0.002);
  assert.ok(maxStep(slice(o, 0.96, 1.04)) < 0.04 && maxStep(slice(o, 1.96, 2.04)) < 0.04);
  const o2 = read((await maskVoice({ voice, ranges: [{ start: 1.50057, end: 2.50057 }], out: out.replace("ra.wav", "ra2.wav"), mode: "tone_down" })).out);
  assert.ok(maxStep(slice(o2, 1.46, 1.54)) < 0.04 && maxStep(slice(o2, 2.46, 2.54)) < 0.04);
});

test("cut: bỏ khoảng, trả danh sách khoảng đã bỏ (đã gộp) và các đoạn để dịch phụ đề; độ dài giảm đúng", async () => {
  const { voice, out } = setup(4);
  const r = await maskVoice({ voice, ranges: [{ start: 2, end: 2.5 }, { start: 1, end: 1.5 }, { start: 1.4, end: 1.6 }], out, mode: "cut" });
  assert.equal(r.mode, "cut");
  assert.deepEqual(r.ranges, [{ start: 1, end: 1.6 }, { start: 2, end: 2.5 }]);
  assert.deepEqual(r.removed, r.ranges);
  assert.ok(Math.abs(r.duration - 2.9) < 0.002, String(r.duration));
  assert.deepEqual(r.pieces.map((p) => [p.in, p.out, p.at]), [[0, 1, 0], [1.6, 2, 1], [2.5, 4, 1.4]]);
  const o = read(out);
  assert.equal(o.length, Math.round(2.9 * SR));
  assert.ok(maxStep(slice(o, 0.96, 1.04)) < 0.06, "chỗ nối cắt không lách tách");
});

test("ranges chồng nhau được gộp trước khi che (một hiệu ứng liền, không hai lần)", async () => {
  const { voice, out } = setup(4);
  const r = await maskVoice({ voice, ranges: [{ start: 1, end: 1.6 }, { start: 1.5, end: 2 }], out });
  assert.deepEqual(r.ranges, [{ start: 1, end: 2 }]);
});

test("nhiều khoảng: mỗi khoảng đều được che", async () => {
  const { voice, out } = setup(5);
  await maskVoice({ voice, ranges: [{ start: 1, end: 1.5 }, { start: 3, end: 3.5 }], out });
  const o = read(out);
  const orig = read(voice);
  for (const [s, e] of [[1.04, 1.46], [3.04, 3.46]]) assert.ok(db(goertzelAmp(slice(orig, s, e), 440) / Math.max(goertzelAmp(slice(o, s, e), 440), 1e-9)) >= 30);
});

test("--sfx của chủ kênh: lặp/cắt đúng độ dài khoảng, vào mức lời, có mờ 10 ms; file ngắn hơn khoảng vẫn đủ", async () => {
  const { d, voice, out } = setup(4);
  const sfx = join(d, "sfx.wav");
  writeTone(sfx, 0.2, { freq: 2000, amp: 0.9 }); // ngắn hơn khoảng 1 s -> phải lặp
  const r = await maskVoice({ voice, ranges: [{ start: 1, end: 2 }], out, sfx });
  assert.equal(r.effect, sfx);
  const o = read(out);
  const inner = [1.03, 1.97];
  assert.ok(goertzelAmp(slice(o, ...inner), 2000) > 0.05, "hiệu ứng của chủ kênh có mặt suốt khoảng (kể cả đoạn lặp)");
  assert.ok(goertzelAmp(slice(o, 1.7, 1.97), 2000) > 0.05, "đoạn cuối vẫn có (đã lặp)");
  assert.ok(goertzelAmp(slice(o, ...inner), 440) < 0.003);
  assert.ok(rms(slice(o, ...inner)) < 0.5 / Math.SQRT2, "không to hơn lời gốc dù file sfx biên 0,9");
  assert.ok(maxStep(slice(o, 0.96, 1.06)) < 0.12);
});

test("hiệu ứng có mờ 10 ms riêng ở hai đầu: sfx là mức một chiều (không tự mờ) vẫn không gây nhảy ở mép", async () => {
  const { d, voice, out } = setup(4);
  const sfx = join(d, "dc.wav");
  const n = SR; // 1 s mức không đổi 0,5
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(16384, 44 + i * 2);
  writeFileSync(sfx, b);
  await maskVoice({ voice, ranges: [{ start: 1.5, end: 2.5 }], out, sfx });
  const o = read(out);
  for (const edge of [1.5, 2.5]) {
    const step = maxStep(slice(o, edge - 0.04, edge + 0.04));
    assert.ok(step < 0.08, `bước nhảy ${step} ở mép ${edge}: hiệu ứng phải tự mờ vào/ra`);
  }
});

test("lỗi: file lời thiếu, khoảng ngoài file, --mode lạ, --sfx thiếu, --out trùng file lời, --out trong Drive/CloudStorage", async () => {
  const { d, voice, out } = setup(2);
  await assert.rejects(maskVoice({ voice: join(d, "khong-co.wav"), ranges: [{ start: 0, end: 1 }], out }), /Không thấy/);
  await assert.rejects(maskVoice({ voice, ranges: [{ start: 1, end: 5 }], out }), /ngoài/);
  await assert.rejects(maskVoice({ voice, ranges: [{ start: 0, end: 1 }], out, mode: "xoa" }), /mode/);
  await assert.rejects(maskVoice({ voice, ranges: [{ start: 0, end: 1 }], out, sfx: join(d, "khong-co.wav") }), /sfx|Không thấy/);
  await assert.rejects(maskVoice({ voice, ranges: [{ start: 0, end: 1 }], out: voice }), /trùng/);
  const drive = join(d, "CloudStorage", "GoogleDrive-x");
  await assert.rejects(maskVoice({ voice, ranges: [{ start: 0, end: 1 }], out: join(drive, "ra.wav") }), /Drive|CloudStorage/);
  assert.ok(!existsSync(drive) && !existsSync(out));
});

test("ghi nguyên tử: không để lại .part", async () => {
  const { d, voice, out } = setup(2);
  await maskVoice({ voice, ranges: [{ start: 0.5, end: 1 }], out });
  assert.deepEqual(readdirSync(d).filter((f) => f.includes(".part")), []);
});

test("CLI: --ranges json và @file, --mode, in {out, mode, ranges, duration}; sai đối số thoát 1", () => {
  const { d, voice, out } = setup(3);
  const rf = join(d, "r.json");
  writeFileSync(rf, JSON.stringify([{ start: 1, end: 1.5 }]));
  const a = spawnSync(process.execPath, [SCRIPT, voice, "--ranges", `@${rf}`, "--out", out], { encoding: "utf8" });
  assert.equal(a.status, 0, a.stderr);
  const j = JSON.parse(a.stdout);
  assert.deepEqual([j.out, j.mode, j.ranges], [out, "beep", [{ start: 1, end: 1.5 }]]);
  assert.ok(Math.abs(j.duration - 3) < 0.002);
  const b = spawnSync(process.execPath, [SCRIPT, voice, "--ranges", JSON.stringify([{ start: 1, end: 1.5 }]), "--out", join(d, "td.wav"), "--mode", "tone_down"], { encoding: "utf8" });
  assert.equal(JSON.parse(b.stdout).mode, "tone_down");
  assert.equal(spawnSync(process.execPath, [SCRIPT, voice, "--out", out], { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync(process.execPath, [SCRIPT, voice, "--ranges", "{hỏng", "--out", out], { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync(process.execPath, [SCRIPT, voice, "--ranges", "[]", "--out", out], { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" }).status, 1);
});
