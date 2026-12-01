import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { detectSpeech } from "./silence.mjs";
import { decode, SAMPLE_RATE } from "./cut-voice.mjs";

export const TOLERANCE = 0.25;
const ONSET_SLACK = 0.05;

/** Các nhóm phụ đề trong compositions/captions.html: [{s, e, text}]. */
export function parseCaptionGroups(html) {
  return [...String(html).matchAll(/<p class="cg" data-s="([\d.]+)"(?:\s+data-e="([\d.]+)")?[^>]*>(.*?)<\/p>/gs)]
    .map((m) => ({ s: Number(m[1]), e: m[2] === undefined ? null : Number(m[2]), text: m[3].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() }));
}

/** Chỉ số 5 điểm rải đều: đầu, 25%, 50%, 75%, cuối (bỏ trùng khi ít nhóm). Dùng cho điểm kiểm tay khi đo máy không đủ. */
export function pickSpots(items) {
  if (!items.length) return [];
  return [...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (items.length - 1))))];
}

export const LATE_REACH = 1.2; // mốc phụ đề trong tiếng, cách onset không quá ngần này, vẫn coi là thuộc onset đó
export const MIN_COVERAGE = 0.5;

/**
 * (Cách đo cũ theo thứ tự nhóm, giữ để tương thích; checkCaptionSync dùng pickOnsetSpots.)
 * Độ lệch của mốc phụ đề `t` so với ONSET (lúc bắt đầu của mỗi đoạn có tiếng; detectSpeech tách đoạn ở khoảng lặng ≥ 0,25 s,
 * nên đầu mỗi đoạn là một onset, kể cả lúc nói lại sau khi ngừng):
 *  - nằm trong đoạn tiếng: offset = t − onset của đoạn. |offset| ≤ tolerance → "khop"; lớn hơn nhưng ≤ LATE_REACH → "tre";
 *    xa hơn → "khong_do_duoc" (giữa tiếng liền một mạch, không có onset để so: KHÔNG được coi là khớp), offset null.
 *  - nằm trong khoảng lặng, còn tiếng phía sau: offset = −(onset kế − t) (âm = hiện SỚM); trong dung sai thì "khop", ngoài thì "som".
 *  - sau lời cuối: offset = t − hết lời, "tre".
 */
export function offsetFor(t, speech, { tolerance = TOLERANCE } = {}) {
  if (!speech.length) return { offset: null, state: "khong_co_tieng" };
  const inside = speech.find((i) => i.start - ONSET_SLACK <= t && t < i.end);
  if (inside) {
    const offset = t - inside.start;
    if (Math.abs(offset) <= tolerance) return { offset, state: "khop" };
    return offset <= LATE_REACH ? { offset, state: "tre" } : { offset: null, state: "khong_do_duoc" };
  }
  const next = speech.find((i) => i.start > t);
  if (next) {
    const offset = -(next.start - t);
    return { offset, state: Math.abs(offset) <= tolerance ? "khop" : "som" };
  }
  const offset = t - speech.at(-1).end;
  return { offset, state: Math.abs(offset) <= tolerance ? "khop" : "tre" };
}

export const SPOTS = 5;
export const TITLE_DEFAULT_SECONDS = 2.8;
const r3 = (x) => Math.round(x * 1000) / 1000;

/**
 * Điểm đo theo ĐẦU ĐOẠN TIẾNG (A5, B3): mỗi đoạn của `speech` (detectSpeech tách ở khoảng lặng ≥ 0,25 s) bắt đầu bằng một onset.
 * Với mỗi onset ≥ `from` (giờ tắt thẻ tiêu đề − dung sai: phụ đề không được hiện trước đó), ghép nhóm phụ đề có giờ bắt đầu gần onset
 * nhất trong ±LATE_REACH, chỉ lấy nhóm bắt đầu trong khoảng lặng ngay trước onset hoặc trong chính đoạn tiếng đó (nhóm giữa đoạn tiếng
 * trước thuộc đoạn trước). Onset không có nhóm nào như vậy, hay đang có một nhóm hiện từ trước chỗ ngừng và còn hiện qua onset (có `e`),
 * thì không đo được (bỏ; onset bỏ vì nằm dưới nhóm trước được đẩy vào mảng `skipped` nếu truyền vào, m-3). Từ các onset đo được, chọn tối đa `count` điểm rải đều.
 * Trả [{index, start, text, onset, offset, state}] với state khop | som | tre (chỉ khi chính onset đó có nhóm để so).
 */
export function pickOnsetSpots(groups, speech, { tolerance = TOLERANCE, from = -Infinity, count = SPOTS, skipped = null } = {}) {
  const usable = [];
  speech.forEach((iv, k) => {
    if (iv.start < from - 1e-9) return;
    const lo = k > 0 ? speech[k - 1].end - ONSET_SLACK : -Infinity;
    // một nhóm hiện từ trước chỗ ngừng và còn hiện qua onset: chữ đầu đoạn tiếng đã nằm trong nhóm đó, không có mốc để đo
    const under = groups.findIndex((g) => g.e !== null && g.e !== undefined && g.s < iv.start - tolerance && g.e > iv.start + 1e-9);
    if (under >= 0) { skipped?.push({ onset: r3(iv.start), under }); return; }
    let best = -1;
    groups.forEach((g, i) => {
      if (g.s < lo || g.s >= iv.end || Math.abs(g.s - iv.start) > LATE_REACH) return;
      if (best < 0 || Math.abs(g.s - iv.start) < Math.abs(groups[best].s - iv.start)) best = i;
    });
    if (best < 0) return;
    const offset = groups[best].s - iv.start;
    const state = Math.abs(offset) <= tolerance + 1e-9 ? "khop" : offset < 0 ? "som" : "tre";
    usable.push({ index: best, start: groups[best].s, text: groups[best].text, onset: r3(iv.start), offset: r3(offset), state });
  });
  const seen = new Set();
  const uniq = usable.filter((x) => (seen.has(x.index) ? false : (seen.add(x.index), true)));
  if (uniq.length <= count) return uniq;
  return [...new Set(Array.from({ length: count }, (_, j) => Math.round((j / (count - 1)) * (uniq.length - 1))))].map((i) => uniq[i]);
}

export const VOICED_DROP_DB = 15;
const WIN = 0.01;

/**
 * Dời onset của mỗi đoạn tiếng tới chỗ tiếng nói thật sự lên: cửa sổ 10 ms đầu tiên (trong giây đầu của đoạn) có RMS trong
 * `dropDb` dB của đỉnh giây đó. Tiếng hít hơi nhỏ trước câu (trên ngưỡng lặng nhưng thấp hơn lời nhiều) không còn bị coi là onset.
 * Trả bản sao [{start, end, raw}] (raw = onset của detectSpeech).
 */
export function refineOnsets(samples, speech, { dropDb = VOICED_DROP_DB, look = 1.0 } = {}) {
  const W = Math.round(WIN * SAMPLE_RATE);
  return speech.map((iv) => {
    const a = Math.max(0, Math.round(iv.start * SAMPLE_RATE));
    const b = Math.min(samples.length, Math.round(Math.min(iv.end, iv.start + look) * SAMPLE_RATE));
    const db = [];
    for (let i = a; i + W <= b; i += W) {
      let q = 0;
      for (let j = i; j < i + W; j++) q += samples[j] * samples[j];
      db.push(10 * Math.log10(q / W + 1e-12));
    }
    if (!db.length) return { ...iv, raw: iv.start };
    const peak = Math.max(...db);
    const k = db.findIndex((x) => x >= peak - dropDb);
    return { ...iv, start: r3((a + k * W) / SAMPLE_RATE), raw: iv.start };
  });
}

/** Ngưỡng lặng mặc định của detectSpeech (dBFS). */
export const NOISE_DB = -38;
/** Ngưỡng lặng cao nhất được thử: thấp hơn mức lời giữa (phân vị 50) ít nhất ngần này dB. */
export const NOISE_BELOW_SPEECH = 6;

/**
 * Các ngưỡng lặng thử thêm cho lời nền ồn: từ −34 dBFS tăng 4 dB một bậc, tới phân vị 50 − NOISE_BELOW_SPEECH của mức cửa sổ
 * 10 ms (lời giữa của chính file). File có lặng thật thì không cần (ngưỡng −38 đã đo được).
 */
export function nguongThu(samples) {
  const W = Math.round(WIN * SAMPLE_RATE), d = [];
  for (let i = 0; i + W <= samples.length; i += W) { let q = 0; for (let j = i; j < i + W; j++) q += samples[j] * samples[j]; d.push(10 * Math.log10(q / W + 1e-12)); }
  if (!d.length) return [];
  d.sort((a, b) => a - b);
  const p = (f) => d[Math.floor(f * (d.length - 1))];
  const tran = p(0.5) - NOISE_BELOW_SPEECH;
  const out = [];
  for (let n = NOISE_DB + 4; n <= tran + 1e-9; n += 4) out.push(n);
  return out;
}

/** Giờ tắt thẻ tiêu đề từ data/cat.json (end, hoặc start + 2,8 s); không có thì null. */
export function titleEndOf(projectDir) {
  const f = join(projectDir, "data", "cat.json");
  if (!existsSync(f)) return null;
  try {
    const t = JSON.parse(readFileSync(f, "utf8")).title;
    if (!t) return null;
    if (Number.isFinite(t.end)) return t.end;
    return (Number.isFinite(t.start) ? t.start : 0) + TITLE_DEFAULT_SECONDS;
  } catch { return null; }
}

/**
 * Kiểm phụ đề khớp tiếng ở tối đa 5 điểm đo tại ĐẦU ĐOẠN TIẾNG trên media/loi.wav (detectSpeech, onset dời tới chỗ tiếng nói lên bằng
 * refineOnsets, rồi pickOnsetSpots), bỏ các onset trước khi thẻ tiêu
 * đề tắt (`titleEnd`, mặc định đọc data/cat.json). Thiếu điểm đo thì thêm nhóm rải đều (đầu/25%/50%/75%/cuối) với state
 * "khong_do_duoc" để kiểm tay. `coverage` = số điểm đo được / 5 (ít nhóm hơn 5 thì / số nhóm). ok = không điểm đo được nào sớm/trễ
 * quá 0,25 s VÀ coverage ≥ 0,5. Trả {ok, tolerance, coverage, measurable, maxAbsOffset, titleEnd, spots:[{index,start,text,onset,offset,state}], groups}.
 */
export async function checkCaptionSync(projectDir, { voice = join(projectDir, "media", "loi.wav"), captions = join(projectDir, "compositions", "captions.html"), detect = detectSpeech, tolerance = TOLERANCE, titleEnd } = {}) {
  if (!existsSync(voice)) throw new Error(`Không thấy file lời đã cắt: ${voice}`);
  if (!existsSync(captions)) throw new Error(`Không thấy file phụ đề: ${captions}`);
  const groups = parseCaptionGroups(readFileSync(captions, "utf8"));
  if (!groups.length) throw new Error(`Không có nhóm phụ đề nào trong ${captions}`);
  const samples = decode(voice);
  const tEnd = titleEnd !== undefined ? titleEnd : titleEndOf(projectDir);
  const target = Math.min(SPOTS, groups.length);
  const thu = async (noiseDb) => {
    const raw = await detect(voice, { noiseDb });
    const speech = raw.length ? refineOnsets(samples, raw) : raw;
    const skipped = [];
    const measured = speech.length ? pickOnsetSpots(groups, speech, { tolerance, from: tEnd === null ? -Infinity : tEnd - tolerance, count: target, skipped }) : [];
    return { noiseDb, speech, skipped, measured };
  };
  // Lỗi 11: lời thu ngoài trời (gió, xe) không có chỗ nào dưới −38 dBFS → cả file là một đoạn tiếng, không có onset nào để đo
  // (coverage 0 dù phụ đề khớp). Đo được dưới MIN_COVERAGE thì thử ngưỡng lặng cao dần theo nền ồn của chính file (nguongThu), lấy
  // ngưỡng thấp nhất đạt MIN_COVERAGE, không có thì ngưỡng đo được nhiều điểm nhất.
  let best = await thu(NOISE_DB);
  if (best.measured.length / target < MIN_COVERAGE) {
    for (const n of nguongThu(samples)) {
      const r = await thu(n);
      if (r.measured.length > best.measured.length) best = r;
      if (best.measured.length / target >= MIN_COVERAGE) break;
    }
  }
  const { speech, skipped, measured } = best;
  const used = new Set(measured.map((x) => x.index));
  const fill = pickSpots(groups).filter((i) => !used.has(i)).slice(0, target - measured.length)
    .map((i) => ({ index: i, start: groups[i].s, text: groups[i].text, onset: null, offset: null, state: speech.length ? "khong_do_duoc" : "khong_co_tieng" }));
  const spots = [...measured, ...fill].sort((a, b) => a.start - b.start);
  const coverage = Math.round((measured.length / target) * 1000) / 1000;
  const bad = measured.some((x) => Math.abs(x.offset) > tolerance + 1e-9);
  return {
    ok: !bad && coverage >= MIN_COVERAGE,
    tolerance,
    coverage,
    measurable: measured.length,
    maxAbsOffset: measured.length ? Math.max(...measured.map((x) => Math.abs(x.offset))) : null,
    titleEnd: tEnd,
    nguong_lang_db: best.noiseDb,
    // đo trên lời nền ồn (ngưỡng lặng nâng): điểm som/tre có thể là tiếng ồn ngay trước lời chứ không phải phụ đề lệch → nghe lại
    ...(best.noiseDb > NOISE_DB && measured.some((x) => Math.abs(x.offset) > tolerance + 1e-9)
      ? { kiem_tay: measured.filter((x) => Math.abs(x.offset) > tolerance + 1e-9).map((x) => ({ start: x.start, onset: x.onset, offset: x.offset, state: x.state })) }
      : {}),
    spots,
    bo_qua: { n: skipped.length, onsets: skipped.map((x) => x.onset) },
    groups: groups.length,
    voice,
    captions,
  };
}
