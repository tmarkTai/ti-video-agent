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

/**
 * Chỉnh mốc từ cho khớp các đoạn có tiếng đo từ âm thanh (hàm thuần, không cần model). Mỗi từ thuộc đoạn trùm nhiều nhất
 * (không trùm đoạn nào -> đoạn gần nhất). Nhóm từ liên tiếp cùng đoạn bị lệch sớm hơn đoạn quá 0,15 s thì dịch cả nhóm
 * (giữ nhịp giữa các từ) cho khớp; từ không được kết thúc quá 0,3 s sau đoạn; từ đơn điệu, dài tối thiểu 0,08 s.
 * Luôn trả đủ số từ.
 */
export function alignWordsToSpeech(words, speech) {
  if (!words?.length || !speech?.length) return words ?? [];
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
  for (let g = 0; g < out.length;) {
    let h = g;
    while (h + 1 < out.length && owner[h + 1] === owner[g]) h++;
    const iv = speech[owner[g]];
    const lowest = iv.start - ALIGN_EARLY;
    if (out[g].start < lowest) {
      const d = lowest - out[g].start;
      for (let i = g; i <= h; i++) { out[i].start += d; out[i].end += d; }
    }
    const late = out[g].start - iv.start; // từ đầu đoạn tiếng trễ so với lúc bắt đầu tiếng: kéo về
    if (late > 0.05 && late <= ALIGN_SNAP) out[g].start = iv.start;
    for (let i = g; i <= h; i++) out[i].end = Math.min(out[i].end, iv.end + ALIGN_LATE);
    g = h + 1;
  }
  for (let i = 0; i < out.length; i++) {
    if (i > 0) out[i].start = Math.max(out[i].start, out[i - 1].start);
    out[i].end = Math.max(out[i].end, out[i].start + MIN_WORD);
    out[i].start = r6(out[i].start);
    out[i].end = r6(out[i].end);
  }
  return out;
}
