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
 * m-5: được thay `media/loi.wav` bằng bản công cụ vừa dựng (`moi`) không? Công cụ ghi sha của file nó ghi ở
 * `data/loi-cat.json.loiSha256` (lệnh che ghi sha sau khi che ở `data/loi-che.json`). Trả {hanh_dong: "thay"|"dung", ly_do, canh_bao?}:
 *  - chưa có `loi.wav`, `loi.wav` trùng bản mới, hay `loi.wav` đúng một sha công cụ đã ghi → `thay`;
 *  - khác sha đã ghi (`sua_tay`), hay dự án cũ không ghi sha mà bản mới khác (`khong_co_dau`) → `dung` (hỏi chủ kênh), trừ khi
 *    `catLai` (ghi chú Sửa cho cắt lại lời): `thay` kèm `canh_bao`. Không ghi file nào.
 *  - `loi-cat.json.giuTay` (chủ kênh đã trả lời "Giữ", `recordGiuTay`) = sha của `loi.wav` hiện tại → `giu_tay`: bỏ qua bước lời,
 *    không hỏi (trừ khi `catLai`). File đổi nữa thì sha khác `giuTay` → hỏi lại như trên. `moi` có thể null (kiểm trước khi cắt).
 */
export function loiWavGuard(P, moi, { catLai = false } = {}) {
  const f = join(P, "media", "loi.wav");
  if (!existsSync(f)) return { hanh_dong: "thay", ly_do: "chua_co" };
  const cu = sha256File(f);
  const doc = (x) => { try { return JSON.parse(readFileSync(join(P, "data", x), "utf8")); } catch { return null; } };
  if (!catLai && doc("loi-cat.json")?.giuTay === cu) return { hanh_dong: "giu_tay", ly_do: "chu_kenh_giu", sha256: cu };
  if (moi && cu === sha256File(moi)) return { hanh_dong: "thay", ly_do: "trung" };
  const ghi = [doc("loi-cat.json")?.loiSha256, doc("loi-che.json")?.sha256].filter((x) => typeof x === "string");
  if (ghi.includes(cu)) return { hanh_dong: "thay", ly_do: "cong_cu_ghi" };
  const ly_do = ghi.length ? "sua_tay" : "khong_co_dau";
  if (catLai) return { hanh_dong: "thay", ly_do, canh_bao: `media/loi.wav cũ (sha ${cu.slice(0, 12)}…) không phải bản công cụ ghi: có thể đã sửa tay; đã cắt lại theo ghi chú Sửa (cat_lai)` };
  return { hanh_dong: "dung", ly_do, sha256: cu };
}

/** Chủ kênh trả lời "Giữ" cho câu hỏi lời sửa tay: ghi sha của `media/loi.wav` đang có vào `data/loi-cat.json.giuTay` (khoá riêng,
 * không phải `loiSha256`: công cụ không bao giờ coi file đó là của nó). Giữ mọi khoá khác; chưa có `loi-cat.json` thì tạo. */
export function recordGiuTay(P) {
  const f = join(P, "data", "loi-cat.json");
  let lc = {};
  if (existsSync(f)) lc = JSON.parse(readFileSync(f, "utf8"));
  const giuTay = sha256File(join(P, "media", "loi.wav"));
  const tmp = `${f}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify({ ...lc, giuTay }, null, 1));
  renameSync(tmp, f);
  return giuTay;
}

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
 * `sha_doi` (lời đã dựng lại sau lần che), `hit_doi` (thêm/bớt/đổi hit che; bản ghi cũ không có `hits` cũng tính là đổi; bớt hết hit che
 * mà `loi.wav` vẫn đúng sha của bản đã che cũng là `hit_doi`, E7).
 */
export function cheStatus(P) {
  const hits = cheHits(P);
  const can_che = hits.length;
  const sha256 = sha256File(join(P, "media", "loi.wav"));
  const f = join(P, "data", "loi-che.json");
  const rec = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
  const ghi = rec?.sha256 ?? null;
  if (can_che === 0) {
    // E7: bớt hết hit che sau lần che mà loi.wav vẫn là bản đã che (cùng sha) → tiếng bíp cũ còn đó: phải dựng lại lời
    // Fix I1: chỉ khi thật sự có khoảng đã che (khoang không rỗng). Bản ghi cũ không có `khoang` thì theo `hits`.
    const conBip = rec && ghi === sha256 && (Array.isArray(rec.khoang) ? rec.khoang.length > 0 : (rec.hits ?? []).length > 0);
    return conBip ? { can_che, ok: false, sha256, ghi, ly_do: "hit_doi" } : { can_che, ok: true, sha256, ghi };
  }
  const ly_do = !rec ? "chua_ghi" : ghi !== sha256 ? "sha_doi" : JSON.stringify(rec.hits ?? null) !== JSON.stringify(hits) ? "hit_doi" : null;
  return ly_do ? { can_che, ok: false, sha256, ghi, ly_do } : { can_che, ok: true, sha256, ghi };
}

/** Chữ phụ đề chỉ được khớp với chữ nghe được cách nó tối đa chừng này giây (giờ máy chép lệch tới ~1,6 s). */
export const RETIME_MAX_SHIFT = 2;

/**
 * E2: đặt lại giờ phụ đề theo bản chép DTW của chính `media/loi.wav` (`heard` = kết quả `transcribe.mjs --wav`). Chữ của phụ đề giữ
 * nguyên; chỉ đổi giờ. Hai dãy chữ (không dấu, chữ thường, bỏ dấu câu) được ghép theo thứ tự (dãy con chung dài nhất), mỗi cặp cách
 * nhau ≤ 2 s. Chữ khớp lấy `start`/`end` của chữ nghe được; chữ không khớp nằm giữa hai mốc thì chia đều khoảng giữa hai mốc; trước mốc
 * đầu hay sau mốc cuối thì dời cùng độ lệch của mốc gần nhất. Không có mốc nào thì giữ nguyên. Giờ luôn đơn điệu.
 * Trả {segments, khop, noi_suy, chi_trong_loi:[{text,start,end}] (chữ nghe được trên loi.wav mà phụ đề không có: có thể là chữ rơi ở mép
 * đoạn, hoặc máy nghe khác)}.
 */
export function retimeWords(segments, heard) {
  const capFlat = [];
  (segments ?? []).forEach((g, gi) => (g.words ?? []).forEach((w, wi) => capFlat.push({ gi, wi, w, k: tokens(w.text).join(" ") })));
  const hw = (heard?.segments ?? []).flatMap((s) => s.words ?? []).filter((w) => Number.isFinite(w.start)).map((w) => ({ w, k: tokens(w.text).join(" ") }));
  const n = capFlat.length, m = hw.length;
  const ok = (i, j) => capFlat[i].k !== "" && capFlat[i].k === hw[j].k && Math.abs(capFlat[i].w.start - hw[j].w.start) <= RETIME_MAX_SHIFT;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = ok(i, j) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pair = new Map(), used = new Set();
  for (let i = 0, j = 0; i < n && j < m;) {
    if (ok(i, j) && L[i][j] === L[i + 1][j + 1] + 1) { pair.set(i, j); used.add(j); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  const out = (segments ?? []).map((g) => ({ ...g, words: (g.words ?? []).map((w) => ({ ...w })) }));
  const at = (i) => out[capFlat[i].gi].words[capFlat[i].wi];
  const anchors = [...pair.keys()].sort((a, b) => a - b);
  let noi_suy = 0;
  if (anchors.length) {
    for (const i of anchors) { const h = hw[pair.get(i)].w; at(i).start = r3(h.start); at(i).end = r3(h.end); }
    for (let i = 0; i < n; i++) {
      if (pair.has(i)) continue;
      const prev = anchors.filter((a) => a < i).at(-1), next = anchors.find((a) => a > i);
      const x = at(i), len = Math.max(0.08, capFlat[i].w.end - capFlat[i].w.start);
      if (prev !== undefined && next !== undefined) {
        const a = at(prev).end, b = at(next).start, slots = next - prev - 1, q = i - prev - 1;
        const step = Math.max(0, b - a) / slots;
        x.start = r3(a + q * step); x.end = r3(a + (q + 1) * step);
      } else {
        const ref = prev ?? next, d = at(ref).start - capFlat[ref].w.start;
        x.start = r3(capFlat[i].w.start + d); x.end = r3(x.start + len);
      }
      noi_suy++;
    }
    let last = -Infinity;
    for (let i = 0; i < n; i++) { const x = at(i); if (x.start < last) x.start = last; if (x.end < x.start) x.end = x.start; last = x.start; }
    for (const g of out) if (g.words.length) { g.start = g.words[0].start; g.end = g.words.at(-1).end; }
  }
  const chi_trong_loi = hw.filter((_, j) => !used.has(j)).map(({ w }) => ({ text: w.text, start: w.start, end: w.end }));
  return { segments: anchors.length ? out : segments, khop: anchors.length, noi_suy, chi_trong_loi };
}
