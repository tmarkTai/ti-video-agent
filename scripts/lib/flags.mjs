import { existsSync, readFileSync, statSync } from "node:fs";

const L = "\\p{L}\\p{N}";
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Mỗi ký tự của từ cấm có thể bị chen dấu chấm, khoảng trắng, gạch.
function bannedRegex(term) {
  const chars = [...term.normalize("NFC").replace(/[\s.\-_]+/g, "")].map(esc);
  if (!chars.length) return null;
  return new RegExp(`(?<![${L}])${chars.join("[\\s.\\-_]*")}(?![${L}])`, "giu");
}

const FIXED = [
  new RegExp(`(?<![${L}])\\d+(?:[.,]\\d+)?\\s*(?:tr|triệu|củ|k|nghìn|tỷ)\\d*(?!\\p{L})`, "giu"),
  /cam\s+kết/giu,
  /chắc\s+chắn/giu,
  /bao\s+đậu/giu,
  new RegExp(`(?<![${L}])lương(?![${L}])`, "giu"),
];

// E8: nhóm giai đoạn = mục của danh sách từ (config.sensitiveList) có `giai_doan` (vd "an_danh"). Không viết cứng ở đây:
// danh sách không có nhóm thì không bắt gì thêm. Pattern: chữ thường; `{so}` = một số; `%` = "%" hoặc "phần trăm".
const NUM = "\\d+(?:[.,]\\d+)?";
function stageRegex(pattern) {
  const toks = String(pattern).normalize("NFC").trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return null;
  const tok = (t) => t.split(/(\{so\}|%)/).filter(Boolean).map((x) => (x === "{so}" ? NUM : x === "%" ? "\\s*(?:%|phần\\s*trăm)" : esc(x))).join("");
  return new RegExp(`(?<![${L}])${toks.map(tok).join("\\s+")}(?![${L}])`, "giu");
}
const groupCache = new Map();
/** Đọc các nhóm giai đoạn từ file danh sách từ. Thiếu file → [] (kênh không dùng nhóm). File có mà hỏng (không phải JSON, không
 * phải mảng) → ném lỗi nêu tên file: không lặng lẽ bỏ nhóm (đóng khi hỏng). */
export function readStageGroups(file) {
  if (!file) return [];
  if (!existsSync(file)) return [];
  const st = statSync(file), key = `${file}|${st.mtimeMs}|${st.size}`;
  if (groupCache.has(key)) return groupCache.get(key);
  let raw;
  try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (e) {
    throw new Error(`File danh sách từ hỏng, không đọc được (${file}): ${e.message}. Sửa file rồi chạy lại; chưa sửa thì không quét được nhóm giai đoạn.`);
  }
  if (!Array.isArray(raw)) throw new Error(`File danh sách từ hỏng (${file}): phải là mảng các mục.`);
  const out = raw.filter((e) => e && typeof e === "object" && typeof e.giai_doan === "string" && Array.isArray(e.patterns));
  groupCache.set(key, out);
  return out;
}

const PHASES = ["an_danh", "lo_dien"];
/** I-1: cấu hình quét theo giai đoạn Điều phối giao (Sheet `Cấu hình.giai_doan` thắng `config.phase`). Không giao (trống) →
 * bỏ `phase`: mọi nhóm giai đoạn đều áp (đóng khi thiếu). Giá trị khác `an_danh`/`lo_dien` → ném lỗi (không quét). */
export function withSheetPhase(cfg, giaiDoan) {
  const g = giaiDoan === undefined || giaiDoan === null ? "" : String(giaiDoan).trim();
  if (g && !PHASES.includes(g)) throw new Error(`giai_doan không hợp lệ: "${g}" (chỉ nhận ${PHASES.join(" hoặc ")}; trống = áp mọi nhóm).`);
  const out = { ...cfg };
  if (g) out.phase = g; else delete out.phase;
  return out;
}

/** `index` tính trên chuỗi đã chuẩn hoá NFC (không phải chuỗi gốc nếu gốc ở dạng NFD).
 * Mọi kết quả đều flag 1 (cần người duyệt). Nhóm giai đoạn (`cfg.stageGroups`, mặc định đọc từ `cfg.sensitiveList`) chỉ áp khi
 * `giai_doan` của nhóm = `cfg.phase`, hoặc khi chưa rõ giai đoạn; hit của nhóm có thêm `nhom` = category. */
export function scanText(text, cfg = {}) {
  text = String(text).normalize("NFC");
  const res = [];
  const pats = [...(cfg.bannedTerms ?? []).map(bannedRegex).filter(Boolean), ...FIXED];
  for (const re of pats) {
    for (const m of text.matchAll(re)) res.push({ flag: 1, match: m[0], index: m.index });
  }
  const groups = cfg.stageGroups ?? readStageGroups(cfg.sensitiveList);
  for (const g of groups) {
    if (cfg.phase && g.giai_doan !== cfg.phase) continue;
    for (const re of g.patterns.map(stageRegex).filter(Boolean)) {
      for (const m of text.matchAll(re)) {
        if (res.some((r) => r.index <= m.index && r.index + r.match.length >= m.index + m[0].length)) continue;
        res.push({ flag: 1, match: m[0], index: m.index, nhom: String(g.category ?? g.giai_doan) });
      }
    }
  }
  return res.sort((a, b) => a.index - b.index);
}
