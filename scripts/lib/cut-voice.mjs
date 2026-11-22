import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { probe } from "./media.mjs";
import { isDrivePath } from "./risk-frames.mjs";

export const SAMPLE_RATE = 48000;
export const CROSSFADE_SECONDS = 0.01;
export const EDGE_FADE_SECONDS = 0.005;
export const MIN_PIECE_SECONDS = 0.1;
/** Chuẩn độ to của lời đã cắt (`media/loi.wav`): −16 LUFS. Đo trên loi.wav của hai clip đã duyệt (2612-01, 2611-01): −16,4. */
export const VOICE_LUFS = -16;
const LOUDNORM = `loudnorm=I=${VOICE_LUFS}:TP=-2:LRA=11`;
/** Ngưỡng "lặng" khi đo khoảng nghỉ sẵn có ở mép đoạn: cùng ngưỡng với detectSpeech (−38 dBFS), cửa sổ 10 ms. */
export const QUIET_DB = -38;
const QUIET_WINDOW = 0.01;

const r3 = (x) => Math.round(x * 1000) / 1000;
const fail = (m) => new Error(m);

/** Trừ các khoảng `bo` khỏi từng đoạn của `ranges` ({start,end,…}); đoạn còn lại ≤ minLen giây bị bỏ. */
export function subtractRanges(ranges, bo = [], { minLen = MIN_PIECE_SECONDS } = {}) {
  const minus = (r) => bo.reduce((acc, b) => acc.flatMap((x) => (b.end <= x.start || b.start >= x.end ? [x] : [{ ...x, start: x.start, end: Math.min(x.end, b.start) }, { ...x, start: Math.max(x.start, b.end), end: x.end }])), [r]);
  return ranges.flatMap(minus).filter((x) => x.end - x.start > minLen);
}

/** Danh sách đoạn giữ: kẹp vào `clamp` ({start,end}, ví dụ ranh giới cảnh) rồi trừ `bo`. */
export function buildKeep(keep, { bo = [], clamp, minLen = MIN_PIECE_SECONDS } = {}) {
  const clamped = clamp ? keep.map((k) => ({ ...k, start: Math.max(k.start, clamp.start), end: Math.min(k.end, clamp.end) })) : keep;
  return subtractRanges(clamped, bo, { minLen });
}

/**
 * Số giây lặng liền ở đầu (`side` = "head") hay đuôi ("tail") của khoảng mẫu [s, e) của `src`: đếm từng cửa sổ 10 ms có RMS
 * dưới `QUIET_DB`, dừng ở cửa sổ đầu tiên có tiếng.
 */
export function quietAt(src, s, e, side, { quietDb = QUIET_DB } = {}) {
  const W = Math.round(QUIET_WINDOW * SAMPLE_RATE);
  const lim = (10 ** (quietDb / 20)) ** 2;
  let n = 0;
  for (let k = 0; (k + 1) * W <= e - s; k++) {
    const a = side === "head" ? s + k * W : e - (k + 1) * W;
    let sum = 0;
    for (let i = a; i < a + W; i++) sum += src[i] * src[i];
    if (sum / W >= lim) break;
    n += W;
  }
  return n / SAMPLE_RATE;
}

/**
 * Ghép các đoạn thành MỘT dòng mẫu 48 kHz, chính xác từng mẫu: mỗi đoạn {src: Float32Array, start, end} (giây của nguồn).
 * Chỗ nối giữa hai đoạn không liền nhau được chéo mờ `crossfade` giây, đặt đối xứng quanh điểm nối: đọc thêm nửa đoạn
 * chéo mờ từ phần nguồn nằm NGOÀI hai đoạn (có thể là vài ms của câu bị `bo`, nhỏ dần ≤ −3 dB). Không trừ phần chồng, nên độ dài
 * tổng đúng bằng tổng độ dài các đoạn và mốc `at` không lệch. Luật chéo mờ: công suất đều (cos/sin) cho hai bên không tương quan;
 * khi hai bên tương quan cao (cùng pha) dùng đường thẳng giữ biên độ, để chỗ nối không phồng +3 dB. Hai đoạn liền nhau trong cùng nguồn thì chép thẳng. Đầu đoạn đầu và cuối đoạn cuối mờ `edgeFade` giây.
 * `joinPause` (giây, mặc định 0 = không chèn): khoảng nghỉ tối thiểu ở mỗi chỗ nối giữa hai đoạn không liền nhau. Phần lặng sẵn có ở đuôi
 * đoạn trước và đầu đoạn sau (quietAt) được tính vào; thiếu bao nhiêu thì chèn bấy nhiêu mẫu lặng, đuôi đoạn trước và đầu đoạn sau
 * mờ `crossfade` giây (không chéo mờ ở chỗ đó). Khi chèn, độ dài tổng = tổng các đoạn + phần chèn, và đoạn trước có `pauseAfter` (giây chèn).
 * Trả {samples, pieces:[{in, out, at, pauseAfter?, …phần còn lại của đoạn trừ src}]} (at tính theo giây trên timeline đã cắt).
 */
export function mixPieces(input, { crossfade = CROSSFADE_SECONDS, edgeFade = EDGE_FADE_SECONDS, joinPause = 0 } = {}) {
  const sr = SAMPLE_RATE;
  if (!(Number.isFinite(joinPause) && joinPause >= 0)) throw fail(`joinPause phải là số giây ≥ 0 (nhận ${joinPause})`);
  const items = input.map((p) => {
    const lim = p.src.length;
    const s = Math.max(0, Math.round(p.start * sr));
    const e = Math.min(lim, Math.round(p.end * sr));
    return { ...p, s, e, len: e - s };
  });
  const joined = (A, B) => A.src === B.src && A.e === B.s;
  const gaps = items.map((A, i) => {
    const B = items[i + 1];
    if (!B || joinPause <= 0 || joined(A, B)) return 0;
    const have = quietAt(A.src, A.s, A.e, "tail") + quietAt(B.src, B.s, B.e, "head");
    return Math.max(0, Math.round((joinPause - have) * sr));
  });
  const total = items.reduce((a, p, i) => a + p.len + gaps[i], 0);
  const out = new Float32Array(total);
  const pieces = [];
  let at = 0;
  for (const [i, p] of items.entries()) {
    out.set(p.src.subarray(p.s, p.e), at);
    const { src, start, end, s, e, len, ...rest } = p;
    pieces.push({ in: start, out: end, at: r3(at / sr), ...rest, ...(gaps[i] ? { pauseAfter: r3(gaps[i] / sr) } : {}) });
    p.at = at;
    at += len + gaps[i];
  }
  const X = Math.round(crossfade * sr);
  for (let i = 0; i + 1 < items.length; i++) {
    const A = items[i];
    const B = items[i + 1];
    if (joined(A, B)) continue; // liền nhau: không cần chéo mờ
    if (gaps[i]) { // có lặng chèn: mờ ra đuôi A, mờ vào đầu B
      const fa = Math.min(X, A.len), fb = Math.min(X, B.len);
      for (let k = 0; k < fa; k++) out[A.at + A.len - 1 - k] *= (k + 0.5) / fa;
      for (let k = 0; k < fb; k++) out[B.at + k] *= (k + 0.5) / fb;
      continue;
    }
    const x = Math.min(X, 2 * Math.floor(Math.min(A.len, B.len) / 2));
    if (x < 2) continue;
    const half = x / 2;
    const J = B.at;
    const wa = new Float32Array(x);
    const wb = new Float32Array(x);
    let saa = 0, sbb = 0, sab = 0;
    for (let k = 0; k < x; k++) {
      const ia = A.e - half + k;
      const ib = B.s - half + k;
      wa[k] = ia >= 0 && ia < A.src.length ? A.src[ia] : 0;
      wb[k] = ib >= 0 && ib < B.src.length ? B.src[ib] : 0;
      saa += wa[k] * wa[k]; sbb += wb[k] * wb[k]; sab += wa[k] * wb[k];
    }
    const corr = saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
    const linear = corr > 0.5; // cùng pha: giữ biên độ; không tương quan: giữ công suất
    for (let k = 0; k < x; k++) {
      const t = (k + 0.5) / x;
      const ga = linear ? 1 - t : Math.cos(t * (Math.PI / 2));
      const gb = linear ? t : Math.sin(t * (Math.PI / 2));
      out[J - half + k] = wa[k] * ga + wb[k] * gb;
    }
  }
  const F = Math.min(Math.round(edgeFade * sr), Math.floor(total / 2));
  for (let k = 0; k < F; k++) {
    out[k] *= (k + 0.5) / F;
    out[total - 1 - k] *= (k + 0.5) / F;
  }
  return { samples: out, pieces };
}

export function decode(file) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", file, "-f", "f32le", "-ac", "1", "-ar", String(SAMPLE_RATE), "pipe:1"], { maxBuffer: Infinity });
  if (r.status !== 0) throw fail(`Không đọc được ${file}: ${String(r.stderr).split("\n").slice(-3).join(" ")}`);
  return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length));
}

export function encode(samples, out, { loudnorm }) {
  const tmp = `${out}.part`;
  const filters = loudnorm ? [LOUDNORM, `aresample=${SAMPLE_RATE}`] : [];
  const args = ["-hide_banner", "-loglevel", "error", "-y", "-f", "f32le", "-ar", String(SAMPLE_RATE), "-ac", "1", "-i", "pipe:0",
    ...(filters.length ? ["-af", filters.join(",")] : []), "-ac", "1", "-ar", String(SAMPLE_RATE), "-c:a", "pcm_s16le", "-f", "wav", tmp];
  const r = spawnSync("ffmpeg", args, { input: Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength), maxBuffer: 1 << 26 });
  if (r.status !== 0) { rmSync(tmp, { force: true }); throw fail(`ffmpeg ghi ${out} lỗi: ${String(r.stderr).split("\n").slice(-3).join(" ")}`); }
  renameSync(tmp, out);
}

/**
 * Dựng MỘT file lời đã cắt từ voice.wav của thư mục inbox và danh sách đoạn giữ `keep` ([{start,end,inbox?,bo?}] giây của nguồn;
 * `inbox` riêng cho đoạn lấy từ thư mục khác: đường dẫn, hoặc tên thư mục cùng cấp với `inbox`). `bo` (toàn cục hoặc theo đoạn) =
 * các câu bỏ khỏi lời; đoạn còn lại ≤ 0,1 s bị bỏ; `clamp` kẹp đoạn vào ranh giới cảnh. Kết quả 48 kHz mono PCM16, chuẩn hoá
 * loudnorm (I = VOICE_LUFS = −16, TP=-2, LRA=11) trừ khi `loudnorm: false`; `joinPause` như mixPieces. Trả {out, duration, expectedDuration,
 * lufs? (đo trên file đã ghi, chỉ khi có loudnorm), pieces:[{in,out,at,pauseAfter?,inbox?}]}.
 */
const isRange = (r) => !!r && typeof r === "object" && Number.isFinite(r.start) && Number.isFinite(r.end) && r.start >= 0 && r.end > r.start;

function checkBo(list, label, durationOf) {
  if (!Array.isArray(list)) throw fail(`${label} phải là mảng [{start,end}]`);
  list.forEach((b, i) => {
    if (!isRange(b)) throw fail(`${label}[${i}] không hợp lệ (cần số, 0 ≤ start < end): ${JSON.stringify(b)}`);
    if (durationOf && (b.start >= durationOf || b.end > durationOf + 0.001)) throw fail(`${label}[${i}] ${b.start}–${b.end} nằm ngoài file (dài ${r3(durationOf)} s)`);
  });
}

/** Độ to tích hợp (LUFS) của một file, đo bằng ffmpeg ebur128; không đọc được thì null. */
export function measureLufs(file) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  const m = /Summary:[\s\S]*?I:\s*(-?[\d.]+)\s*LUFS/.exec(String(r.stderr));
  return m ? Number(m[1]) : null;
}

export async function cutVoice({ inbox, keep, bo = [], clamp, out, loudnorm = true, crossfade, edgeFade, joinPause = 0, forbid = [] } = {}) {
  if (!inbox) throw fail("Thiếu thư mục inbox");
  if (!out) throw fail("Thiếu --out");
  if (!Array.isArray(keep) || !keep.length) throw fail("keep phải là mảng [{start,end}] không rỗng");
  keep.forEach((k, i) => {
    if (!k || !Number.isFinite(k.start) || !Number.isFinite(k.end) || k.start < 0 || k.end <= k.start) throw fail(`keep[${i}] không hợp lệ (cần 0 ≤ start < end): ${JSON.stringify(k)}`);
  });
  if (isDrivePath(out, forbid)) throw fail(`Từ chối --out nằm trong Drive/CloudStorage: ${out}. Ghi vào thư mục dự án trong workDir.`);
  if (clamp !== undefined && !(Number.isFinite(clamp.start) && Number.isFinite(clamp.end) && clamp.end > clamp.start)) throw fail(`clamp không hợp lệ: ${JSON.stringify(clamp)} (cần start,end là số, start < end)`);
  checkBo(bo, "bo", null);
  const dirOf = (name) => (name === undefined ? inbox : isAbsolute(name) || existsSync(name) ? name : join(dirname(inbox), name));
  const voiceOf = (name) => join(dirOf(name), "voice.wav");
  const outAbs = resolve(out);
  const cache = new Map();
  const source = (name) => {
    const f = voiceOf(name);
    if (!existsSync(f)) throw fail(`Không thấy voice.wav: ${f} (chạy clean-voice.mjs trước)`);
    if (!cache.has(f)) cache.set(f, decode(f));
    return cache.get(f);
  };
  for (const k of keep) if (resolve(voiceOf(k.inbox)) === outAbs) throw fail("--out không được trùng voice.wav nguồn");

  const input = [];
  const spans = new Map();
  for (const [i, k] of keep.entries()) {
    const src = source(k.inbox);
    const dur = src.length / SAMPLE_RATE;
    if (k.start >= dur || k.end > dur + 0.001) throw fail(`keep[${i}] ${k.start}–${k.end} nằm ngoài file ${voiceOf(k.inbox)} (dài ${r3(dur)} s)`);
    const { bo: own = [], ...rest } = k;
    checkBo(own, `keep[${i}].bo`, dur);
    checkBo(bo, "bo", dur);
    const key = resolve(voiceOf(k.inbox));
    for (const o of spans.get(key) ?? []) if (k.start < o.end - 1e-6 && o.start < k.end - 1e-6) throw fail(`keep[${i}] ${k.start}–${k.end} chồng lên đoạn ${o.start}–${o.end} cùng nguồn (sẽ lặp tiếng)`);
    spans.set(key, [...(spans.get(key) ?? []), { start: k.start, end: k.end }]);
    for (const piece of buildKeep([{ ...rest, end: Math.min(k.end, dur) }], { bo: [...bo, ...own], clamp })) input.push({ ...piece, src });
  }
  if (!input.length) throw fail("Sau khi trừ các khoảng bo không còn đoạn nào để giữ");
  const { samples, pieces } = mixPieces(input, { joinPause, ...(crossfade !== undefined ? { crossfade } : {}), ...(edgeFade !== undefined ? { edgeFade } : {}) });
  mkdirSync(dirname(outAbs), { recursive: true });
  encode(samples, outAbs, { loudnorm });
  const expectedDuration = r3(samples.length / SAMPLE_RATE);
  const duration = r3((await probe(outAbs)).duration);
  return { out, duration, expectedDuration, ...(loudnorm ? { lufs: measureLufs(outAbs) } : {}), pieces };
}

/** Chuẩn bị nhạc nền: lặp nếu ngắn hơn `length`, cắt đúng `length` giây, KHÔNG đổi mức (khuôn đặt level_db). Ghi mp3. */
export async function prepareMusic({ music, length, out, forbid = [] } = {}) {
  if (!music || !existsSync(music) || !statSync(music).isFile()) throw fail(`Không thấy file nhạc: ${music}`);
  if (!(Number.isFinite(length) && length > 0)) throw fail(`length phải là số giây > 0 (nhận ${length})`);
  if (!out) throw fail("Thiếu --out-music");
  if (isDrivePath(out, forbid)) throw fail(`Từ chối --out-music nằm trong Drive/CloudStorage: ${out}`);
  const tmp = `${resolve(out)}.part`;
  mkdirSync(dirname(resolve(out)), { recursive: true });
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-stream_loop", "-1", "-i", music, "-t", String(length), "-vn", "-c:a", "libmp3lame", "-q:a", "2", "-f", "mp3", tmp]);
  if (r.status !== 0) { rmSync(tmp, { force: true }); throw fail(`ffmpeg chuẩn bị nhạc lỗi: ${String(r.stderr).split("\n").slice(-3).join(" ")}`); }
  renameSync(tmp, resolve(out));
  return { out, duration: r3((await probe(out)).duration) };
}
