import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { probe } from "./media.mjs";
import { isDrivePath } from "./risk-frames.mjs";

export const SAMPLE_RATE = 48000;
export const CROSSFADE_SECONDS = 0.01;
export const EDGE_FADE_SECONDS = 0.005;
export const MIN_PIECE_SECONDS = 0.1;
/** Chuẩn độ to của lời đã cắt (`media/loi.wav`): −16 LUFS. Đo trên clip mẫu: −16,4. */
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

/** Độ dài cửa sổ đo năng lượng (giây) khi dò chỗ lặng quanh điểm cắt. */
export const SNAP_WINDOW = 0.01;
/** Bán kính dò chỗ lặng quanh mỗi điểm cắt (E3): ±0,25 s. */
export const SNAP_RADIUS = 0.25;
/** Điểm cắt dời vào sâu trong khoảng lặng tối đa chừng này (không quá nửa khoảng lặng). */
export const SNAP_INSET = 0.05;
/** Khoảng lặng ít nhất 2 cửa sổ (20 ms) mới tính; không có thì nhận "chỗ trũng" thấp hơn trung vị ≥ 12 dB. */
export const SNAP_MIN_QUIET = 2;
export const SNAP_DIP_DB = 12;

/** dB RMS của cửa sổ thứ k (lưới cố định SNAP_WINDOW từ mẫu 0); ngoài file = −Infinity. */
function windowDb(src, k, W) {
  const a = k * W;
  if (a < 0 || a + W > src.length) return -Infinity;
  let sum = 0;
  for (let i = a; i < a + W; i++) sum += src[i] * src[i];
  return 10 * Math.log10(sum / W + 1e-12);
}

/**
 * Dời một điểm cắt `t` (giây của `src`) về khoảng lặng gần nhất trong ±`radius` (E3: không cắt giữa chữ, không lọt đuôi chữ kề).
 * Đo RMS từng cửa sổ 10 ms; "lặng" = dưới `quietDb` (−38 dBFS, như detectSpeech), ít nhất 20 ms liền.
 *  - `t` đã nằm trong cửa sổ lặng → giữ (`how: "giu"`).
 *  - Có khoảng lặng trong bán kính → điểm mới ở mép gần của khoảng đó, lùi vào trong tối đa 0,05 s (không quá nửa khoảng)
 *    (`how: "lang"`); hai khoảng cách đều thì theo `prefer` ("before" = lùi về trước, "after" = tiến về sau).
 *  - Không có: cửa sổ thấp nhất mà thấp hơn trung vị vùng dò ≥ 12 dB (chỗ trũng giữa hai chữ nói liền) → giữa cửa sổ đó (`how: "trung"`);
 *    không có chỗ trũng → giữ nguyên, `how: "khong_lang"` (người dựng nghe lại chỗ đó).
 * `allow`: "both" (mặc định), "before" (chỉ được lùi: mép trước một khoảng `bo`), "after" (chỉ được tiến: mép sau một khoảng `bo`).
 * Trả {t, moved, how}.
 */
export function snapToQuiet(src, t, { radius = SNAP_RADIUS, quietDb = QUIET_DB, prefer = "before", allow = "both" } = {}) {
  const sr = SAMPLE_RATE;
  const W = Math.round(SNAP_WINDOW * sr);
  const ts = Math.round(t * sr);
  const R = Math.round(radius * sr);
  const k0 = Math.floor(ts / W);
  const res = (x, how) => ({ t: Math.round((x / sr) * 1e6) / 1e6, moved: r3(x / sr - t), how });
  if (windowDb(src, k0, W) < quietDb) return { t, moved: 0, how: "giu" };
  const lo = Math.max(0, Math.floor((ts - R) / W));
  const hi = Math.min(Math.floor(src.length / W) - 1, Math.floor((ts + R) / W));
  const db = new Map();
  for (let k = lo; k <= hi; k++) db.set(k, windowDb(src, k, W));
  const okDir = (x) => (allow === "before" ? x <= ts : allow === "after" ? x >= ts : true);
  const cands = [];
  for (let k = lo; k <= hi;) {
    if (!(db.get(k) < quietDb)) { k++; continue; }
    let e = k;
    while (e + 1 <= hi && db.get(e + 1) < quietDb) e++;
    if (e - k + 1 >= SNAP_MIN_QUIET) {
      const a = k * W, b = (e + 1) * W, inset = Math.min(Math.round(SNAP_INSET * sr), Math.floor((b - a) / 2));
      const x = a > ts ? a + inset : b - inset; // khoảng sau t: vào từ mép đầu; khoảng trước t: lùi từ mép cuối
      if (okDir(x) && Math.abs(x - ts) <= R + W) cands.push(x);
    }
    k = e + 1;
  }
  if (cands.length) {
    const tie = (x) => (prefer === "after" ? (x >= ts ? 0 : 1) : (x <= ts ? 0 : 1));
    const best = cands.reduce((b, x) => (Math.abs(x - ts) < Math.abs(b - ts) || (Math.abs(x - ts) === Math.abs(b - ts) && tie(x) < tie(b)) ? x : b));
    return res(best, "lang");
  }
  const vals = [...db.values()].filter(Number.isFinite).sort((a, b) => a - b);
  if (vals.length >= 5) {
    const med = vals[Math.floor(vals.length / 2)];
    let bk = null;
    for (const [k, v] of db) if (Number.isFinite(v) && okDir(k * W + W / 2) && (bk === null || v < db.get(bk))) bk = k;
    if (bk !== null && db.get(bk) <= med - SNAP_DIP_DB) return res(bk * W + W / 2, "trung");
  }
  return { t, moved: 0, how: "khong_lang" };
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
 * loudnorm (I = VOICE_LUFS = −16, TP=-2, LRA=11) trừ khi `loudnorm: false`; `joinPause` như mixPieces. `snap` (mặc định bật, E3): mép đoạn
 * dời về khoảng lặng gần nhất trong ±`snapRadius` (snapEdges). Trả {out, duration, expectedDuration,
 * lufs? (đo trên file đã ghi, chỉ khi có loudnorm), pieces:[{in,out,at,pauseAfter?,snap?,inbox?}], snap?:{radius,moved,khong_lang}}.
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

export async function cutVoice({ inbox, keep, bo = [], clamp, out, loudnorm = true, crossfade, edgeFade, joinPause = 0, forbid = [], snap = true, snapRadius = SNAP_RADIUS } = {}) {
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

  // Đoạn cùng nguồn chồng nhau (Lỗi 9): hai đoạn liền nhau trên timeline (keep[i−1], keep[i]) cùng nguồn mà chồng → gộp thành một
  // đoạn (bo riêng của hai đoạn vẫn áp), ghi `gop`. Đoạn không liền nhau mà chồng lên đoạn cùng nguồn đã dùng → cắt phần chồng ở đoạn
  // sau để không lặp tiếng (nằm trọn thì bỏ cả đoạn), ghi `chong`. Không còn lỗi "chồng".
  const gop = [], chong = [];
  const norm = [];
  for (const [i, k] of keep.entries()) {
    const key = resolve(voiceOf(k.inbox));
    const last = norm[norm.length - 1];
    if (last && last.key === key && k.start >= last.k.start - 1e-6 && k.start < last.k.end - 1e-6) {
      last.k = { ...last.k, end: Math.max(last.k.end, k.end), ...(last.k.bo || k.bo ? { bo: [...(last.k.bo ?? []), ...(k.bo ?? [])] } : {}) };
      last.idx.push(i);
      continue;
    }
    norm.push({ k: { ...k }, key, idx: [i] });
  }
  for (const g of norm) if (g.idx.length > 1) gop.push({ keep: g.idx, start: g.k.start, end: g.k.end });

  const input = [];
  const spans = new Map();
  for (const { k, key, idx } of norm) {
    const i = idx[0];
    const src = source(k.inbox);
    const dur = src.length / SAMPLE_RATE;
    if (k.start >= dur || k.end > dur + 0.001) throw fail(`keep[${i}] ${k.start}–${k.end} nằm ngoài file ${voiceOf(k.inbox)} (dài ${r3(dur)} s)`);
    const { bo: own = [], ...rest } = k;
    checkBo(own, `keep[${i}].bo`, dur);
    checkBo(bo, "bo", dur);
    const used = spans.get(key) ?? [];
    let parts = [{ start: k.start, end: Math.min(k.end, dur) }];
    const o = used.find((u) => k.start < u.end - 1e-6 && u.start < k.end - 1e-6);
    if (o) {
      parts = subtractRanges(parts, used);
      chong.push({ keep: i, start: r3(Math.max(k.start, o.start)), end: r3(Math.min(k.end, o.end)), voi: o.i, ...(parts.length ? {} : { bo_ca_doan: true }) });
    }
    spans.set(key, [...used, { start: k.start, end: k.end, i }]);
    const allBo = [...bo, ...own];
    for (const part of parts) for (const piece of buildKeep([{ ...rest, ...part }], { bo: allBo, clamp })) input.push({ ...piece, src, _bo: allBo, _key: key, _dur: dur });
  }
  if (!input.length) throw fail("Sau khi trừ các khoảng bo không còn đoạn nào để giữ");
  const snapInfo = snap ? snapEdges(input, { radius: snapRadius }) : null;
  for (const p of input) { delete p._bo; delete p._key; delete p._dur; }
  const { samples, pieces } = mixPieces(input, { joinPause, ...(crossfade !== undefined ? { crossfade } : {}), ...(edgeFade !== undefined ? { edgeFade } : {}) });
  mkdirSync(dirname(outAbs), { recursive: true });
  encode(samples, outAbs, { loudnorm });
  const expectedDuration = r3(samples.length / SAMPLE_RATE);
  const duration = r3((await probe(outAbs)).duration);
  return { out, duration, expectedDuration, ...(loudnorm ? { lufs: measureLufs(outAbs) } : {}), pieces, ...(snapInfo ? { snap: snapInfo } : {}), ...(gop.length ? { gop } : {}), ...(chong.length ? { chong } : {}) };
}

/**
 * E3: dời mép mọi đoạn (`input` của cutVoice, tại chỗ) về khoảng lặng gần nhất (snapToQuiet). Mép đầu/cuối file không dời. Mép do
 * một khoảng `bo` tạo ra chỉ dời ra xa khoảng đó (cuối đoạn trước `bo` chỉ lùi, đầu đoạn sau `bo` chỉ tiến). Hai đoạn liền nhau cùng
 * nguồn dời cùng một điểm. Đoạn còn ≤ 0,1 s, hay chồng lên đoạn khác cùng nguồn sau khi dời, thì giữ mép cũ. Ghi `snap: {in?, out?}`
 * (giây đã dời) vào đoạn. Trả {radius, moved, khong_lang:[{inbox?, t}]}.
 */
function snapEdges(input, { radius }) {
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const fromBo = (p, t, side) => p._bo.some((b) => near(side === "end" ? b.start : b.end, t));
  const cache = new Map();
  const one = (p, t, side) => {
    if (t <= 1e-6 || t >= p._dur - 1e-6) return { t, moved: 0, how: "bien" };
    const allow = fromBo(p, t, side) ? (side === "end" ? "before" : "after") : "both";
    const k = `${p._key}|${t}|${allow}`;
    if (!cache.has(k)) cache.set(k, snapToQuiet(p.src, t, { radius, allow, prefer: side === "end" ? "before" : "after" }));
    return cache.get(k);
  };
  const orig = input.map((p) => ({ start: p.start, end: p.end }));
  const khong_lang = [];
  for (const p of input) {
    const a = one(p, p.start, "start"), b = one(p, p.end, "end");
    for (const [r, side] of [[a, "in"], [b, "out"]]) if (r.how === "khong_lang") khong_lang.push({ ...(p.inbox !== undefined ? { inbox: p.inbox } : {}), t: side === "in" ? p.start : p.end });
    if (b.t - a.t > MIN_PIECE_SECONDS) { p.start = a.t; p.end = b.t; }
  }
  // đoạn liền nhau cùng nguồn phải dời cùng điểm; chồng nhau sau khi dời thì trả cả hai về mép cũ
  const bySrc = new Map();
  input.forEach((p, i) => bySrc.set(p._key, [...(bySrc.get(p._key) ?? []), i]));
  for (const idx of bySrc.values()) {
    const ord = [...idx].sort((x, y) => orig[x].start - orig[y].start);
    for (let q = 0; q + 1 < ord.length; q++) {
      const A = input[ord[q]], B = input[ord[q + 1]], oA = orig[ord[q]], oB = orig[ord[q + 1]];
      const wasJoined = near(oA.end, oB.start);
      if ((wasJoined && !near(A.end, B.start)) || A.end > B.start + 1e-6) { A.end = oA.end; B.start = oB.start; }
    }
  }
  let moved = 0;
  input.forEach((p, i) => {
    const d = { ...(near(p.start, orig[i].start) ? {} : { in: r3(p.start - orig[i].start) }), ...(near(p.end, orig[i].end) ? {} : { out: r3(p.end - orig[i].end) }) };
    if (Object.keys(d).length) { p.snap = d; moved += Object.keys(d).length; }
  });
  return { radius, moved, khong_lang };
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
