import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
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

/** Lý do khoá cũ, hoặc null nếu còn hiệu lực. */
function staleReason(p, owner, { staleMinutes, nowMs, pidAlive }) {
  if (!owner) {
    let mtime = 0;
    try { mtime = statSync(p.dir).mtimeMs; } catch { return "thư mục khoá biến mất"; }
    return nowMs - mtime > ORPHAN_GRACE_MS ? "thư mục khoá không có owner.json hợp lệ" : null;
  }
  if (owner.host === hostname() && !pidAlive(owner.pid)) return `tiến trình ${owner.pid} không còn chạy`;
  const age = nowMs - Date.parse(owner.heartbeatAt);
  if (age > staleMinutes * 60000) return `heartbeat cũ ${Math.round(age / 60000)} phút (quá ${staleMinutes})`;
  return null;
}

/** Tạo khoá bằng mkdir nguyên tử. Trả {acquired:true, tookOver?} hoặc {acquired:false, holder}. */
export function acquireLock(name, cfg, { staleMinutes = DEFAULT_STALE_MINUTES, now = Date.now, pidAlive = defaultPidAlive, pid = process.pid, log = (m) => console.error(m) } = {}) {
  const p = paths(name, cfg);
  ensureBase(p.base);
  let tookOver = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      mkdirSync(p.dir);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      const owner = readOwner(p.owner);
      const why = staleReason(p, owner, { staleMinutes, nowMs: now(), pidAlive });
      if (!why) return { acquired: false, holder: owner };
      // Dời đi bằng rename (nguyên tử) trước khi xoá, để hai bên cùng tiếp quản không giẫm nhau.
      const trash = `${p.dir}.stale-${process.pid}-${Date.now()}`;
      try { renameSync(p.dir, trash); } catch { continue; }
      rmSync(trash, { recursive: true, force: true });
      log(`Khoá "${name}" đã cũ (${why}); tiếp quản.`);
      tookOver = true;
      continue;
    }
    const t = new Date(now()).toISOString();
    try {
      writeOwner(p.owner, { pid, startedAt: t, heartbeatAt: t, host: hostname() });
    } catch (e) {
      rmSync(p.dir, { recursive: true, force: true });
      throw e;
    }
    return tookOver ? { acquired: true, tookOver: true } : { acquired: true };
  }
  return { acquired: false, holder: readOwner(p.owner) };
}

/** Làm mới heartbeatAt, chỉ khi khoá do `pid` này giữ. */
export function heartbeat(name, cfg, { pid = process.pid, now = Date.now } = {}) {
  const p = paths(name, cfg);
  const owner = readOwner(p.owner);
  if (!owner) return { ok: false, reason: "khong_co_khoa" };
  if (owner.pid !== pid || owner.host !== hostname()) return { ok: false, reason: "khong_phai_chu", holder: owner };
  const next = { ...owner, heartbeatAt: new Date(now()).toISOString() };
  writeOwner(p.owner, next);
  return { ok: true, heartbeatAt: next.heartbeatAt };
}

/** Xoá khoá, chỉ khi do `pid` này giữ. */
export function releaseLock(name, cfg, { pid = process.pid } = {}) {
  const p = paths(name, cfg);
  if (!existsSync(p.dir)) return { released: false, reason: "khong_co_khoa" };
  const owner = readOwner(p.owner);
  if (!owner || owner.pid !== pid || owner.host !== hostname()) return { released: false, reason: "khong_phai_chu", holder: owner };
  rmSync(p.dir, { recursive: true, force: true });
  return { released: true };
}

/** {held:false} hoặc {held:true, holder, stale}. */
export function lockStatus(name, cfg, { staleMinutes = DEFAULT_STALE_MINUTES, now = Date.now, pidAlive = defaultPidAlive } = {}) {
  const p = paths(name, cfg);
  if (!existsSync(p.dir)) return { held: false };
  const owner = readOwner(p.owner);
  return { held: true, holder: owner, stale: staleReason(p, owner, { staleMinutes, nowMs: now(), pidAlive }) !== null };
}
