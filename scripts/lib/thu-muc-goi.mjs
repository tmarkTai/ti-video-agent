import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NEW = /^Clip (\d{2,}) - (.+?)_/;

/** Thư mục trong `Xuất ra` thuộc mã `code`: dạng mới "Clip NN - <mã>_…" hay dạng cũ "…_<mã>_…" (đúng mã, không phải mã gần giống). */
function foldersOf(dirs, code) {
  const old = new RegExp(`(^|_)${esc(code)}_`);
  return dirs.filter((d) => { const m = d.match(NEW); return m ? m[2] === code : old.test(d); });
}

/**
 * I-6: thư mục gói đăng của mã `code`. Số Clip của một mã đóng băng lúc thư mục gói được tạo lần đầu:
 *  - mã đã có một thư mục trong `Xuất ra` → dùng đúng thư mục đó; số = số trong tên (dạng cũ: `clip.so_clip` hay null), không đánh lại;
 *  - mã có từ hai thư mục → dừng (`hai_thu_muc`);
 *  - chưa có → số = `clip.so_clip` (đã đóng băng trước đó) hay `nn` (Điều phối tính); số đó đã thuộc thư mục của mã khác → dừng
 *    (`so_clip_da_dung`), không tạo; không có số → `thieu_so_clip`.
 * Không ghi gì. Trả {ok:true, out, so_clip, NN, moi} hay {ok:false, ly_do, needs_owner, thu_muc}.
 */
export function resolvePackageDir({ xuatRa, code, nn, slug, clip = {} }) {
  if (!code) throw new Error("thiếu mã clip");
  const dirs = existsSync(xuatRa) ? readdirSync(xuatRa).filter((d) => statSync(join(xuatRa, d)).isDirectory()) : [];
  const mine = foldersOf(dirs, code);
  if (mine.length > 1) {
    return { ok: false, ly_do: "hai_thu_muc", thu_muc: mine, needs_owner: `Mã ${code} có ${mine.length} thư mục gói trong Xuất ra (${mine.join("; ")}). Anh giữ thư mục nào? Em không đoán.` };
  }
  if (mine.length === 1) {
    const m = mine[0].match(NEW);
    const so = m ? Number(m[1]) : Number.isInteger(clip.so_clip) ? clip.so_clip : null;
    return { ok: true, out: join(xuatRa, mine[0]), so_clip: so, NN: so === null ? null : String(so).padStart(2, "0"), moi: false };
  }
  const so = Number.isInteger(clip.so_clip) && clip.so_clip > 0 ? clip.so_clip : /^\d+$/.test(String(nn ?? "").trim()) ? Number(nn) : null;
  if (!so) return { ok: false, ly_do: "thieu_so_clip", thu_muc: [], needs_owner: null };
  const NN = String(so).padStart(2, "0");
  const taken = dirs.filter((d) => { const m = d.match(NEW); return m && Number(m[1]) === so && m[2] !== code; });
  if (taken.length) {
    const other = taken.map((d) => d.match(NEW)[2]);
    return { ok: false, ly_do: "so_clip_da_dung", thu_muc: taken, needs_owner: `Số Clip ${NN} đã là gói của mã ${other.join(", ")} ("${taken.join("; ")}"); mã ${code} cũng tính ra Clip ${NN}. Em không tạo thư mục thứ hai cùng số. Duyệt + Ghi chú 'Clip <số>' = dùng số anh chọn cho mã ${code} (em dựng lại với đúng số đó); hay anh đổi tên thư mục cũ rồi Duyệt.` };
  }
  if (!slug) throw new Error("thiếu tên ngắn (--slug) để đặt thư mục mới");
  return { ok: true, out: join(xuatRa, `Clip ${NN} - ${code}_${slug}`), so_clip: so, NN, moi: true };
}
