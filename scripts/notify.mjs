/**
 * Gửi một tin nhắn cho chủ kênh qua Telegram Bot API (dùng được khi chạy tự động, không cần plugin Telegram của Claude).
 *
 *   node scripts/notify.mjs --text "…" [--link <url>] [--dry-run] [--config p]
 *
 * Cần trong config.json: "telegram": {"chatId": "…", "tokenFile": "<file chứa TELEGRAM_BOT_TOKEN=… hoặc token trần, ngoài repo>"}.
 * In một dòng JSON ra stdout: {sent:true} hoặc {sent:false, reason}. Thoát 0 kể cả khi không gửi được
 * (lý do nằm trong JSON; thông báo hỏng không được làm hỏng lần chạy). Thoát 1 chỉ khi sai cách dùng.
 * Không bao giờ in token.
 */
import { loadConfig } from "./lib/config.mjs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { notify } from "./lib/notify.mjs";

export { notify };

if (isMain(import.meta.url)) {
  const { flags } = parseArgs(process.argv.slice(2));
  const str = (k) => (typeof flags[k] === "string" && flags[k].trim() !== "" ? flags[k] : undefined);
  if (!str("text")) {
    console.error('Cách dùng: notify.mjs --text "…" [--link <url>] [--dry-run] [--config p]');
    process.exit(1);
  }
  let result;
  try {
    const cfg = loadConfig(str("config"));
    result = await notify({ text: str("text"), link: str("link") }, cfg, { dryRun: flags["dry-run"] === true });
  } catch (e) {
    result = { sent: false, reason: "khong_doc_duoc_cau_hinh" };
  }
  if (!result.sent) console.error(`Không gửi được thông báo: ${result.reason}`);
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exit(0);
}
