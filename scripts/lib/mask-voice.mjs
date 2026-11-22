import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { probe } from "./media.mjs";
import { decode, encode, mixPieces, SAMPLE_RATE } from "./cut-voice.mjs";
import { isDrivePath } from "./risk-frames.mjs";

export const FADE_SECONDS = 0.015; // mờ hai mép khoảng bị che
export const EFFECT_FADE_SECONDS = 0.01; // mờ của chính hiệu ứng
export const TONE_DOWN_DB = 30;
export const MODES = ["beep", "tone_down", "cut"];
const FALLBACK_EFFECT_DB = -18; // dBFS RMS khi không đo được mức lời xung quanh
const SURROUND_SECONDS = 0.5;
const fail = (m) => new Error(m);
const r3 = (x) => Math.round(x * 1000) / 1000;
const rmsOf = (a, from, to) => { let t = 0; for (let i = from; i < to; i++) t += a[i] * a[i]; return to > from ? Math.sqrt(t / (to - from)) : 0; };

/** Biên độ của thành phần `freq` Hz trong `samples` (Goertzel/DFT một tần số). Dùng để đo trong test. */
export function goertzelAmp(samples, freq, sr = SAMPLE_RATE) {
  let re = 0, im = 0;
  const w = (2 * Math.PI * freq) / sr;
  for (let i = 0; i < samples.length; i++) { re += samples[i] * Math.cos(w * i); im -= samples[i] * Math.sin(w * i); }
  return (2 * Math.hypot(re, im)) / Math.max(1, samples.length);
}

/** Kiểm các khoảng {start,end} (giây, hữu hạn, 0 ≤ start < end, nằm trong file dài `duration`), sắp xếp và gộp khoảng chồng/chạm nhau. */
export function mergeRanges(ranges, duration) {
  if (!Array.isArray(ranges) || !ranges.length) throw fail("ranges phải là mảng [{start,end}] không rỗng");
  const list = ranges.map((r, i) => {
    if (!r || !Number.isFinite(r.start) || !Number.isFinite(r.end) || r.start < 0 || r.end <= r.start) throw fail(`ranges[${i}] không hợp lệ (cần số, 0 ≤ start < end): ${JSON.stringify(r)}`);
    if (r.start >= duration || r.end > duration + 0.001) throw fail(`khoảng ${r.start}–${r.end} (ranges[${i}]) nằm ngoài file (dài ${r3(duration)} s)`);
    return { start: r.start, end: Math.min(r.end, duration) };
  }).sort((a, b) => a.start - b.start);
  const out = [];
  for (const r of list) {
    const last = out.at(-1);
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end); else out.push({ ...r });
  }
  return out;
}

/** Tiếng "blip" sine 1 kHz tạo bằng ffmpeg lavfi, độ dài `seconds`, biên độ đơn vị (sẽ được chỉnh theo mức lời). */
function builtinBlip(seconds) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", `sine=frequency=1000:sample_rate=${SAMPLE_RATE}:duration=${Math.max(seconds, 0.05).toFixed(4)}`, "-f", "f32le", "-ac", "1", "-ar", String(SAMPLE_RATE), "pipe:1"], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw fail(`ffmpeg không tạo được tiếng blip: ${String(r.stderr).split("\n").slice(-2).join(" ")}`);
  return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length));
}

/**
 * Che tiếng trong các khoảng của file lời `voice` (chuyển 48 kHz mono):
 *  beep (mặc định): im lời trong khoảng (mờ 15 ms ở hai mép, nằm TRONG khoảng) và trộn hiệu ứng cùng độ dài, mờ 10 ms, mức RMS =
 *    mức lời xung quanh (0,5 s mỗi phía) − 6 dB, kẹp −30…−14 dBFS (không đo được thì −18 dBFS). Hiệu ứng mặc định là blip sine 1 kHz;
 *    `sfx` = file của chủ kênh, lặp/cắt đúng độ dài khoảng và đưa về cùng mức.
 *  tone_down: hạ 30 dB có mờ hai mép, không hiệu ứng.
 *  cut: bỏ hẳn khoảng (chéo mờ chỗ nối), trả `removed` và `pieces` để dời phụ đề (shift-times / remapTime).
 * Độ dài giữ nguyên với beep/tone_down. Ghi nguyên tử; từ chối --out trong Drive/CloudStorage hoặc trùng file lời.
 * Trả {out, mode, ranges (đã gộp), duration, effect?, removed?, pieces?}.
 */
export async function maskVoice({ voice, ranges, out, mode = "beep", sfx, forbid = [] } = {}) {
  if (!MODES.includes(mode)) throw fail(`mode phải là ${MODES.join(", ")} (nhận ${JSON.stringify(mode)})`);
  if (!voice || !existsSync(voice) || !statSync(voice).isFile()) throw fail(`Không thấy file lời: ${voice}`);
  if (!out) throw fail("Thiếu --out");
  if (resolve(out) === resolve(voice)) throw fail("--out không được trùng file lời gốc");
  if (isDrivePath(out, forbid)) throw fail(`Từ chối --out nằm trong Drive/CloudStorage: ${out}`);
  if (sfx !== undefined && (!existsSync(sfx) || !statSync(sfx).isFile())) throw fail(`Không thấy file hiệu ứng --sfx: ${sfx}`);
  const src = decode(voice);
  const dur = src.length / SAMPLE_RATE;
  const merged = mergeRanges(ranges, dur);
  const spans = merged.map((r) => [Math.round(r.start * SAMPLE_RATE), Math.min(src.length, Math.round(r.end * SAMPLE_RATE))]);
  mkdirSync(dirname(resolve(out)), { recursive: true });

  if (mode === "cut") {
    const pieces = [];
    let at = 0;
    for (const [a, b] of spans) { if (a > at) pieces.push({ src, start: at / SAMPLE_RATE, end: a / SAMPLE_RATE }); at = b; }
    if (at < src.length) pieces.push({ src, start: at / SAMPLE_RATE, end: src.length / SAMPLE_RATE });
    if (!pieces.length) throw fail("Các khoảng cần cắt trùm cả file: không còn gì để giữ");
    const mixed = mixPieces(pieces, { edgeFade: 0 });
    encode(mixed.samples, resolve(out), { loudnorm: false });
    return { out, mode, ranges: merged, removed: merged, pieces: mixed.pieces.map(({ in: i, out: o, at: a }) => ({ in: i, out: o, at: a })), duration: r3((await probe(resolve(out))).duration) };
  }

  const res = Float32Array.from(src);
  const target = mode === "tone_down" ? 10 ** (-TONE_DOWN_DB / 20) : 0;
  const owner = sfx ? decode(sfx) : null;
  const ownerRms = owner ? rmsOf(owner, 0, owner.length) : 0;
  if (sfx && ownerRms < 1e-6) throw fail(`File hiệu ứng --sfx im lặng hoặc không đọc được: ${sfx}`);
  const blip = mode === "beep" && !owner ? builtinBlip(Math.max(...spans.map(([a, b]) => b - a)) / SAMPLE_RATE) : null;
  const blipRms = blip ? rmsOf(blip, 0, blip.length) : 0;
  for (const [a, b] of spans) {
    const len = b - a;
    const fade = Math.min(Math.round(FADE_SECONDS * SAMPLE_RATE), Math.floor(len / 2));
    // mức lời xung quanh (đo trên bản gốc, ngoài khoảng)
    const w = Math.round(SURROUND_SECONDS * SAMPLE_RATE);
    const before = src.subarray(Math.max(0, a - w), a);
    const after = src.subarray(b, Math.min(src.length, b + w));
    const sum = rmsOf(before, 0, before.length) ** 2 * before.length + rmsOf(after, 0, after.length) ** 2 * after.length;
    const speech = Math.sqrt(sum / Math.max(1, before.length + after.length));
    const targetDb = speech > 1e-4 ? Math.min(-14, Math.max(-30, 20 * Math.log10(speech) - 6)) : FALLBACK_EFFECT_DB;
    const amp = 10 ** (targetDb / 20);
    const efade = Math.min(Math.round(EFFECT_FADE_SECONDS * SAMPLE_RATE), Math.floor(len / 2));
    for (let k = 0; k < len; k++) {
      let g = target;
      if (k < fade) g = 1 + (target - 1) * ((k + 0.5) / fade);
      else if (k >= len - fade) g = target + (1 - target) * ((k - (len - fade) + 0.5) / fade);
      let v = res[a + k] * g;
      if (mode === "beep") {
        let e = owner ? owner[k % owner.length] / ownerRms : blip[k % blip.length] / blipRms;
        e *= amp;
        if (k < efade) e *= (k + 0.5) / efade;
        else if (k >= len - efade) e *= (len - k - 0.5) / efade;
        v += e;
      }
      res[a + k] = Math.max(-1, Math.min(1, v));
    }
  }
  encode(res, resolve(out), { loudnorm: false });
  return { out, mode, ranges: merged, duration: r3((await probe(resolve(out))).duration), ...(mode === "beep" ? { effect: sfx ?? "builtin" } : {}) };
}
