import { readFileSync } from "node:fs";

export const MAX_TEXT = 4096;
export const TIMEOUT_MS = 15000;
const API = "https://api.telegram.org";
const TOKEN_RE = /^\d{5,}:[A-Za-z0-9_-]{20,}$/;

/** Đọc token bot từ file của chủ kênh: dòng `TELEGRAM_BOT_TOKEN=…` (có thể có export, nháy) hoặc token trần. Không thấy → null. */
export function readToken(file) {
  let text;
  try { text = readFileSync(file, "utf8"); } catch { return null; }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?TELEGRAM_BOT_TOKEN\s*=\s*(.*)$/.exec(line);
    const v = (m ? m[1] : line).trim().replace(/^(["'])(.*)\1$/, "$2").trim();
    if (TOKEN_RE.test(v)) return v;
  }
  return null;
}

/** Cắt `text` còn tối đa `max` đơn vị UTF-16 (kể cả dấu …), không cắt đôi cặp surrogate. */
function truncate(text, max) {
  if (text.length <= max) return text;
  let end = Math.max(0, max - 1);
  const c = text.charCodeAt(end - 1);
  if (end > 0 && c >= 0xd800 && c <= 0xdbff) end--;
  return `${text.slice(0, end)}…`;
}

/** Cắt text trước rồi mới nối đường dẫn, để đường dẫn không bao giờ bị cắt. */
function compose(text, link) {
  if (!link) return truncate(text, MAX_TEXT);
  const tail = `\n${link}`;
  if (tail.length >= MAX_TEXT) return truncate(tail.slice(1), MAX_TEXT);
  return truncate(text, MAX_TEXT - tail.length) + tail;
}

const isPlaceholder = (v) => v === undefined || v === null || String(v).trim() === "" || String(v).includes("PLACEHOLDER");

/**
 * Gửi tin nhắn thường qua Telegram Bot API. KHÔNG BAO GIỜ ném lỗi (thông báo hỏng không được làm hỏng lần chạy)
 * và không bao giờ để token lọt vào kết quả hay log. Trả {sent:true} hoặc {sent:false, reason}.
 * reason: chua_cau_hinh | khong_doc_duoc_token | thieu_noi_dung | dry_run | het_gio | loi_mang | http_<mã> | loi_khac
 */
export async function notify({ text, link } = {}, cfg = {}, { fetchImpl = globalThis.fetch, timeoutMs = TIMEOUT_MS, retryDelayMs = 1000, dryRun = false } = {}) {
  try {
    const tg = cfg?.telegram;
    if (!tg || isPlaceholder(tg.chatId) || isPlaceholder(tg.tokenFile)) return { sent: false, reason: "chua_cau_hinh" };
    if (typeof text !== "string" || !text.trim()) return { sent: false, reason: "thieu_noi_dung" };
    const token = readToken(tg.tokenFile);
    if (!token) return { sent: false, reason: "khong_doc_duoc_token" };
    if (dryRun) return { sent: false, reason: "dry_run", dryRun: true };
    const body = JSON.stringify({
      chat_id: tg.chatId,
      text: compose(text, link),
      disable_web_page_preview: true,
    });
    const url = `${API}/bot${token}/sendMessage`;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(new Error("timeout")), timeoutMs);
      try {
        const res = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, body, signal: ctl.signal });
        if (res.ok) return { sent: true };
        return { sent: false, reason: `http_${res.status}` };
      } catch (e) {
        if (ctl.signal.aborted) return { sent: false, reason: "het_gio" };
        if (attempt === 2) return { sent: false, reason: "loi_mang" };
        await new Promise((r) => setTimeout(r, retryDelayMs));
      } finally {
        clearTimeout(timer);
      }
    }
    return { sent: false, reason: "loi_mang" };
  } catch {
    return { sent: false, reason: "loi_khac" };
  }
}
