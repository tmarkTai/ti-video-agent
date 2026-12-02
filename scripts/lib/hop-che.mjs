/**
 * Hộp che `box` = [x, y, rộng, cao] theo khung dọc 1080×1920 (null = che cả khung). Mọi chỗ dựng box từ toạ độ đo được (Phân cảnh
 * `risks[].box`, Kiểm duyệt nêu vùng biển số, Dựng `cat.json.covers`) phải kẹp vào khung: toạ độ nới thêm hay đọc trên ảnh phóng có
 * thể vượt mép (vd. x 1000–1120), và nap-cat từ chối khối che vượt khung.
 */
export const KHUNG = Object.freeze({ W: 1080, H: 1920 });
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r2 = (x) => Math.round(x * 100) / 100;

/** Kẹp box vào khung. null giữ nguyên (che cả khung). Box nằm hẳn ngoài khung (không còn gì để che) → null; người gọi bỏ khối đó. */
export function kepHop(box, { W = KHUNG.W, H = KHUNG.H } = {}) {
  if (box == null) return null;
  if (!Array.isArray(box) || box.length !== 4 || !box.every(isNum)) throw new Error(`box phải là [x, y, rộng, cao]: ${JSON.stringify(box)}`);
  const [x, y, w, h] = box;
  const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
  if (!(x1 > x0) || !(y1 > y0)) return null;
  return [r2(x0), r2(y0), r2(x1 - x0), r2(y1 - y0)];
}

/** Box đã kẹp từ toạ độ hai góc {x0, x1, y0, y1} (cách Kiểm duyệt ghi "x 1000–1120, y 1000–1100"). */
export function hopTuToaDo({ x0, x1, y0, y1 }, khung) {
  return kepHop([Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)], khung);
}

/** Lỗi của một box (mảng chuỗi; rỗng = đạt). null hợp lệ (che cả khung). */
export function kiemHop(box, { W = KHUNG.W, H = KHUNG.H } = {}) {
  if (box == null) return [];
  if (!Array.isArray(box) || box.length !== 4 || !box.every(isNum)) return ["box phải là [x, y, rộng, cao] (4 số)"];
  const [x, y, w, h] = box;
  const loi = [];
  if (!(w > 0) || !(h > 0)) loi.push("rộng và cao phải > 0");
  if (x < 0 || x + w > W + 1e-6) loi.push(`vượt khung ngang: x ${r2(x)}–${r2(x + w)} ngoài 0..${W}`);
  if (y < 0 || y + h > H + 1e-6) loi.push(`vượt khung dọc: y ${r2(y)}–${r2(y + h)} ngoài 0..${H}`);
  return loi;
}

/** Mọi box trong một file json: `covers[].box` (cat.json) và `scenes[].risks[].box` (clip.json, canh.json). [{cho, box, ref}]. */
function moiHop(doc) {
  const out = [];
  (Array.isArray(doc?.covers) ? doc.covers : []).forEach((c, i) => { if (c && "box" in c) out.push({ cho: `covers[${i}].box`, box: c.box, ref: c }); });
  (Array.isArray(doc?.scenes) ? doc.scenes : []).forEach((s, i) => (Array.isArray(s?.risks) ? s.risks : []).forEach((r, j) => {
    if (r && "box" in r) out.push({ cho: `scenes[${i}].risks[${j}].box`, box: r.box, ref: r });
  }));
  return out;
}

/** Kiểm mọi box của `doc`: [{cho, box, loi:[…]}] những box sai. */
export function kiemFile(doc, khung) {
  return moiHop(doc).map(({ cho, box }) => ({ cho, box, loi: kiemHop(box, khung) })).filter((x) => x.loi.length);
}

/** Kẹp tại chỗ mọi box vượt khung của `doc`: [{cho, truoc, sau}] đã sửa. Box sai dạng thì không sửa (kiemFile vẫn báo). */
export function kepFile(doc, khung) {
  const sua = [];
  for (const { cho, box, ref } of moiHop(doc)) {
    if (!kiemHop(box, khung).some((m) => m.startsWith("vượt khung"))) continue;
    const sau = kepHop(box, khung);
    ref.box = sau;
    sua.push({ cho, truoc: box, sau });
  }
  return sua;
}
