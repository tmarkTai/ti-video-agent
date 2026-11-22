import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

/**
 * I-2: phụ đề của dự án đã dựng (đã duyệt) không đổi khi dựng lại, trừ khi có lý do. Dấu `data/phu-de-nguon.json` ghi cái gì đã
 * làm ra `compositions/captions.html`: {congCu: "nap-phu-de" (công cụ có --gap, giờ DTW) | "cu" (dự án dựng trước luật này),
 * gap, dtw, rangesSha (mã băm `loi-cat.json.ranges` lúc làm phụ đề), phuDeSha (mã băm `data/phu-de.json` lúc nạp), ghiLuc}.
 * File này nằm ngoài dấu dự án (project-fingerprint chỉ tính đầu vào dựng hình).
 */
export const MARK = "data/phu-de-nguon.json";
const h = (s) => createHash("sha256").update(s).digest("hex");
const read = (f) => (existsSync(f) ? readFileSync(f) : null);
const json = (f) => { const b = read(f); if (!b) return null; try { return JSON.parse(b.toString("utf8")); } catch { return null; } };

function state(P) {
  const lc = json(join(P, "data/loi-cat.json"));
  const pd = read(join(P, "data/phu-de.json"));
  const cap = read(join(P, "compositions/captions.html"));
  return {
    built: existsSync(join(P, "renders/nhap.json")) || existsSync(join(P, "renders/cuoi.json")),
    hasCaptions: Boolean(cap && /<p class="cg"/.test(cap.toString("utf8"))),
    rangesSha: lc?.ranges ? h(JSON.stringify(lc.ranges)) : null,
    phuDeSha: pd ? h(pd) : null,
    mark: json(join(P, MARK)),
  };
}
function write(P, obj) {
  const f = join(P, MARK), tmp = `${f}.tmp-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify(obj, null, 1)}\n`);
  renameSync(tmp, f);
}

/** Ghi dấu sau khi nạp phụ đề bằng công cụ mới (`nap-phu-de` có --gap, giờ đã đặt theo DTW ở mục 3c). */
export function writeCaptionMark(P, { gap = null, dtw = true, congCu = "nap-phu-de" } = {}) {
  const s = state(P);
  write(P, { congCu, gap, dtw, rangesSha: s.rangesSha, phuDeSha: s.phuDeSha, ghiLuc: new Date().toISOString() });
}

/** Lệnh lời (mục 3) gọi trước khi ghi đè `loi-cat.json`: dự án đã dựng, có phụ đề mà chưa có dấu → ghi dấu "cu" theo trạng thái
 * hiện tại (phụ đề đã duyệt làm từ đúng lời và `phu-de.json` này). Có dấu rồi, chưa dựng, chưa có phụ đề → không ghi. */
export function writeLegacyCaptionMark(P) {
  const s = state(P);
  if (s.mark || !s.built || !s.hasCaptions) return false;
  write(P, { congCu: "cu", gap: null, dtw: false, rangesSha: s.rangesSha, phuDeSha: s.phuDeSha, ghiLuc: new Date().toISOString() });
  return true;
}

/**
 * Cách làm phụ đề lần dựng này. Trả {che_do, ly_do, cong_cu, gap}:
 *  - `moi`: chép công cụ mới nếu thiếu --gap, mục 3c đặt lại giờ `phu-de.json`, nạp với --gap, rồi ghi dấu. Khi: chưa dựng
 *    (`chua_dung`), chưa có phụ đề (`chua_co_phu_de`), ghi chú Sửa chạm phụ đề (`sua_phu_de`), lời cắt lại sau lúc làm phụ đề
 *    (`loi_cat_lai`: `ranges` khác dấu).
 *  - `nap_lai`: chữ `phu-de.json` đổi (che chữ, sửa tay) mà lời không đổi: nạp lại bằng **công cụ của dự án**, `gap` của dấu
 *    (null = không --gap), không đặt lại giờ, rồi ghi lại dấu cùng `congCu`.
 *  - `giu`: không đụng phụ đề: không chép công cụ, không đặt lại giờ `phu-de.json`, không nạp lại. Dự án đã dựng không có dấu nào
 *    = dự án cũ, giữ.
 */
export function captionMode(P, { suaPhuDe = false } = {}) {
  const s = state(P), m = s.mark;
  const cong_cu = m && m.congCu !== "cu" ? "moi" : "cu";
  const moi = (ly_do) => ({ che_do: "moi", ly_do, cong_cu: "moi", gap: 0.35 });
  if (!s.built) return moi("chua_dung");
  if (!s.hasCaptions) return moi("chua_co_phu_de");
  if (suaPhuDe) return moi("sua_phu_de");
  if (!m) return { che_do: "giu", ly_do: "du_an_cu_khong_dau", cong_cu: "cu", gap: null };
  if (m.rangesSha !== s.rangesSha) return moi("loi_cat_lai");
  if (m.phuDeSha !== s.phuDeSha) return { che_do: "nap_lai", ly_do: "chu_phu_de_doi", cong_cu, gap: m.gap ?? null };
  return { che_do: "giu", ly_do: "khong_doi", cong_cu, gap: m.gap ?? null };
}
