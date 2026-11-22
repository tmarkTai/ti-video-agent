import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { detectSpeech } from "./silence.mjs";

export const TOLERANCE = 0.25;
const ONSET_SLACK = 0.05;

/** Các nhóm phụ đề trong compositions/captions.html: [{s, e, text}]. */
export function parseCaptionGroups(html) {
  return [...String(html).matchAll(/<p class="cg" data-s="([\d.]+)"(?:\s+data-e="([\d.]+)")?[^>]*>(.*?)<\/p>/gs)]
    .map((m) => ({ s: Number(m[1]), e: m[2] === undefined ? null : Number(m[2]), text: m[3].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() }));
}

/** Chỉ số 5 điểm rải đều: đầu, 25%, 50%, 75%, cuối (bỏ trùng khi ít nhóm). */
export function pickSpots(items) {
  if (!items.length) return [];
  return [...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (items.length - 1))))];
}

export const LATE_REACH = 1.2; // mốc phụ đề trong tiếng, cách onset không quá ngần này, vẫn coi là thuộc onset đó
export const MIN_COVERAGE = 0.5;

/**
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

/**
 * Kiểm phụ đề khớp tiếng ở 5 điểm: so giờ bắt đầu nhóm phụ đề với onset đo trên media/loi.wav (detectSpeech).
 * Điểm "khong_do_duoc" (giữa tiếng liền, xa mọi onset) không tính là khớp: `coverage` = tỷ lệ điểm đo được. ok = không điểm đo được nào
 * sớm/trễ quá 0,25 s VÀ coverage ≥ 0,5. Trả {ok, tolerance, coverage, measurable, maxAbsOffset, spots:[{index,start,text,offset,state}], groups}.
 * maxAbsOffset là trên các điểm đo được (null nếu không có điểm nào).
 */
export async function checkCaptionSync(projectDir, { voice = join(projectDir, "media", "loi.wav"), captions = join(projectDir, "compositions", "captions.html"), detect = detectSpeech, tolerance = TOLERANCE } = {}) {
  if (!existsSync(voice)) throw new Error(`Không thấy file lời đã cắt: ${voice}`);
  if (!existsSync(captions)) throw new Error(`Không thấy file phụ đề: ${captions}`);
  const groups = parseCaptionGroups(readFileSync(captions, "utf8"));
  if (!groups.length) throw new Error(`Không có nhóm phụ đề nào trong ${captions}`);
  const speech = await detect(voice);
  const spots = pickSpots(groups).map((i) => ({ index: i, start: groups[i].s, text: groups[i].text, ...offsetFor(groups[i].s, speech, { tolerance }) }));
  const measured = spots.filter((x) => x.offset !== null);
  const coverage = Math.round((measured.length / spots.length) * 1000) / 1000;
  const bad = measured.some((x) => Math.abs(x.offset) > tolerance + 1e-9);
  return {
    ok: !bad && coverage >= MIN_COVERAGE,
    tolerance,
    coverage,
    measurable: measured.length,
    maxAbsOffset: measured.length ? Math.max(...measured.map((x) => Math.abs(x.offset))) : null,
    spots,
    groups: groups.length,
    voice,
    captions,
  };
}
