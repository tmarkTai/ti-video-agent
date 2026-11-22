import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { hostname } from "node:os";
import { join, resolve } from "node:path";

export const NAME_RE = /^[a-z0-9-]{1,40}$/;
export const DEFAULT_STALE_MINUTES = 180;
const ORPHAN_GRACE_MS = 60000; // thư mục khoá chưa có owner.json: cho người vừa tạo 1 phút để ghi

export const validLockName = (name) => typeof name === "string" && NAME_RE.test(name);

export function defaultPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

function paths(name, cfg) {
  if (!validLockName(name)) throw new Error(`Tên khoá không hợp lệ: ${JSON.stringify(name)} (chỉ nhận a-z, 0-9, gạch ngang, tối đa 40 ký tự)`);
  if (!cfg?.workDir) throw new Error("Cấu hình thiếu workDir");
  const base = join(resolve(cfg.workDir), "_locks");
  return { base, dir: join(base, `${name}.lock`), owner: join(base, `${name}.lock`, "owner.json") };
}

function ensureBase(base) {
  if (existsSync(base) && lstatSync(base).isSymbolicLink()) throw new Error(`Từ chối: ${base} là symlink`);
  mkdirSync(base, { recursive: true });
}

function readOwner(file) {
  try {
    const o = JSON.parse(readFileSync(file, "utf8"));
    if (Number.isInteger(o?.pid) && Number.isFinite(Date.parse(o.heartbeatAt))) return o;
  } catch {}
  return null;
}

function writeOwner(file, owner) {
  const tmp = `${file}.part`;
  writeFileSync(tmp, JSON.stringify(owner, null, 2));
  renameSync(tmp, file);
}

/** Nhịp tim hiệu lực: lớn nhất của owner.heartbeatAt và tệp hb-<nonce> (chỉ chủ khoá đó ghi tệp này). */
function effectiveHeartbeat(p, owner) {
  let t = Date.parse(owner.heartbeatAt);
  try {
    const hb = JSON.parse(readFileSync(join(p.dir, `hb-${owner.nonce}`), "utf8"));
    const x = Date.parse(hb.at);
    if (Number.isFinite(x) && x > t) t = x;
  } catch {}
  return t;
}

/** Lý do khoá cũ, hoặc null nếu còn hiệu lực. */
function staleReason(p, owner, { staleMinutes, nowMs, pidAlive }) {
  if (!owner) {
    let mtime = 0;
    try { mtime = statSync(p.dir).mtimeMs; } catch { return "thư mục khoá biến mất"; }
    return nowMs - mtime > ORPHAN_GRACE_MS ? "thư mục khoá không có owner.json hợp lệ" : null;
  }
  if (owner.host === hostname() && !pidAlive(owner.pid)) return `tiến trình ${owner.pid} không còn chạy`;
  const age = nowMs - effectiveHeartbeat(p, owner);
  if (age > staleMinutes * 60000) return `heartbeat cũ ${Math.round(age / 60000)} phút (quá ${staleMinutes})`;
  return null;
}

const TAKEOVER_MUTEX_MS = 30000; // mutex tiếp quản sống tối đa 30 giây

const sameOwner = (a, b) => (a === null && b === null) || (!!a && !!b && a.pid === b.pid && a.startedAt === b.startedAt && a.nonce === b.nonce);
const matches = (o, pid, nonce) => !!o && o.pid === pid && o.host === hostname() && typeof nonce === "string" && o.nonce === nonce;

function makeOwner(pid, nowMs) {
  const t = new Date(nowMs).toISOString();
  return { pid, startedAt: t, heartbeatAt: t, host: hostname(), nonce: randomBytes(8).toString("hex") };
}

/** Tạo khoá mới (mkdir nguyên tử + owner.json); EEXIST → null. Ghi xong đọc lại để chắc là của mình. */
function createLock(p, owner) {
  try { mkdirSync(p.dir); } catch (e) { if (e.code === "EEXIST") return null; throw e; }
  try {
    writeOwner(p.owner, owner);
    return sameOwner(readOwner(p.owner), owner) ? owner : null;
  } catch (e) {
    rmSync(p.dir, { recursive: true, force: true });
    throw e;
  }
}

// ---- mutex tiếp quản: thư mục <tên>.lock.takeover chứa mutex.json {pid, host, nonce, at} ----

function readMutexAt(dir) {
  try { return JSON.parse(readFileSync(join(dir, "mutex.json"), "utf8")); } catch { return null; }
}

/** Lấy mutex: true nếu là của mình (mkdir nguyên tử, rồi ghi mutex.json; người khác thấy thư mục chưa có json thì tính theo mtime). */
function takeMutex(mutex, nonce, pid) {
  try { mkdirSync(mutex); } catch (e) { if (e.code === "EEXIST") return false; throw e; }
  try {
    writeFileSync(join(mutex, "mutex.json"), JSON.stringify({ pid, host: hostname(), nonce, at: Date.now() }));
  } catch (e) { rmSync(mutex, { recursive: true, force: true }); throw e; }
  return true;
}

/** {stale, nonce}: mutex cũ khi chủ (cùng máy) đã chết hoặc quá 30 s; mutex không có mutex.json thì tính theo mtime thư mục. */
function mutexState(mutex, pidAlive) {
  const m = readMutexAt(mutex);
  let at;
  try { at = m && Number.isFinite(m.at) ? m.at : statSync(mutex).mtimeMs; } catch { return { stale: false, gone: true, nonce: null }; }
  const dead = !!m && m.host === hostname() && Number.isInteger(m.pid) && !pidAlive(m.pid);
  return { stale: dead || Date.now() - at > TAKEOVER_MUTEX_MS, nonce: m?.nonce ?? null };
}

/**
 * Phá mutex đã được phán là cũ (`judgedNonce`): rename sang tên riêng rồi KIỂM nonce bản vừa dời; nếu không phải mutex đã phán
 * (người khác vừa lấy mutex mới) thì trả lại và không làm gì. Trả {broken}.
 */
export function breakStaleMutex(mutex, judgedNonce, myNonce) {
  const moved = `${mutex}.broken-${myNonce}`;
  try { renameSync(mutex, moved); } catch (e) { if (e.code === "ENOENT") return { broken: true }; throw e; }
  const m = readMutexAt(moved);
  if ((m?.nonce ?? null) !== judgedNonce) {
    try { renameSync(moved, mutex); } catch {}
    return { broken: false };
  }
  rmSync(moved, { recursive: true, force: true });
  return { broken: true };
}

/** Bỏ mutex chỉ khi nó vẫn mang nonce của mình (rename → kiểm → xoá, nếu sai thì trả lại). */
function dropMutex(mutex, nonce) {
  const moved = `${mutex}.done-${nonce}`;
  try { renameSync(mutex, moved); } catch { return; }
  if (readMutexAt(moved)?.nonce === nonce) rmSync(moved, { recursive: true, force: true });
  else { try { renameSync(moved, mutex); } catch {} }
}

const defaultLog = (m) => console.error(m);

/**
 * Một lượt thử lấy khoá. Trả {acquired:true, nonce, tookOver?} | {acquired:false, holder} | {acquired:false, retry:true} (vừa phá một
 * mutex cũ: thử lại). Tiếp quản khoá cũ đi qua mutex; trong mutex: đọc lại owner.json, rename thư mục khoá sang tên rác rồi
 * kiểm owner.json trong bản vừa dời đúng là chủ cũ đã phán (pid+startedAt+nonce), sai thì trả lại; tạo khoá mới xong đọc lại.
 * `hooks` chỉ dùng cho test: afterStaleCheck, afterMutexAgeCheck, afterVerify.
 */
export function acquireOnce(name, cfg, { staleMinutes = DEFAULT_STALE_MINUTES, now = Date.now, pidAlive = defaultPidAlive, pid = process.pid, log = defaultLog, hooks = {} } = {}) {
  const p = paths(name, cfg);
  ensureBase(p.base);
  const mine = makeOwner(pid, now());
  if (createLock(p, mine)) return { acquired: true, nonce: mine.nonce };

  const owner = readOwner(p.owner);
  const why = existsSync(p.dir) ? staleReason(p, owner, { staleMinutes, nowMs: now(), pidAlive }) : "thư mục khoá biến mất";
  if (!why) return { acquired: false, holder: owner };
  hooks.afterStaleCheck?.();

  const mutex = `${p.dir}.takeover`;
  const myMutex = randomBytes(8).toString("hex");
  if (!takeMutex(mutex, myMutex, pid)) {
    const st = mutexState(mutex, pidAlive);
    if (!st.stale) return { acquired: false, holder: readOwner(p.owner) ?? owner };
    hooks.afterMutexAgeCheck?.();
    breakStaleMutex(mutex, st.nonce, myMutex);
    return { acquired: false, retry: true };
  }
  try {
    let tookOver = false;
    if (existsSync(p.dir)) {
      const again = readOwner(p.owner);
      const stillWhy = staleReason(p, again, { staleMinutes, nowMs: now(), pidAlive });
      if (!stillWhy || !sameOwner(again, owner)) return { acquired: false, holder: again };
      hooks.afterVerify?.();
      const trash = `${p.dir}.trash-${myMutex}`;
      let moved = false;
      try { renameSync(p.dir, trash); moved = true; } catch (e) { if (e.code !== "ENOENT") throw e; }
      if (moved) {
        if (!sameOwner(readOwner(join(trash, "owner.json")), owner)) {
          // Đã có người khác thay chủ trong khoảng hở: trả lại, không đụng tới khoá của họ.
          try { renameSync(trash, p.dir); } catch {}
          return { acquired: false, holder: readOwner(p.owner) };
        }
        rmSync(trash, { recursive: true, force: true });
        log(`Khoá "${name}" đã cũ (${stillWhy}); tiếp quản.`);
        tookOver = true;
      }
    }
    if (!createLock(p, mine)) return { acquired: false, holder: readOwner(p.owner) };
    return tookOver ? { acquired: true, nonce: mine.nonce, tookOver: true } : { acquired: true, nonce: mine.nonce };
  } finally {
    dropMutex(mutex, myMutex);
  }
}

/** Lấy khoá (tối đa 3 lượt khi vừa phá mutex cũ). Trả {acquired:true, nonce, tookOver?} hoặc {acquired:false, holder}. */
export function acquireLock(name, cfg, opts = {}) {
  for (let i = 0; i < 3; i++) {
    const r = acquireOnce(name, cfg, opts);
    if (!r.retry) return r;
  }
  const p = paths(name, cfg);
  return { acquired: false, holder: readOwner(p.owner) };
}

function needNonce(nonce) {
  if (typeof nonce !== "string" || !nonce) throw new Error("Thiếu nonce của khoá (acquire in ra; heartbeat/release phải truyền lại)");
}

/**
 * Làm mới nhịp tim: chỉ khi chủ khoá khớp pid + host + nonce. Không sửa owner.json (tránh ghi đè chủ mới trong lúc tiếp quản):
 * ghi tệp hb-<nonce> riêng trong thư mục khoá rồi đọc lại owner.json để chắc vẫn là mình.
 */
export function heartbeat(name, cfg, { pid = process.pid, nonce, now = Date.now, hooks = {} } = {}) {
  const p = paths(name, cfg);
  needNonce(nonce);
  const owner = readOwner(p.owner);
  if (!owner) return { ok: false, reason: "khong_co_khoa" };
  if (!matches(owner, pid, nonce)) return { ok: false, reason: "khong_phai_chu", holder: owner };
  hooks.afterCheck?.();
  const at = new Date(now()).toISOString();
  try { writeFileSync(join(p.dir, `hb-${nonce}`), JSON.stringify({ at })); } catch { return { ok: false, reason: "khong_phai_chu" }; }
  if (!matches(readOwner(p.owner), pid, nonce)) return { ok: false, reason: "khong_phai_chu", holder: readOwner(p.owner) };
  return { ok: true, heartbeatAt: at };
}

/** Xoá khoá, chỉ khi khớp pid + host + nonce: kiểm trước, rename sang tên rác, kiểm lại bản vừa dời, sai thì trả lại. */
export function releaseLock(name, cfg, { pid = process.pid, nonce, hooks = {} } = {}) {
  const p = paths(name, cfg);
  needNonce(nonce);
  if (!existsSync(p.dir)) return { released: false, reason: "khong_co_khoa" };
  const owner = readOwner(p.owner);
  if (!matches(owner, pid, nonce)) return { released: false, reason: "khong_phai_chu", holder: owner };
  hooks.afterCheck?.();
  const trash = `${p.dir}.release-${randomBytes(6).toString("hex")}`;
  try { renameSync(p.dir, trash); } catch (e) { if (e.code === "ENOENT") return { released: false, reason: "khong_co_khoa" }; throw e; }
  if (!matches(readOwner(join(trash, "owner.json")), pid, nonce)) {
    try { renameSync(trash, p.dir); } catch {}
    return { released: false, reason: "khong_phai_chu", holder: readOwner(p.owner) };
  }
  rmSync(trash, { recursive: true, force: true });
  return { released: true };
}

/** {held:false} hoặc {held:true, holder (heartbeatAt hiệu lực), stale}. */
export function lockStatus(name, cfg, { staleMinutes = DEFAULT_STALE_MINUTES, now = Date.now, pidAlive = defaultPidAlive } = {}) {
  const p = paths(name, cfg);
  if (!existsSync(p.dir)) return { held: false };
  const owner = readOwner(p.owner);
  const holder = owner ? { ...owner, heartbeatAt: new Date(effectiveHeartbeat(p, owner)).toISOString() } : null;
  return { held: true, holder, stale: staleReason(p, owner, { staleMinutes, nowMs: now(), pidAlive }) !== null };
}
