import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { cutVoice, subtractRanges, buildKeep, mixPieces, prepareMusic, SAMPLE_RATE, CROSSFADE_SECONDS } from "../scripts/lib/cut-voice.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "cut-voice.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
function tmp() { const d = mkdtempSync(join(tmpdir(), "va-cv-")); roots.push(d); return d; }

/** WAV PCM16 mono 48 kHz do chính test ghi (không qua ffmpeg): mẫu n = f(n). */
function writeWav(file, samples) {
  const n = samples.length;
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  writeFileSync(file, b);
}
function readWav(file) {
  const out = execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", file, "-f", "f32le", "-ac", "1", "-ar", "48000", "pipe:1"], { maxBuffer: 1 << 28 });
  return new Float32Array(out.buffer, out.byteOffset, out.length / 4);
}
const info = (f) => execFileSync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate,channels", "-of", "csv=p=0", f], { encoding: "utf8" }).trim();

const N = 48000 * 4; // 4 giây
const ramp = (n) => Array.from({ length: n }, (_, i) => (i / n) * 0.9); // đơn điệu: dễ kiểm đúng mẫu
const sine = (n, f = 440, a = 0.5) => Array.from({ length: n }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / 48000));
function inbox(samples) {
  const dir = tmp();
  writeWav(join(dir, "voice.wav"), samples);
  return dir;
}

test("hằng số: 48 kHz, chéo mờ 10 ms", () => {
  assert.equal(SAMPLE_RATE, 48000);
  assert.equal(CROSSFADE_SECONDS, 0.01);
});

test("subtractRanges: trừ các khoảng bo, bỏ đoạn quá ngắn", () => {
  assert.deepEqual(subtractRanges([{ start: 0, end: 10 }], [{ start: 2, end: 3 }, { start: 8, end: 12 }]), [{ start: 0, end: 2 }, { start: 3, end: 8 }]);
  assert.deepEqual(subtractRanges([{ start: 0, end: 10 }], [{ start: -1, end: 11 }]), []);
  assert.deepEqual(subtractRanges([{ start: 5, end: 6 }], [{ start: 0, end: 2 }]), [{ start: 5, end: 6 }]);
  assert.deepEqual(subtractRanges([{ start: 0, end: 4 }], [{ start: 1, end: 3.95 }]), [{ start: 0, end: 1 }], "đoạn dư 0,05 s (≤ 0,1) bị bỏ");
  assert.deepEqual(buildKeep([{ start: 1, end: 9 }], { bo: [{ start: 4, end: 5 }], clamp: { start: 2, end: 8 } }), [{ start: 2, end: 4 }, { start: 5, end: 8 }]);
});

test("mixPieces: đúng từng mẫu ngoài vùng chéo mờ; độ dài = tổng độ dài các đoạn", () => {
  const src = Float32Array.from(ramp(N));
  const { samples, pieces } = mixPieces([{ src, start: 0.5, end: 1.0 }, { src, start: 2.0, end: 2.5 }], { edgeFade: 0 });
  assert.equal(samples.length, 48000);
  assert.deepEqual(pieces.map((p) => [p.in, p.out, p.at]), [[0.5, 1, 0], [2, 2.5, 0.5]]);
  const s0 = 24000, s1 = 96000;
  for (const k of [0, 1000, 12000, 23000, 23500]) assert.ok(Math.abs(samples[k] - src[s0 + k]) < 1e-6, `đoạn 1, mẫu ${k}`);
  for (const k of [24500, 25000, 36000, 47999]) assert.ok(Math.abs(samples[k] - src[s1 + (k - 24000)]) < 1e-6, `đoạn 2, mẫu ${k}`);
});

test("chỗ nối chéo mờ 10 ms theo công suất đều: không có bước nhảy (không 'tách')", () => {
  const src = Float32Array.from(sine(N));
  const { samples } = mixPieces([{ src, start: 0.5, end: 1.0 }, { src, start: 2.013, end: 2.5 }], { edgeFade: 0 });
  let maxStep = 0;
  for (let i = 23000; i < 25000; i++) maxStep = Math.max(maxStep, Math.abs(samples[i + 1] - samples[i]));
  // sine 440 Hz biên 0,5 tự nhiên nhảy tối đa ~0,0288 mỗi mẫu; nối thô sai pha sẽ nhảy cỡ biên độ (>0,2)
  assert.ok(maxStep < 0.06, `bước nhảy lớn nhất ${maxStep}`);
  const raw = [...src.slice(48000 - 5, 48000), ...src.slice(96624, 96624 + 5)];
  let rawStep = 0;
  for (let i = 0; i < raw.length - 1; i++) rawStep = Math.max(rawStep, Math.abs(raw[i + 1] - raw[i]));
  assert.ok(rawStep > 0.1, "nối thô (không chéo mờ) thì có bước nhảy — xác nhận phép đo bắt được lỗi");
});

const rms = (arr, from, to) => { let a = 0; for (let i = from; i < to; i++) a += arr[i] * arr[i]; return Math.sqrt(a / (to - from)); };
const db = (x) => 20 * Math.log10(x);

test("chéo mờ chạy thật (hai đoạn KHÔNG liền nhau, cùng pha): độ dài đúng bằng tổng các đoạn, RMS qua chỗ nối trong ±1 dB, không bước nhảy", () => {
  const src = Float32Array.from(sine(N)); // 440 Hz: cách nhau 0,5 s là tròn 220 chu kỳ -> cùng pha, tương quan cao
  const { samples } = mixPieces([{ src, start: 0.5, end: 1.0 }, { src, start: 1.5, end: 2.0 }], { edgeFade: 0 });
  assert.equal(samples.length, 24000 + 24000, "đúng tổng, không trừ phần chồng");
  const zone = [24000 - 240, 24000 + 240];
  const ratio = db(rms(samples, zone[0], zone[1])) - db(rms(src, 24000 + 24000 - 240, 24000 + 24000 + 240));
  assert.ok(Math.abs(ratio) <= 1, `RMS vùng nối lệch ${ratio.toFixed(2)} dB`);
  let diff = 0;
  for (let i = zone[0] - 50; i < zone[1] + 50; i++) diff = Math.max(diff, Math.abs(samples[i + 1] - samples[i]));
  assert.ok(diff < 0.04, `bước nhảy ${diff}`);
});

test("chéo mờ với hai đoạn KHÔNG tương quan (hai tần số khác nhau): RMS vùng nối vẫn trong ±1 dB (công suất đều)", () => {
  const a = Float32Array.from(sine(N, 440, 0.5));
  const b = Float32Array.from(sine(N, 713, 0.5));
  const { samples } = mixPieces([{ src: a, start: 0.5, end: 1.0 }, { src: b, start: 1.5, end: 2.0 }], { edgeFade: 0 });
  assert.equal(samples.length, 48000);
  const ratio = db(rms(samples, 24000 - 240, 24000 + 240)) - db(0.5 / Math.SQRT2);
  assert.ok(Math.abs(ratio) <= 1, `RMS vùng nối lệch ${ratio.toFixed(2)} dB`);
});

test("hai đoạn liền nhau cùng nguồn: chép thẳng (không chéo mờ), khớp từng mẫu", () => {
  const src = Float32Array.from(sine(N));
  const { samples } = mixPieces([{ src, start: 0.5, end: 1.0 }, { src, start: 1.0, end: 1.5 }], { edgeFade: 0 });
  for (let i = 0; i < 48000; i++) assert.ok(Math.abs(samples[i] - src[24000 + i]) < 1e-7, `mẫu ${i}`);
});

test("đoạn đầu/cuối file có fade biên ngắn; đoạn ngắn hơn 10 ms vẫn chạy", () => {
  const src = Float32Array.from(sine(N));
  const { samples } = mixPieces([{ src, start: 0.5, end: 1.0 }, { src, start: 1.2, end: 1.205 }, { src, start: 2, end: 2.4 }]);
  assert.equal(samples.length, 24000 + 240 + 19200);
  assert.ok(Math.abs(samples[0]) < 1e-3);
  assert.ok(Math.abs(samples[samples.length - 1]) < 1e-2);
  assert.ok(samples.every(Number.isFinite));
});

test("cutVoice: 48 kHz mono, độ dài đúng tổng các đoạn, trả {out, duration, pieces}", async () => {
  const dir = inbox(ramp(N));
  const out = join(tmp(), "loi.wav");
  const r = await cutVoice({ inbox: dir, keep: [{ start: 0.5, end: 1.0 }, { start: 2.0, end: 2.5 }], out, loudnorm: false });
  assert.equal(r.out, out);
  assert.ok(Math.abs(r.duration - 1.0) < 0.0005, String(r.duration));
  assert.equal(r.pieces.length, 2);
  assert.equal(info(out), "48000,1");
  const w = readWav(out);
  assert.ok(Math.abs(w.length - 48000) <= 2);
  assert.ok(Math.abs(w[12000] - (0.5 * 48000 + 12000) / N * 0.9) < 2e-3);
});

test("cutVoice với --bo: bỏ câu chủ kênh bảo bỏ; đoạn dư ≤ 0,1 s bị bỏ; không còn gì -> lỗi", async () => {
  const dir = inbox(ramp(N));
  const out = join(tmp(), "loi.wav");
  const r = await cutVoice({ inbox: dir, keep: [{ start: 0, end: 3 }], bo: [{ start: 1, end: 2 }], out, loudnorm: false });
  assert.deepEqual(r.pieces.map((p) => [p.in, p.out, p.at]), [[0, 1, 0], [2, 3, 1]]);
  assert.ok(Math.abs(r.duration - 2) < 0.0005);
  await assert.rejects(cutVoice({ inbox: dir, keep: [{ start: 0, end: 1 }], bo: [{ start: 0, end: 1 }], out, loudnorm: false }), /không còn đoạn nào/);
});

test("cutVoice nhiều thư mục inbox: mỗi đoạn có thể chỉ inbox riêng (tên cùng cấp hoặc đường dẫn)", async () => {
  const a = inbox(ramp(N));
  const b = inbox(sine(N));
  const out = join(tmp(), "loi.wav");
  const r = await cutVoice({ inbox: a, keep: [{ start: 0, end: 1 }, { start: 0, end: 1, inbox: b }], out, loudnorm: false });
  assert.ok(Math.abs(r.duration - 2) < 0.0005);
  assert.equal(r.pieces[1].inbox, b);
  const w = readWav(out);
  assert.ok(Math.abs(w[48000 + 10000] - 0.5 * Math.sin((2 * Math.PI * 440 * 10000) / 48000)) < 2e-3);
});

test("loudnorm mặc định bật: kết quả vẫn 48 kHz mono, độ dài giữ trong 20 ms", async () => {
  const dir = inbox(sine(N, 300, 0.2));
  const out = join(tmp(), "loi.wav");
  const r = await cutVoice({ inbox: dir, keep: [{ start: 0, end: 1.5 }, { start: 2, end: 3 }], out });
  assert.equal(info(out), "48000,1");
  assert.ok(Math.abs(readWav(out).length / 48000 - r.duration) < 0.02);
});

test("lỗi: thiếu voice.wav, keep rỗng/sai, mốc ngoài file, --out trùng voice.wav", async () => {
  const dir = tmp();
  await assert.rejects(cutVoice({ inbox: dir, keep: [{ start: 0, end: 1 }], out: join(tmp(), "x.wav") }), /voice\.wav/);
  const ok = inbox(ramp(N));
  const out = join(tmp(), "x.wav");
  await assert.rejects(cutVoice({ inbox: ok, keep: [], out }), /keep/);
  await assert.rejects(cutVoice({ inbox: ok, keep: [{ start: 2, end: 1 }], out }), /keep/);
  await assert.rejects(cutVoice({ inbox: ok, keep: [{ start: 10, end: 11 }], out }), /ngoài/);
  await assert.rejects(cutVoice({ inbox: ok, keep: [{ start: 0, end: 1 }], out: join(ok, "voice.wav") }), /voice\.wav/);
  assert.ok(!existsSync(out));
});

test("prepareMusic: nhạc ngắn hơn thì lặp, dài hơn thì cắt, đúng độ dài; không đổi mức", async () => {
  const d = tmp();
  const mp3 = join(d, "nhac.mp3");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=500:duration=2:sample_rate=44100", "-af", "volume=0.25", "-c:a", "libmp3lame", "-q:a", "2", mp3]);
  const out = join(d, "ra.mp3");
  const r = await prepareMusic({ music: mp3, length: 5, out });
  assert.ok(Math.abs(r.duration - 5) < 0.1, String(r.duration));
  const short = await prepareMusic({ music: mp3, length: 1, out: join(d, "ngan.mp3") });
  assert.ok(Math.abs(short.duration - 1) < 0.1);
  const mean = (f) => Number(/mean_volume: (-?[\d.]+)/.exec(spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", f, "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr)[1]);
  assert.ok(Math.abs(mean(out) - mean(mp3)) < 1.5, "không đổi mức âm lượng");
  await assert.rejects(prepareMusic({ music: join(d, "khong-co.mp3"), length: 5, out }), /Không thấy/);
  await assert.rejects(prepareMusic({ music: mp3, length: 0, out }), /length/);
});

test("CLI: cắt lời + --bo + nhạc; in {out, duration, pieces}; --keep @file; sai đối số thoát 1", () => {
  const dir = inbox(ramp(N));
  const d = tmp();
  const out = join(d, "loi.wav");
  const keepFile = join(d, "keep.json");
  writeFileSync(keepFile, JSON.stringify([{ start: 0, end: 3 }]));
  const mp3 = join(d, "nhac.mp3");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=500:duration=2", "-c:a", "libmp3lame", mp3]);
  const r = spawnSync(process.execPath, [SCRIPT, dir, "--keep", `@${keepFile}`, "--bo", JSON.stringify([{ start: 1, end: 2 }]), "--out", out, "--no-loudnorm", "--music", mp3, "--length", "4", "--out-music", join(d, "n.mp3")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.out, out);
  assert.ok(Math.abs(j.duration - 2) < 0.001);
  assert.equal(j.pieces.length, 2);
  assert.ok(Math.abs(j.music.duration - 4) < 0.1);
  assert.equal(spawnSync(process.execPath, [SCRIPT, dir, "--out", out], { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" }).status, 1);
  const music = spawnSync(process.execPath, [SCRIPT, "--music", mp3, "--length", "3", "--out-music", join(d, "m2.mp3")], { encoding: "utf8" });
  assert.equal(music.status, 0, music.stderr);
  assert.ok(Math.abs(JSON.parse(music.stdout).music.duration - 3) < 0.1);
});

test("kiểm tra bo và keep: NaN, thiếu trường, ngược, âm, ngoài file, chồng nhau -> lỗi tiếng Việt, không ghi file", async () => {
  const dir = inbox(ramp(N)); // 4 giây
  const out = join(tmp(), "x.wav");
  const K = [{ start: 0, end: 3 }];
  const go = (over) => cutVoice({ inbox: dir, keep: K, out, loudnorm: false, ...over });
  for (const bad of [{ start: 6, end: 3 }, { start: 3 }, { end: 3 }, { start: "a", end: 2 }, { start: NaN, end: 2 }, { start: -1, end: 2 }, { start: 1, end: 1 }, null, 5, { start: 10, end: 11 }, { start: 1, end: 9 }]) {
    await assert.rejects(go({ bo: [bad] }), /bo/, JSON.stringify(bad));
  }
  await assert.rejects(go({ keep: [{ start: 0, end: 9 }] }), /ngoài/);
  await assert.rejects(go({ keep: [{ start: 0, end: 2, bo: [{ start: 2, end: 1 }] }] }), /bo/);
  await assert.rejects(go({ bo: "không phải mảng" }), /bo/);
  assert.ok(!existsSync(out));
});

test("duration trả về là độ dài đo trên file đã ghi (kể cả sau loudnorm), kèm expectedDuration", async () => {
  const dir = inbox(sine(N, 300, 0.2));
  const out = join(tmp(), "loi.wav");
  const r = await cutVoice({ inbox: dir, keep: [{ start: 0, end: 1.5 }, { start: 2, end: 3 }], out });
  assert.equal(r.expectedDuration, 2.5);
  assert.ok(Math.abs(r.duration - readWav(out).length / 48000) < 0.0015);
});

test("từ chối --out / --out-music nằm trong Drive/CloudStorage", async () => {
  const dir = inbox(ramp(N));
  const drive = join(tmp(), "CloudStorage", "GoogleDrive-x");
  await assert.rejects(cutVoice({ inbox: dir, keep: [{ start: 0, end: 1 }], out: join(drive, "loi.wav") }), /Drive|CloudStorage/);
  await assert.rejects(prepareMusic({ music: join(dir, "voice.wav"), length: 1, out: join(drive, "n.mp3") }), /Drive|CloudStorage/);
  assert.ok(!existsSync(drive));
});

test("CLI: --clamp sai (NaN) và --bo hỏng thoát 1", () => {
  const dir = inbox(ramp(N));
  const out = join(tmp(), "loi.wav");
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, dir, "--out", out, "--no-loudnorm", ...a], { encoding: "utf8" });
  assert.equal(run("--keep", '[{"start":0,"end":1}]', "--clamp", "a,b").status, 1);
  assert.equal(run("--keep", '[{"start":0,"end":1}]', "--bo", "{hỏng").status, 1);
  assert.equal(run("--keep", '[{"start":0,"end":1}]', "--bo", '[{"start":3,"end":1}]').status, 1);
});

// ---- Task 19 (A3): khoảng nghỉ ở chỗ nối, (A15): một con số LUFS cho lời ----
import { VOICE_LUFS, quietAt } from "../scripts/lib/cut-voice.mjs";

test("A15: chuẩn lời là −16 LUFS (đo trên loi.wav của hai clip đã duyệt: −16,4)", () => {
  assert.equal(VOICE_LUFS, -16);
});

test("A3 mixPieces joinPause: chỗ nối không có lặng tự nhiên được chèn lặng cho đủ khoảng nghỉ, mờ mép, at dời theo", () => {
  const src = Float32Array.from(sine(N, 300, 0.5)); // tiếng liền, không có chỗ lặng
  const { samples, pieces } = mixPieces([{ src, start: 0, end: 1 }, { src, start: 2, end: 3 }], { joinPause: 0.4, edgeFade: 0 });
  assert.equal(samples.length, 48000 * 2 + Math.round(0.4 * 48000));
  assert.deepEqual(pieces.map((p) => p.at), [0, 1.4]);
  assert.equal(pieces[0].pauseAfter, 0.4);
  for (const k of [48000 + 10, 48000 + 9600, 48000 + 19190]) assert.equal(samples[k], 0, `mẫu ${k} trong khoảng lặng chèn`);
  assert.ok(Math.abs(samples[47999]) < 0.01, "đuôi đoạn trước mờ dần về 0");
  assert.ok(Math.abs(samples[48000 + 19200]) < 0.01, "đầu đoạn sau mờ từ 0");
  assert.ok(Math.abs(samples[48000 + 19200 + 2400] - src[96000 + 2400]) < 1e-6, "ngoài mép mờ: đúng từng mẫu");
});

test("A3 joinPause tính cả phần lặng sẵn có ở hai mép: đủ rồi thì không chèn, thiếu thì chỉ chèn phần thiếu", () => {
  const n = 48000 * 4;
  const src = Float32Array.from({ length: n }, (_, i) => { const t = i / 48000; return (t < 0.85 || (t > 2.1 && t < 3)) ? 0.5 * Math.sin(2 * Math.PI * 300 * t) : 0; });
  assert.ok(Math.abs(quietAt(src, 0, 48000, "tail") - 0.15) < 0.011);
  assert.ok(Math.abs(quietAt(src, 96000, 144000, "head") - 0.1) < 0.011);
  const a = mixPieces([{ src, start: 0, end: 1 }, { src, start: 2, end: 3 }], { joinPause: 0.24, edgeFade: 0 });
  assert.equal(a.samples.length, 96000, "0,15 + 0,10 ≥ 0,24: không chèn");
  assert.equal(a.pieces[0].pauseAfter, undefined);
  const b = mixPieces([{ src, start: 0, end: 1 }, { src, start: 2, end: 3 }], { joinPause: 0.4, edgeFade: 0 });
  const added = (b.samples.length - 96000) / 48000;
  assert.ok(Math.abs(added - 0.15) < 0.012, `chèn ${added}`);
});

test("A3 joinPause mặc định 0: không chèn gì (dự án cũ giữ nguyên), hai đoạn liền nhau cùng nguồn không bao giờ chèn", () => {
  const src = Float32Array.from(sine(N, 300, 0.5));
  assert.equal(mixPieces([{ src, start: 0, end: 1 }, { src, start: 2, end: 3 }]).samples.length, 96000);
  assert.equal(mixPieces([{ src, start: 0, end: 1 }, { src, start: 1, end: 2 }], { joinPause: 0.4 }).samples.length, 96000);
});

test("A3/A15 cutVoice: joinPause qua tới file, CLI --join-pause; có loudnorm thì in lufs đo được gần −16", async () => {
  const dir = inbox(sine(N, 300, 0.2));
  const out = join(tmp(), "loi.wav");
  const r = await cutVoice({ inbox: dir, keep: [{ start: 0, end: 1 }, { start: 2, end: 3 }], out, joinPause: 0.4 });
  assert.ok(Math.abs(r.expectedDuration - 2.4) < 0.002, JSON.stringify(r));
  assert.ok(Math.abs(r.pieces[1].at - 1.4) < 0.002);
  assert.ok(Number.isFinite(r.lufs) && Math.abs(r.lufs - VOICE_LUFS) <= 1, `lufs ${r.lufs}`);
  const out2 = join(tmp(), "loi2.wav");
  const c = spawnSync(process.execPath, [SCRIPT, dir, "--keep", JSON.stringify([{ start: 0, end: 1 }, { start: 2, end: 3 }]), "--out", out2, "--no-loudnorm", "--join-pause", "0.4"], { encoding: "utf8" });
  assert.equal(c.status, 0, c.stderr);
  assert.ok(Math.abs(JSON.parse(c.stdout).expectedDuration - 2.4) < 0.002);
  assert.equal(JSON.parse(c.stdout).lufs, undefined, "--no-loudnorm: không đo lufs");
  const bad = spawnSync(process.execPath, [SCRIPT, dir, "--keep", JSON.stringify([{ start: 0, end: 1 }]), "--out", out2, "--join-pause", "-1"], { encoding: "utf8" });
  assert.equal(bad.status, 1);
});

// ---- Task 21 (E3): điểm cắt tự lùi về khoảng lặng gần nhất trong ±0,25 s ----
import { snapToQuiet, SNAP_RADIUS } from "../scripts/lib/cut-voice.mjs";

/** "Chữ" giả: tiếng 300 Hz biên 0,4 trong các khoảng [a,b) giây, còn lại lặng tuyệt đối. */
const words = (spans, secs = 4) => Float32Array.from({ length: 48000 * secs }, (_, i) => { const t = i / 48000; return spans.some(([a, b]) => t >= a && t < b) ? 0.4 * Math.sin(2 * Math.PI * 300 * t) : 0; });
const loud = (arr, from, to) => rms(arr, Math.round(from * 48000), Math.round(to * 48000));

test("E3 snapToQuiet: điểm cắt lọt 0,1 s vào chữ kề thì lùi về khoảng lặng; cắt cụt đuôi chữ thì tiến ra khoảng lặng; đã lặng thì giữ", () => {
  assert.equal(SNAP_RADIUS, 0.25);
  const src = words([[0, 1.0], [1.3, 2.0]]); // chữ A 0–1, lặng 1,0–1,3, chữ B 1,3–2
  const lot = snapToQuiet(src, 1.4); // đuôi đoạn giữ lọt 0,1 s đầu chữ B
  assert.equal(lot.how, "lang");
  assert.ok(lot.t >= 1.15 && lot.t <= 1.3, `lùi về chỗ lặng trước chữ B: ${lot.t}`);
  const cut = snapToQuiet(src, 0.92); // cắt cụt 0,08 s cuối chữ A
  assert.equal(cut.how, "lang");
  assert.ok(cut.t >= 1.0 && cut.t <= 1.1, `tiến ra chỗ lặng sau chữ A: ${cut.t}`);
  assert.deepEqual(snapToQuiet(src, 1.15), { t: 1.15, moved: 0, how: "giu" });
  assert.ok(Math.abs(lot.moved - (lot.t - 1.4)) < 0.001);
});

test("E3 snapToQuiet: tiếng liền không lặng không trũng → giữ, báo khong_lang; có chỗ trũng sâu giữa hai chữ nói liền → giữa chỗ trũng", () => {
  const flat = Float32Array.from(sine(N, 300, 0.4));
  assert.deepEqual(snapToQuiet(flat, 1.5), { t: 1.5, moved: 0, how: "khong_lang" });
  const dip = Float32Array.from(sine(N, 300, 0.4)); // chỗ trũng −24 dB ở 1,60–1,64 (không xuống dưới −38 dBFS)
  for (let i = Math.round(1.6 * 48000); i < Math.round(1.64 * 48000); i++) dip[i] *= 0.06;
  const r = snapToQuiet(dip, 1.5);
  assert.equal(r.how, "trung");
  assert.ok(r.t >= 1.6 && r.t <= 1.64, String(r.t));
  assert.equal(snapToQuiet(flat, 1.5, { radius: 0.25 }).how, "khong_lang");
});

test("E3 snapToQuiet allow: mép trước một khoảng bo chỉ được lùi, mép sau chỉ được tiến (không bao giờ kéo câu bị bỏ trở lại)", () => {
  const src = words([[0, 1.0], [1.3, 2.0]]);
  // t = 0,95 trong đuôi chữ A: chỗ lặng gần nhất ở sau (1,0–1,3) nhưng allow before → không được tiến
  const r = snapToQuiet(src, 0.95, { allow: "before" });
  assert.ok(r.t <= 0.95, JSON.stringify(r));
  // t = 1,35 trong đầu chữ B, allow after: không được lùi về 1,25
  const a = snapToQuiet(src, 1.35, { allow: "after" });
  assert.ok(a.t >= 1.35, JSON.stringify(a));
});

test("E3 cutVoice: mép đoạn giữ lọt đầu chữ kề / cắt cụt đuôi chữ được dời về chỗ lặng; pieces có in/out mới và snap; --no-snap giữ nguyên", async () => {
  const dir = inbox([...words([[0, 1.0], [1.3, 2.3], [2.6, 3.5]])]);
  const out = join(tmp(), "loi.wav");
  // đoạn 1 lọt 0,1 s đầu chữ B; đoạn 2 bắt đầu cụt 0,1 s đầu chữ C
  const r = await cutVoice({ inbox: dir, keep: [{ start: 0, end: 1.4 }, { start: 2.7, end: 3.5 }], out, loudnorm: false });
  assert.ok(r.pieces[0].out <= 1.3 && r.pieces[0].out >= 1.0, `out đoạn 1 ${r.pieces[0].out}`);
  assert.ok(r.pieces[1].in >= 2.3 && r.pieces[1].in <= 2.6, `in đoạn 2 ${r.pieces[1].in}`);
  assert.ok(r.pieces[0].snap && r.pieces[0].snap.out < 0 && r.pieces[1].snap.in < 0, JSON.stringify(r.pieces));
  const w = readWav(out);
  const p1 = r.pieces[0].out; // phần cuối đoạn 1 (từ 1,0 s tới chỗ nối) phải lặng: không còn mẩu chữ B
  assert.ok(db(loud(w, 1.0, p1 - 0.006) + 1e-9) < -50, `đuôi đoạn 1 còn tiếng ${db(loud(w, 1.0, p1 - 0.006) + 1e-9)}`);
  const c0 = r.pieces[1].at + (2.6 - r.pieces[1].in); // chữ C bắt đầu đủ, không cụt
  assert.ok(db(loud(w, c0 + 0.005, c0 + 0.05)) > -15, "đầu chữ C còn nguyên");
  assert.ok(Array.isArray(r.snap?.khong_lang) && r.snap.moved === 2, JSON.stringify(r.snap));
  const raw = await cutVoice({ inbox: dir, keep: [{ start: 0, end: 1.4 }, { start: 2.7, end: 3.5 }], out, loudnorm: false, snap: false });
  assert.deepEqual(raw.pieces.map((p) => [p.in, p.out]), [[0, 1.4], [2.7, 3.5]]);
  const c = spawnSync(process.execPath, [SCRIPT, dir, "--keep", JSON.stringify([{ start: 0, end: 1.4 }]), "--out", out, "--no-loudnorm", "--no-snap"], { encoding: "utf8" });
  assert.equal(c.status, 0, c.stderr);
  assert.equal(JSON.parse(c.stdout).pieces[0].out, 1.4);
});

test("E3 cutVoice: mép do bo tạo ra chỉ dời ra xa câu bị bỏ; hai đoạn liền nhau cùng nguồn vẫn liền", async () => {
  const dir = inbox([...words([[0, 1.0], [1.3, 2.3], [2.6, 3.5]])]);
  const out = join(tmp(), "loi.wav");
  // bỏ chữ B; mốc bo lệch: bắt đầu 1,35 (sau đầu chữ B 0,05 s), kết thúc 2,25 (trước cuối chữ B 0,05 s)
  const r = await cutVoice({ inbox: dir, keep: [{ start: 0, end: 3.5 }], bo: [{ start: 1.35, end: 2.25 }], out, loudnorm: false });
  assert.ok(r.pieces[0].out <= 1.3, `mép trước bo lùi về trước chữ B: ${r.pieces[0].out}`);
  assert.ok(r.pieces[1].in >= 2.3, `mép sau bo tiến qua hết chữ B: ${r.pieces[1].in}`);
  const j = await cutVoice({ inbox: dir, keep: [{ start: 0, end: 1.7 }, { start: 1.7, end: 3.5 }], out, loudnorm: false });
  assert.equal(j.pieces[0].out, j.pieces[1].in, "liền nhau: cùng một điểm (không dời, không lặp, không hở)");
});

test("Lỗi 9: hai đoạn keep liền nhau cùng nguồn chồng nhau (8,05–9,04 và 9,0–14,2) → tự gộp thành một đoạn, không lỗi", async () => {
  const dir = inbox(ramp(N)); // 4 giây
  const out = join(tmp(), "gop.wav");
  const r = await cutVoice({ inbox: dir, keep: [{ start: 0.5, end: 2.04 }, { start: 2.0, end: 3.5 }], out, loudnorm: false, snap: false });
  assert.equal(r.pieces.length, 1, JSON.stringify(r.pieces));
  assert.deepEqual([r.pieces[0].in, r.pieces[0].out], [0.5, 3.5]);
  assert.equal(r.expectedDuration, 3);
  assert.deepEqual(r.gop, [{ keep: [0, 1], start: 0.5, end: 3.5 }]);
  // bo riêng của từng đoạn vẫn áp sau khi gộp
  const r2 = await cutVoice({ inbox: dir, keep: [{ start: 0.5, end: 2.04, bo: [{ start: 1, end: 1.2 }] }, { start: 2.0, end: 3.5, bo: [{ start: 3, end: 3.2 }] }], out, loudnorm: false, snap: false });
  assert.deepEqual(r2.pieces.map((p) => [p.in, p.out]), [[0.5, 1], [1.2, 3], [3.2, 3.5]]);
});

test("Lỗi 9: đoạn cùng nguồn không liền nhau mà chồng nhau → cắt phần chồng ở đoạn sau (không lặp tiếng), ghi lại, không lỗi", async () => {
  const dir = inbox(ramp(N));
  const other = inbox(sine(N, 300, 0.2));
  const out = join(tmp(), "chong.wav");
  const r = await cutVoice({ inbox: dir, keep: [{ start: 0, end: 2 }, { start: 0, end: 1, inbox: other }, { start: 1.5, end: 3 }], out, loudnorm: false, snap: false });
  assert.deepEqual(r.pieces.map((p) => [p.in, p.out]), [[0, 2], [0, 1], [2, 3]]);
  assert.deepEqual(r.chong, [{ keep: 2, start: 1.5, end: 2, voi: 0 }]);
  // nằm trọn trong đoạn trước → bỏ hẳn đoạn đó
  const r2 = await cutVoice({ inbox: dir, keep: [{ start: 0, end: 2 }, { start: 0, end: 1, inbox: other }, { start: 0.5, end: 1.5 }], out, loudnorm: false, snap: false });
  assert.deepEqual(r2.pieces.map((p) => [p.in, p.out]), [[0, 2], [0, 1]]);
  assert.deepEqual(r2.chong, [{ keep: 2, start: 0.5, end: 1.5, voi: 0, bo_ca_doan: true }]);
});
