/**
 * Khoá "mỗi lần chỉ một lượt chạy" cho Điều phối.
 *
 *   node scripts/lock.mjs acquire|release|heartbeat <tên> --pid <n> [--stale-minutes <n>] [--config p]
 *   node scripts/lock.mjs status <tên> [--stale-minutes <n>] [--config p]
 *
 * Khoá là thư mục <workDir>/_locks/<tên>.lock chứa owner.json {pid, startedAt, heartbeatAt, host, nonce}.
 * <tên> chỉ gồm a-z, 0-9, gạch ngang (tối đa 40 ký tự). --pid BẮT BUỘC với acquire, heartbeat, release: pid của
 * tiến trình sống suốt lượt chạy (không phải shell tạm chạy lệnh này). Khoá cũ (pid không còn chạy trên máy này,
 * hoặc heartbeat quá --stale-minutes, mặc định 180) bị tiếp quản khi acquire, qua mutex <tên>.takeover.
 * In một dòng JSON. Mã thoát: 0 thành công (acquire/release/heartbeat/status); 3 khoá đang do tiến trình khác giữ;
 * 1 sai cách dùng hoặc lỗi.
 *   acquire  -> {acquired:true,tookOver?} | {acquired:false,holder}
 *   release  -> {released:true} | {released:false,reason}   (không có khoá: 0; không phải chủ: 3)
 *   heartbeat-> {ok:true,heartbeatAt} | {ok:false,reason}    (không phải chủ: 3)
 *   status   -> {held:false} | {held:true,holder,stale}
 */
import { loadConfig } from "./lib/config.mjs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { acquireLock, releaseLock, heartbeat, lockStatus, DEFAULT_STALE_MINUTES } from "./lib/lock.mjs";

export { acquireLock, releaseLock, heartbeat, lockStatus };

const USAGE = "Cách dùng: lock.mjs acquire|release|status|heartbeat <tên> [--pid <n>] [--stale-minutes <n>] [--config p]";

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const [action, name] = positional;
  const usage = (m) => { console.error(m ? `${m}\n${USAGE}` : USAGE); process.exit(1); };
  if (!["acquire", "release", "status", "heartbeat"].includes(action) || !name) usage();
  const num = (v, dflt) => (v === undefined ? dflt : /^\d+$/.test(String(v)) ? Number(v) : NaN);
  if (["acquire", "release", "heartbeat"].includes(action) && flags.pid === undefined) {
    usage("Thiếu --pid <số>: pid của tiến trình sống suốt lượt chạy (không dùng shell tạm của lệnh này)");
  }
  const pid = num(flags.pid, process.ppid);
  const staleMinutes = num(flags["stale-minutes"], DEFAULT_STALE_MINUTES);
  if (!Number.isInteger(pid) || pid <= 0) usage("--pid phải là số nguyên dương");
  if (!Number.isFinite(staleMinutes) || staleMinutes <= 0) usage("--stale-minutes phải là số dương");
  let res;
  let code = 0;
  try {
    const cfg = loadConfig(typeof flags.config === "string" ? flags.config : undefined);
    if (action === "acquire") { res = acquireLock(name, cfg, { pid, staleMinutes }); code = res.acquired ? 0 : 3; }
    else if (action === "release") { res = releaseLock(name, cfg, { pid }); code = res.reason === "khong_phai_chu" ? 3 : 0; }
    else if (action === "heartbeat") { res = heartbeat(name, cfg, { pid }); code = res.ok ? 0 : res.reason === "khong_phai_chu" ? 3 : 1; }
    else res = lockStatus(name, cfg, { staleMinutes });
  } catch (e) {
    usage(e.message);
  }
  process.stdout.write(`${JSON.stringify(res)}\n`);
  process.exit(code);
}
