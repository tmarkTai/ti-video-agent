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

/** `index` tính trên chuỗi đã chuẩn hoá NFC (không phải chuỗi gốc nếu gốc ở dạng NFD).
 * Mọi kết quả đều flag 1 (cần người duyệt); khác biệt giữa các phase do bên gọi xử lý. */
export function scanText(text, cfg = {}) {
  text = String(text).normalize("NFC");
  const res = [];
  const pats = [...(cfg.bannedTerms ?? []).map(bannedRegex).filter(Boolean), ...FIXED];
  for (const re of pats) {
    for (const m of text.matchAll(re)) res.push({ flag: 1, match: m[0], index: m.index });
  }
  return res.sort((a, b) => a.index - b.index);
}
