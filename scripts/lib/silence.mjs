import { run } from "./media.mjs";

/** Lập kế hoạch cắt khoảng lặng. planCuts/planCutsFromSpeech/remapTime là hàm thuần; detectSpeech gọi ffmpeg. */

export const PRESETS = {
  gon: { maxGap: 0.45, keepGap: 0.18 },
  tam_su: { maxGap: 1.2, keepGap: 0.7 },
};

export const PAD_BEFORE = 0.08;
export const PAD_AFTER = 0.15;
export const MIN_SEGMENT = 0.3;

const r6 = (x) => Math.round(x * 1e6) / 1e6;

/**
 * words: [{start,end}] giây, đã sắp xếp. opts: tên chế độ ("gon" | "tam_su") hoặc {maxGap, keepGap}.
 * Khoảng lặng giữa hai từ > maxGap được rút còn keepGap (chia đều hai đầu). Đầu đoạn đầu chừa 0,08 giây,
 * cuối đoạn cuối chừa 0,15 giây (phần lặng ngoài hai mốc này bị bỏ nhưng không tính vào removedSeconds).
 * Đoạn giữ < 0,3 giây thì gộp với đoạn kề (giữ nguyên khoảng lặng giữa chúng).
 */
export function planCuts(words, opts = "gon") {
  return planIntervals(words, opts);
}

/** Như planCuts nhưng đầu vào là các đoạn có tiếng đo từ âm thanh (detectSpeech) thay vì mốc từng từ. */
export function planCutsFromSpeech(speech, opts = "gon", duration = Infinity) {
  return planIntervals(speech, opts, duration);
}

function planIntervals(words, opts, duration = Infinity) {
  const o = typeof opts === "string" ? PRESETS[opts] : opts;
  if (!o || !(o.maxGap >= 0) || !(o.keepGap >= 0)) throw new Error(`Chế độ cắt không hợp lệ: ${JSON.stringify(opts)}`);
  if (!words?.length) return { keep: [], removedSeconds: 0 };
  let segs = [];
  let cur = { start: words[0].start, end: words[0].end };
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    const gap = w.start - cur.end;
    if (gap > o.maxGap) {
      const half = Math.min(o.keepGap, gap) / 2;
      cur.end += half;
      segs.push(cur);
      cur = { start: w.start - half, end: w.end };
    } else cur.end = Math.max(cur.end, w.end);
  }
  segs.push(cur);
  segs[0].start = Math.max(0, segs[0].start - PAD_BEFORE);
  const last = segs[segs.length - 1];
  last.end = Math.min(last.end + PAD_AFTER, Math.max(duration, last.end)); // không vượt quá độ dài file
  // gộp đoạn quá ngắn với đoạn kề (ưu tiên đoạn trước)
  for (let i = 0; i < segs.length && segs.length > 1;) {
    if (segs[i].end - segs[i].start >= MIN_SEGMENT) { i++; continue; }
    if (i > 0) { segs[i - 1].end = segs[i].end; segs.splice(i, 1); i = Math.max(0, i - 1); }
    else { segs[1].start = segs[0].start; segs.splice(0, 1); }
  }
  const keep = segs.map((s) => ({ start: r6(s.start), end: r6(s.end) }));
  const span = keep.at(-1).end - keep[0].start;
  const kept = keep.reduce((a, s) => a + (s.end - s.start), 0);
  return { keep, removedSeconds: r6(Math.max(0, span - kept)) };
}

/** Mốc thời gian gốc -> mốc sau khi cắt; null nếu rơi vào đoạn bị cắt. */
export function remapTime(t, keep, { snap = false } = {}) {
  let offset = 0;
  for (const s of keep) {
    if (t >= s.start && t <= s.end) return r6(offset + (t - s.start));
    if (snap && t < s.start) return r6(offset); // nằm trong đoạn cắt trước s: dính vào chỗ nối
    offset += s.end - s.start;
  }
  return snap ? r6(offset) : null;
}

/** Đoạn có tiếng của một file wav: phần bù của các khoảng lặng ffmpeg silencedetect tìm thấy. */
export async function detectSpeech(wav, { noiseDb = -38, minSilence = 0.25, runner = run } = {}) {
  const { stderr } = await runner("ffmpeg", ["-hide_banner", "-nostats", "-i", wav,
    "-af", `silencedetect=noise=${noiseDb}dB:d=${minSilence}`, "-f", "null", "-"]);
  const d = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(stderr);
  const duration = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  const silences = [];
  let open = null;
  for (const m of stderr.matchAll(/silence_(start|end):\s*(-?[\d.]+)/g)) {
    if (m[1] === "start") open = Math.max(0, Number(m[2]));
    else { silences.push({ start: open ?? 0, end: Number(m[2]) }); open = null; }
  }
  if (open !== null) silences.push({ start: open, end: duration });
  const speech = [];
  let pos = 0;
  for (const sl of silences) {
    if (sl.start - pos > 1e-3) speech.push({ start: r6(pos), end: r6(sl.start) });
    pos = Math.max(pos, sl.end);
  }
  if (duration - pos > 1e-3) speech.push({ start: r6(pos), end: r6(duration) });
  return speech;
}

export const ALIGN_EARLY = 0.15;
export const ALIGN_LATE = 0.3;
export const MIN_WORD = 0.08;
export const ALIGN_SNAP = 0.6;
export const MAX_SHIFT = 0.6;

/**
 * Chỉnh mốc từ cho khớp các đoạn có tiếng đo từ âm thanh (hàm thuần, không cần model). Mỗi từ thuộc đoạn trùm nhiều nhất
 * (không trùm đoạn nào -> đoạn gần nhất). Chỉ từ nào thật sự sớm hơn đoạn của nó quá 0,15 s mới bị dời, mỗi từ đúng phần tối
 * thiểu cần thiết (từ khác giữ nguyên, không kéo theo cả câu); sớm hơn mức dời tối đa 0,6 s thì để nguyên và đếm vào unplaced.
 * Từ đầu một đoạn tiếng trễ <= 0,6 s thì kéo về lúc bắt đầu tiếng. Không từ nào bị đẩy quá cuối đoạn hay cuối file; kết thúc
 * không quá đoạn + 0,3 s; mốc đơn điệu, từ dài tối thiểu 0,08 s; luôn trả đủ số từ. Từ không đặt được chỗ mang `placed: false`.
 * Trả {words, moved, maxShift, unplaced}.
 */
export function alignWordsToSpeechDetailed(words, speech, { duration = Infinity } = {}) {
  if (!words?.length || !speech?.length) return { words: words ?? [], moved: 0, maxShift: 0, unplaced: 0 };
  const out = words.map((x) => ({ ...x }));
  const owner = out.map((x) => {
    let best = -1, bestOv = 0;
    speech.forEach((iv, i) => {
      const ov = Math.min(x.end, iv.end) - Math.max(x.start, iv.start);
      if (ov > bestOv) { bestOv = ov; best = i; }
    });
    if (best >= 0) return best;
    const c = (x.start + x.end) / 2;
    const dist = (iv) => (c < iv.start ? iv.start - c : c > iv.end ? c - iv.end : 0);
    return speech.reduce((b, iv, i) => (dist(iv) < dist(speech[b]) ? i : b), 0);
  });
  let moved = 0, maxShift = 0, unplaced = 0;
  const cap = Math.max(0, duration - MIN_WORD);
  for (let i = 0; i < out.length; i++) {
    const iv = speech[owner[i]];
    const x = out[i];
    const lowest = iv.start - ALIGN_EARLY;
    let target = x.start;
    if (x.start < lowest) {
      const need = lowest - x.start;
      if (need <= MAX_SHIFT) target = Math.min(lowest, iv.end, cap);
      else { unplaced++; x.placed = false; }
    } else if (i === 0 || owner[i - 1] !== owner[i]) {
      const late = x.start - iv.start; // từ đầu đoạn tiếng trễ so với lúc bắt đầu tiếng: kéo về
      if (late > 0.05 && late <= ALIGN_SNAP) target = iv.start;
    }
    if (target !== x.start) {
      const shift = Math.abs(target - x.start);
      moved++; maxShift = Math.max(maxShift, shift);
      x.end += target - x.start; x.start = target;
    }
    x.end = Math.min(x.end, iv.end + ALIGN_LATE);
  }
  for (let i = 0; i < out.length; i++) {
    if (i > 0) out[i].start = Math.max(out[i].start, out[i - 1].start);
    out[i].start = Math.min(out[i].start, cap); // không bắt đầu sau cuối file
    out[i].end = Math.max(Math.min(out[i].end, Math.max(duration, out[i].start + MIN_WORD)), out[i].start + MIN_WORD);
    out[i].start = r6(out[i].start);
    out[i].end = r6(out[i].end);
  }
  return { words: out, moved, maxShift: r6(maxShift), unplaced };
}

export function alignWordsToSpeech(words, speech, opts) {
  return alignWordsToSpeechDetailed(words, speech, opts).words;
}

/** Khoảng gần như lặng dài nhất được giữ trong một đoạn giữ (E3): 1,5 s. */
export const MAX_PAUSE = 1.5;
/** "Gần như lặng" = cửa sổ 10 ms thấp hơn mức lời to (phân vị 95) ít nhất chừng này dB (hơi thở, lách cách nhỏ vẫn tính là lặng). */
export const NEAR_SILENCE_BELOW = 22;
/** Trong một khoảng gần như lặng, cửa sổ ở mép cao hơn nền của khoảng (phân vị 20) quá ngần này dB là tiếng nói nhỏ, không rút. */
export const SOFT_ABOVE_FLOOR = 6;
/** Số cửa sổ (10 ms) lấy trung bình trượt khi dò tiếng nói nhỏ ở mép khoảng lặng. */
export const SOFT_SMOOTH = 5;
/** Tiếng nói nhỏ phải kéo dài ít nhất ngần này giây (một âm tiết); ngắn hơn là lách cách, vẫn tính là lặng. */
export const SOFT_MIN_SECONDS = 0.15;
/** Tiếng nói nhỏ chỉ được giữ khi bắt đầu trong ngần này giây từ mép khoảng lặng giáp lời to (mép câu). */
export const SOFT_EDGE_GAP = 0.3;

/**
 * Rút các khoảng gần như lặng dài hơn `maxPause` nằm trong đoạn giữ (hàm thuần). `dbs` = dB từng cửa sổ `window` giây (lưới từ 0).
 * Cửa sổ dưới `threshold` là gần như lặng. Mỗi khoảng như vậy (phần nằm trong một đoạn giữ) dài hơn `maxPause` bị rút còn `keepGap`
 * (chừa keepGap/2 mỗi bên; chạm mép đoạn giữ thì cắt sát phía đó). Mép khoảng lặng có tiếng nói nhỏ (cao hơn nền của khoảng quá
 * `soft` dB suốt ≥ `softMin` giây, bắt đầu trong `softGap` giây từ mép giáp lời to; xem SOFT_ABOVE_FLOOR) không tính là lặng, nên
 * không rút vào chữ nói nhỏ ở đầu/cuối câu. Trả {keep, capped:[{start,end}]
 * (khoảng đã rút, giây gốc)}.
 */
export function capLongPauses(keep, dbs, { threshold, maxPause = MAX_PAUSE, keepGap, window = 0.01, soft = SOFT_ABOVE_FLOOR, smooth = SOFT_SMOOTH, softMin = SOFT_MIN_SECONDS, softGap = SOFT_EDGE_GAP } = {}) {
  const runs = [];
  for (let k = 0; k < dbs.length;) {
    if (!(dbs[k] < threshold)) { k++; continue; }
    let e = k;
    while (e + 1 < dbs.length && dbs[e + 1] < threshold) e++;
    // Lỗi 10: chữ nói nhỏ ở mép câu ("Úi" −40…−45 dB khi lời to −13) có thể nằm dưới ngưỡng gần như lặng. Trong khoảng này, nền
    // thật = phân vị 20; đoạn (trung bình trượt `smooth` cửa sổ) cao hơn nền quá `soft` dB suốt ≥ `softMin` giây là tiếng nói nhỏ.
    // Ở mép khoảng giáp lời to (không phải đầu/cuối file), tiếng nói nhỏ bắt đầu trong `softGap` giây từ mép (nối tiếp nhau được)
    // không tính là lặng: thu khoảng về phía trong, rồi mới xét có dài hơn maxPause không. Ồn nền dao động giữa khoảng lặng dài
    // (gió, xe) không giáp mép thì vẫn là lặng.
    const vals = dbs.slice(k, e + 1);
    const floor = [...vals].sort((x, y) => x - y)[Math.floor(0.2 * (vals.length - 1))];
    const h = Math.floor(smooth / 2), minN = Math.max(1, Math.round(softMin / window)), gapN = Math.round(softGap / window);
    const sm = (i) => { let t = 0, n = 0; for (let j = Math.max(k, i - h); j <= Math.min(e, i + h); j++) { t += dbs[j]; n++; } return t / n; };
    const nho = [];
    for (let i = k; i <= e;) {
      if (!(sm(i) > floor + soft)) { i++; continue; }
      let j = i;
      while (j <= e && sm(j) > floor + soft) j++;
      if (j - i >= minN) nho.push([i, j]);
      i = j;
    }
    let a = k, b = e + 1;
    if (k > 0) for (const [i, j] of nho) { if (i - a <= gapN) a = j; else break; }
    if (e + 1 < dbs.length) for (const [i, j] of [...nho].reverse()) { if (b - j <= gapN && i >= a) b = i; else break; }
    if (b > a) runs.push({ start: a * window, end: b * window });
    k = e + 1;
  }
  const half = keepGap / 2;
  const capped = [];
  let out = keep.map((k) => ({ ...k }));
  for (const r of runs) {
    const next = [];
    for (const k of out) {
      const a = Math.max(r.start, k.start), b = Math.min(r.end, k.end);
      if (b - a <= maxPause + 1e-9) { next.push(k); continue; }
      const x = r.start > k.start ? a + half : k.start;
      const y = r.end < k.end ? b - half : k.end;
      capped.push({ start: r6(a), end: r6(b) });
      if (x - k.start > 1e-6) next.push({ ...k, start: k.start, end: r6(x) });
      if (k.end - y > 1e-6) next.push({ ...k, start: r6(y), end: k.end });
    }
    out = next;
  }
  return { keep: out, capped };
}
