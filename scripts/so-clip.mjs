/**
 * Số Clip theo thứ tự lên sóng (E6, E9).
 *
 *   node scripts/so-clip.mjs <ke-hoach.json> [--code <mã>] [--kenh <docsDir>/kenh.json]
 *
 * <ke-hoach.json> = mảng các dòng `Kế hoạch tháng` (mọi tháng) {"Mã", "Ngày đăng", "Giờ", "Duyệt"} chép từ Sheet.
 * Không có --code: in {mã: số Clip}. Có --code: in {code, so_clip, NN (hai chữ số, cho thư mục gói đăng), tap, nhan}; `tap` theo
 * `kenh.json.moc_ngay`: {dem_theo: "ngay_dang", ngay_0, tong, tong_tu_ngay} → N = Ngày đăng của dòng − ngay_0 (từ tong_tu_ngay
 * tap là chuỗi "N/tong"), hoặc kiểu cũ {theo_so_clip: true, lech, tu_clip} (null khi chưa tới tu_clip hay không dùng kiểu nào).
 * `nhan` = `nhan_tap` với {n} = tap (tap đã có "/" thì phần "/90" sẵn trong nhan_tap không lặp lại).
 * Dòng sai (Ngày đăng sai dạng, mã trùng) chỉ bị bỏ qua kèm cảnh báo ở stderr; chính --code có dòng sai hay bị trùng → lỗi (1).
 * Thoát 0 xong; 3 mã không có trong kế hoạch (hay dòng Bỏ); 1 sai cách dùng hoặc lỗi.
 */
import { readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { clipNumbersDetailed, tapTheoSoClip, tapTheoNgayDang } from "./lib/schedule.mjs";

/** Nhãn từ nhan_tap; tap dạng "4/90" thì bỏ "/90" có sẵn sau {n} để không thành "4/90/90". */
export function nhanTap(nhan_tap, tap) {
  if (tap == null || !nhan_tap) return null;
  const t = String(tap);
  let s = String(nhan_tap);
  if (t.includes("/")) s = s.replace(/\{n\}\/\d+/g, "{n}");
  return s.split("{n}").join(t);
}

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const f = positional[0];
  if (!f) { console.error("Cách dùng: so-clip.mjs <ke-hoach.json> [--code <mã>] [--kenh <kenh.json>]"); process.exit(1); }
  try {
    const { so, ngay, bo_qua } = clipNumbersDetailed(JSON.parse(readFileSync(f, "utf8")));
    for (const b of bo_qua) console.error(`Cảnh báo: bỏ qua dòng ${b.code}: ${b.ly_do}`);
    if (typeof flags.code !== "string") { process.stdout.write(`${JSON.stringify(so)}\n`); process.exit(0); }
    const n = so[flags.code];
    const sai = bo_qua.find((b) => b.code === flags.code);   // dòng sai hay mã trùng của chính mã được hỏi: không đoán
    if (sai) { console.error(`Lỗi: dòng ${flags.code} sai: ${sai.ly_do}`); process.exit(1); }
    if (!n) { console.error(`Mã ${flags.code} không có trong Kế hoạch tháng (hoặc dòng đã Bỏ)`); process.exit(3); }
    const kenh = typeof flags.kenh === "string" ? JSON.parse(readFileSync(flags.kenh, "utf8")) : {};
    const tap = kenh.moc_ngay?.dem_theo === "ngay_dang" ? tapTheoNgayDang(ngay[flags.code], kenh.moc_ngay) : tapTheoSoClip(n, kenh.moc_ngay);
    const nhan = nhanTap(kenh.nhan_tap, tap);
    process.stdout.write(`${JSON.stringify({ code: flags.code, so_clip: n, NN: String(n).padStart(2, "0"), tap, nhan })}\n`);
  } catch (e) { console.error(`Lỗi: ${e.message}`); process.exit(1); }
}
