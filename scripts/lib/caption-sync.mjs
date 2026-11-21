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

/**
 * Độ lệch của một mốc phụ đề `t` so với tiếng nói: nằm trong đoạn có tiếng (dung sai 0,05 s trước lúc bắt đầu) → 0;
 * ngoài tiếng → âm nếu còn tiếng phía sau (hiện SỚM trước lần bắt đầu tiếng kế tiếp, như skill ti-dung), dương nếu đã quá lời cuối.
 * Giới hạn: mốc rơi giữa một đoạn tiếng liền không đo được là trễ bao nhiêu.
 */
export function offsetFor(t, speech) {
  if (!speech.length) return { offset: null, state: "khong_co_tieng" };
  if (speech.some((i) => i.start - ONSET_SLACK <= t && t < i.end)) return { offset: 0, state: "khop" };
  const next = speech.find((i) => i.start > t);
  if (next) return { offset: -(next.start - t), state: "som" };
  return { offset: t - speech.at(-1).end, state: "tre" };
}

/**
 * Kiểm phụ đề khớp tiếng ở 5 điểm: so giờ bắt đầu nhóm phụ đề với các đoạn có tiếng đo trên media/loi.wav (detectSpeech).
 * ok = mọi |độ lệch| ≤ 0,25 s. Trả {ok, tolerance, maxAbsOffset, spots:[{index, start, text, offset, state}], groups, voice, captions}.
 */
export async function checkCaptionSync(projectDir, { voice = join(projectDir, "media", "loi.wav"), captions = join(projectDir, "compositions", "captions.html"), detect = detectSpeech, tolerance = TOLERANCE } = {}) {
  if (!existsSync(voice)) throw new Error(`Không thấy file lời đã cắt: ${voice}`);
  if (!existsSync(captions)) throw new Error(`Không thấy file phụ đề: ${captions}`);
  const groups = parseCaptionGroups(readFileSync(captions, "utf8"));
  if (!groups.length) throw new Error(`Không có nhóm phụ đề nào trong ${captions}`);
  const speech = await detect(voice);
  const spots = pickSpots(groups).map((i) => ({ index: i, start: groups[i].s, text: groups[i].text, ...offsetFor(groups[i].s, speech) }));
  const abs = spots.map((x) => (x.offset === null ? Infinity : Math.abs(x.offset)));
  return {
    ok: abs.every((x) => x <= tolerance + 1e-9),
    tolerance,
    maxAbsOffset: Math.max(...abs),
    spots,
    groups: groups.length,
    voice,
    captions,
  };
}
