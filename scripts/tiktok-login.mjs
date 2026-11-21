/**
 * Mở Google Chrome (có giao diện) với hồ sơ riêng <profileDir> tại trang đăng nhập TikTok để CHỦ KÊNH tự đăng nhập.
 *
 *   node scripts/tiktok-login.mjs [--config p]
 *
 * Script không gõ gì vào trang, không đọc mật khẩu hay mã, không đọc/xuất cookie.
 * Nó chỉ mở trang rồi chờ chủ kênh đóng cửa sổ; phiên đăng nhập nằm lại trong hồ sơ cho tiktok-upload.mjs dùng.
 * In một dòng JSON {ok, profileDir}.
 */
import { mkdirSync } from "node:fs";
import { loadConfig } from "./lib/config.mjs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { LOGIN_URL } from "./lib/tiktok-page.mjs";
import { defaultLaunch, LAUNCH_OPTIONS } from "./tiktok-upload.mjs";

export function parseLoginArgs(argv) {
  const { flags } = parseArgs(argv);
  return { config: typeof flags.config === "string" ? flags.config : undefined };
}

export async function tiktokLogin({ config, launch = defaultLaunch, log = (m) => console.error(m) }) {
  const profileDir = config?.profileDir;
  if (!profileDir) throw new Error("Cấu hình thiếu profileDir (thư mục hồ sơ trình duyệt)");
  mkdirSync(profileDir, { recursive: true, mode: 0o700 });
  const context = await launch(profileDir, { ...LAUNCH_OPTIONS });
  let done;
  const finished = new Promise((r) => { done = r; });
  context.on("close", () => done());
  // Trên macOS đóng cửa sổ cuối chưa chắc thoát Chrome: coi như xong khi không còn tab nào.
  const watch = (p) => p.on("close", () => { if (context.pages().every((x) => x === p || x.isClosed?.())) done(); });
  context.on("page", watch);
  const page = context.pages()[0] ?? (await context.newPage());
  watch(page);
  await page.goto(LOGIN_URL);
  log([
    "Đã mở Chrome với hồ sơ riêng cho TikTok:",
    `  ${profileDir}`,
    "Anh tự đăng nhập đúng tài khoản kênh trong cửa sổ này (Claude không gõ gì, không đọc mật khẩu).",
    "Đăng nhập xong, kiểm tra thấy trang TikTok đã vào tài khoản, rồi ĐÓNG cửa sổ Chrome đó để kết thúc.",
  ].join("\n"));
  await finished;
  await context.close().catch(() => {});
  return { ok: true, profileDir };
}

if (isMain(import.meta.url)) {
  try {
    const { config: configPath } = parseLoginArgs(process.argv.slice(2));
    const r = await tiktokLogin({ config: loadConfig(configPath) });
    console.log(JSON.stringify(r));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
