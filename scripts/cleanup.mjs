import { existsSync, lstatSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { loadConfig } from "./lib/config.mjs";
import { parseArgs, isMain } from "./lib/media.mjs";

function refuse(why) { return new Error(`Từ chối xoá: ${why}`); }

export async function cleanup({ config, code, days = 14, now = Date.now() }) {
  if (typeof code !== "string" || !code || code === "." || code === ".." || /[\\/]/.test(code) || code.includes("..")) {
    throw refuse(`mã clip không hợp lệ (${JSON.stringify(code)})`);
  }
  const work = resolve(config.workDir);
  const target = resolve(work, code);
  if (!target.startsWith(work + sep) || target === work) throw refuse("đường dẫn không nằm trong workDir");
  if (!existsSync(target)) return { removed: false, reason: "không có thư mục" };
  if (lstatSync(target).isSymbolicLink()) throw refuse("thư mục là symlink");
  if (!realpathSync(target).startsWith(realpathSync(work) + sep)) throw refuse("đường dẫn thật nằm ngoài workDir");
  const pj = join(target, "posted.json");
  if (!existsSync(pj)) return { removed: false, reason: "chưa có posted.json" };
  let postedAt;
  try { postedAt = Date.parse(JSON.parse(readFileSync(pj, "utf8")).postedAt); } catch { postedAt = NaN; }
  if (Number.isNaN(postedAt)) return { removed: false, reason: "posted.json không có postedAt hợp lệ" };
  if (now - postedAt < days * 86400000) return { removed: false, reason: `mới đăng chưa đủ ${days} ngày` };
  rmSync(target, { recursive: true, force: true });
  return { removed: true, path: target };
}

if (isMain(import.meta.url)) {
  const { flags } = parseArgs(process.argv.slice(2));
  if (typeof flags.posted !== "string") { console.error("Cách dùng: cleanup.mjs --posted <mã clip> --days 14"); process.exit(2); }
  try {
    const config = loadConfig(typeof flags.config === "string" ? flags.config : undefined);
    console.log(JSON.stringify(await cleanup({ config, code: flags.posted, days: Number(flags.days ?? 14) })));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
