import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Phần độ dài của một từ phải nằm trong đoạn giữ để được giữ (A4/B2). */
export const KEEP_SHARE = 0.5;
const EPS = 1e-6;
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;

/**
 * Đưa từ của các bản chép (`transcripts` = {inbox: transcript.json}) vào các đoạn lời đã cắt (`ranges` = [{inbox, in, out, at, …}],
 * giây của file gốc → `at` trên timeline). Mỗi từ vào đoạn cùng inbox trùm nó nhiều nhất, và chỉ khi ≥ 50 % độ dài từ nằm trong đoạn
 * (từ dài 0: khi điểm đầu nằm trong đoạn). Giờ dời sang timeline: at + (giây gốc − in), kẹp trong đoạn.
 * Trả {segments:[{start,end,text,words}] (sắp theo start), dropped:[{inbox,text,start,end,phan}] (từ ở mép: chạm đoạn nhưng < 50 %),
 * unplaced:[{inbox,text,start}] (từ mang placed:false), unplacedCount:{inbox: alignment.unplaced}}.
 */
export function wordsForRanges(transcripts, ranges) {
  const segments = [];
  const dropped = [];
  const unplaced = [];
  const unplacedCount = {};
  for (const inbox of [...new Set(ranges.map((r) => r.inbox))]) {
    const t = transcripts[inbox];
    if (!t) throw new Error(`Thiếu transcript.json của ${inbox}`);
    unplacedCount[inbox] = t.alignment?.unplaced ?? 0;
    const own = ranges.filter((r) => r.inbox === inbox);
    for (const g of t.segments ?? []) {
      const by = new Map();
      for (const w of g.words ?? []) {
        if (w.placed === false) unplaced.push({ inbox, text: w.text, start: w.start });
        const len = w.end - w.start;
        let best = null, share = 0;
        for (const r of own) {
          const ov = Math.min(w.end, r.out) - Math.max(w.start, r.in);
          const s = len > EPS ? ov / len : (w.start >= r.in && w.start < r.out ? 1 : 0);
          if (s > share + EPS) { share = s; best = r; }
        }
        if (best && share >= KEEP_SHARE - EPS) {
          const L = best.out - best.in;
          const m = (x) => r3(best.at + Math.min(L, Math.max(0, x - best.in)));
          if (!by.has(best)) by.set(best, []);
          by.get(best).push({ ...w, start: m(w.start), end: m(w.end) });
        } else if (best) dropped.push({ inbox, text: w.text, start: w.start, end: w.end, phan: r2(share) });
      }
      for (const words of by.values()) segments.push({ start: words[0].start, end: words.at(-1).end, text: words.map((w) => w.text).join(" "), words });
    }
  }
  segments.sort((a, b) => a.start - b.start);
  return { segments, dropped, unplaced, unplacedCount };
}

const tokens = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").replace(/[đĐ]/g, "d").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);

/**
 * So các câu chép lại từ `media/loi.wav` với `clip.json.script` (B5): câu có ≥ 2 chữ mà dưới một nửa số chữ có trong script là
 * "câu lạ" (chữ ảo của máy chép, hay lời không thuộc kịch bản). So không dấu, không phân biệt hoa thường, bỏ dấu câu.
 * Trả {checked, la:[{start,end,text,khop}]}.
 */
export function compareToScript(segments, script) {
  const known = new Set((Array.isArray(script) ? script : [script]).flatMap(tokens));
  const la = [];
  let checked = 0;
  for (const s of segments ?? []) {
    const tk = tokens(s.text);
    if (tk.length < 2) continue;
    checked++;
    const khop = r2(tk.filter((x) => known.has(x)).length / tk.length);
    if (khop < 0.5) la.push({ start: s.start, end: s.end, text: s.text, khop });
  }
  return { checked, la };
}

export const sha256File = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");

const cheHits = (P) => (JSON.parse(readFileSync(join(P, "clip.json"), "utf8")).nhay_cam ?? [])
  .filter((h) => h.quyet === "che" && h.inbox)
  .map(({ pattern, inbox, start, end }) => ({ pattern, inbox, start, end }))
  .sort((a, b) => a.inbox.localeCompare(b.inbox) || a.start - b.start || a.end - b.end || String(a.pattern).localeCompare(String(b.pattern)));

/**
 * Ghi `data/loi-che.json` = {sha256 của media/loi.wav ĐÃ che, khoang:[{start,end}] giờ timeline, hits:[{pattern,inbox,start,end}]
 * các hit `che` của clip.json lúc che} ngay sau bước che (M-2, I-2).
 */
export function writeCheRecord(P, khoang) {
  const rec = { sha256: sha256File(join(P, "media", "loi.wav")), khoang, hits: cheHits(P), ghiLuc: new Date().toISOString() };
  const f = join(P, "data", "loi-che.json");
  writeFileSync(`${f}.part`, `${JSON.stringify(rec, null, 1)}\n`);
  renameSync(`${f}.part`, f);
  return rec;
}

/**
 * Trạng thái che tiếng của dự án (M-2, I-2): `can_che` = số hit `quyet` = `che` có `inbox` trong `clip.json.nhay_cam`; khi > 0 thì
 * `media/loi.wav` phải có đúng sha256 đã ghi ở `data/loi-che.json` VÀ danh sách hit che lúc ghi phải trùng danh sách hiện tại.
 * Trả {can_che, ok, sha256 (của loi.wav hiện tại), ghi (sha đã ghi, hoặc null), ly_do?}. `ly_do`: `chua_ghi` (chưa che lần nào),
 * `sha_doi` (lời đã dựng lại sau lần che), `hit_doi` (thêm/bớt/đổi hit che; bản ghi cũ không có `hits` cũng tính là đổi).
 */
export function cheStatus(P) {
  const hits = cheHits(P);
  const can_che = hits.length;
  const sha256 = sha256File(join(P, "media", "loi.wav"));
  const f = join(P, "data", "loi-che.json");
  const rec = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
  const ghi = rec?.sha256 ?? null;
  if (can_che === 0) return { can_che, ok: true, sha256, ghi };
  const ly_do = !rec ? "chua_ghi" : ghi !== sha256 ? "sha_doi" : JSON.stringify(rec.hits ?? null) !== JSON.stringify(hits) ? "hit_doi" : null;
  return ly_do ? { can_che, ok: false, sha256, ghi, ly_do } : { can_che, ok: true, sha256, ghi };
}
