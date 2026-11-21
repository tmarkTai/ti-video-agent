import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir, hostname } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { acquireLock, releaseLock, heartbeat, lockStatus, validLockName, defaultPidAlive } from "../scripts/lib/lock.mjs";
import { cleanup } from "../scripts/cleanup.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, "..", "scripts", "lock.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
function setup() {
  const root = mkdtempSync(join(tmpdir(), "va-lock-"));
  roots.push(root);
  const workDir = join(root, "work");
  mkdirSync(workDir);
  const configPath = join(root, "config.json");
  writeFileSync(configPath, JSON.stringify({ workDir }));
  return { root, workDir, configPath, cfg: { workDir } };
}
const lockDir = (workDir, name) => join(workDir, "_locks", `${name}.lock`);
const T0 = Date.parse("2026-11-25T10:00:00Z");
const alive = () => true;
const dead = () => false;

test("acquire rồi acquire lần hai -> lần hai bị từ chối, trả holder", () => {
  const { cfg, workDir } = setup();
  const a = acquireLock("dieu-phoi", cfg, { pid: 100, now: () => T0, pidAlive: alive });
  assert.equal(a.acquired, true);
  const owner = JSON.parse(readFileSync(join(lockDir(workDir, "dieu-phoi"), "owner.json"), "utf8"));
  assert.deepEqual(Object.keys(owner).sort(), ["heartbeatAt", "host", "nonce", "pid", "startedAt"]);
  assert.equal(owner.pid, 100);
  assert.equal(owner.host, hostname());
  const b = acquireLock("dieu-phoi", cfg, { pid: 200, now: () => T0 + 1000, pidAlive: alive });
  assert.equal(b.acquired, false);
  assert.equal(b.holder.pid, 100);
});

test("pid chủ khoá đã chết -> tiếp quản và ghi log", () => {
  const { cfg } = setup();
  acquireLock("dieu-phoi", cfg, { pid: 100, now: () => T0, pidAlive: alive });
  const logs = [];
  const b = acquireLock("dieu-phoi", cfg, { pid: 200, now: () => T0 + 1000, pidAlive: dead, log: (m) => logs.push(m) });
  assert.equal(b.acquired, true);
  assert.equal(b.tookOver, true);
  assert.equal(lockStatus("dieu-phoi", cfg).holder.pid, 200);
  assert.ok(logs.some((m) => /tiếp quản/i.test(m)));
});

test("pid còn sống và heartbeat còn mới -> từ chối", () => {
  const { cfg } = setup();
  acquireLock("dieu-phoi", cfg, { pid: 100, now: () => T0, pidAlive: alive });
  const b = acquireLock("dieu-phoi", cfg, { pid: 200, now: () => T0 + 179 * 60000, pidAlive: alive });
  assert.equal(b.acquired, false);
});

test("heartbeat cũ hơn staleMinutes (pid còn sống) -> tiếp quản; heartbeat làm mới thì không", () => {
  const { cfg } = setup();
  acquireLock("dieu-phoi", cfg, { pid: 100, now: () => T0, pidAlive: alive });
  const b = acquireLock("dieu-phoi", cfg, { pid: 200, now: () => T0 + 181 * 60000, pidAlive: alive });
  assert.equal(b.acquired, true);
  const c = acquireLock("khac", cfg, { pid: 100, now: () => T0, pidAlive: alive });
  assert.equal(c.acquired, true);
  assert.equal(heartbeat("khac", cfg, { pid: 100, now: () => T0 + 170 * 60000 }).ok, true);
  const d = acquireLock("khac", cfg, { pid: 300, now: () => T0 + 181 * 60000, pidAlive: alive });
  assert.equal(d.acquired, false, "heartbeat lúc +170 phút nên chưa cũ");
  const e = acquireLock("khac", cfg, { pid: 300, now: () => T0 + 400 * 60000, pidAlive: alive, staleMinutes: 60 });
  assert.equal(e.acquired, true);
});

test("heartbeat chỉ khi là chủ; release chỉ khi là chủ", () => {
  const { cfg, workDir } = setup();
  acquireLock("dieu-phoi", cfg, { pid: 100, now: () => T0, pidAlive: alive });
  assert.equal(heartbeat("dieu-phoi", cfg, { pid: 999 }).ok, false);
  assert.equal(heartbeat("khong-co", cfg, { pid: 100 }).ok, false);
  const r1 = releaseLock("dieu-phoi", cfg, { pid: 999 });
  assert.equal(r1.released, false);
  assert.ok(existsSync(lockDir(workDir, "dieu-phoi")));
  const r2 = releaseLock("dieu-phoi", cfg, { pid: 100 });
  assert.equal(r2.released, true);
  assert.ok(!existsSync(lockDir(workDir, "dieu-phoi")));
  assert.equal(releaseLock("dieu-phoi", cfg, { pid: 100 }).released, false);
});

test("tên khoá không hợp lệ (đường dẫn, hoa, rỗng, quá dài) bị từ chối, không đụng gì ngoài _locks", () => {
  const { cfg, root, workDir } = setup();
  for (const bad of ["../x", "a/b", "..", ".", "", "A", "a b", "a.b", "x".repeat(41), "a\0b", "../../etc"]) {
    assert.equal(validLockName(bad), false, JSON.stringify(bad));
    assert.throws(() => acquireLock(bad, cfg), /tên khoá/i);
    assert.throws(() => releaseLock(bad, cfg), /tên khoá/i);
    assert.throws(() => heartbeat(bad, cfg), /tên khoá/i);
  }
  assert.equal(validLockName("dieu-phoi-2"), true);
  assert.equal(validLockName("x".repeat(40)), true);
  assert.ok(!existsSync(join(root, "x")));
  assert.ok(!existsSync(join(workDir, "_locks")));
});

test("từ chối khi _locks là symlink ra ngoài workDir", () => {
  const { cfg, root, workDir } = setup();
  const outside = join(root, "ngoai");
  mkdirSync(outside);
  symlinkSync(outside, join(workDir, "_locks"));
  assert.throws(() => acquireLock("dieu-phoi", cfg), /symlink/);
  assert.ok(!existsSync(join(outside, "dieu-phoi.lock")));
});

test("defaultPidAlive: tiến trình hiện tại còn sống, pid rác thì không", () => {
  assert.equal(defaultPidAlive(process.pid), true);
  assert.equal(defaultPidAlive(2 ** 31 - 2), false);
});

test("owner.json hỏng và thư mục khoá cũ -> tiếp quản; mới tạo -> coi là đang giữ", () => {
  const { cfg, workDir } = setup();
  mkdirSync(lockDir(workDir, "dieu-phoi"), { recursive: true });
  const fresh = acquireLock("dieu-phoi", cfg, { pid: 5, now: () => Date.now(), pidAlive: alive });
  assert.equal(fresh.acquired, false);
  const old = acquireLock("dieu-phoi", cfg, { pid: 5, now: () => Date.now() + 10 * 60000, pidAlive: alive });
  assert.equal(old.acquired, true);
});

test("cleanup từ chối mã _locks", async () => {
  const { cfg, workDir } = setup();
  mkdirSync(join(workDir, "_locks"));
  await assert.rejects(cleanup({ config: cfg, code: "_locks" }), /Từ chối xoá/);
  assert.ok(existsSync(join(workDir, "_locks")));
});

function cli(args, configPath) {
  return spawnSync(process.execPath, [SCRIPT, ...args, "--config", configPath], { encoding: "utf8" });
}

test("CLI: acquire 0, acquire lần hai 3, status, heartbeat, release (không phải chủ 3, chủ 0), sai cách dùng 1", () => {
  const { configPath } = setup();
  const live = String(process.pid);
  const a = cli(["acquire", "dieu-phoi", "--pid", live], configPath);
  assert.equal(a.status, 0, a.stderr);
  assert.equal(JSON.parse(a.stdout).acquired, true);
  const b = cli(["acquire", "dieu-phoi", "--pid", "1"], configPath);
  assert.equal(b.status, 3);
  const bj = JSON.parse(b.stdout);
  assert.equal(bj.acquired, false);
  assert.equal(bj.holder.pid, process.pid);
  const s = cli(["status", "dieu-phoi"], configPath);
  assert.equal(s.status, 0);
  assert.equal(JSON.parse(s.stdout).held, true);
  assert.equal(cli(["heartbeat", "dieu-phoi", "--pid", live], configPath).status, 0);
  assert.equal(cli(["heartbeat", "dieu-phoi", "--pid", "1"], configPath).status, 3);
  assert.equal(cli(["release", "dieu-phoi", "--pid", "1"], configPath).status, 3);
  const r = cli(["release", "dieu-phoi", "--pid", live], configPath);
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).released, true);
  assert.equal(JSON.parse(cli(["status", "dieu-phoi"], configPath).stdout).held, false);
  assert.equal(cli(["acquire", "../x"], configPath).status, 1);
  assert.equal(cli(["bay", "dieu-phoi"], configPath).status, 1);
  assert.equal(cli(["acquire"], configPath).status, 1);
});

// ---------- vòng sửa 1 ----------
import { spawn } from "node:child_process";
import { utimesSync } from "node:fs";

function writeOwner(workDir, name, owner) {
  const d = lockDir(workDir, name);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "owner.json"), JSON.stringify(owner));
}
const DEAD_PID = 2 ** 31 - 2;
const ownerOf = (o = {}) => ({ pid: DEAD_PID, startedAt: new Date(T0).toISOString(), heartbeatAt: new Date(T0).toISOString(), host: hostname(), nonce: "cu", ...o });

test("tiếp quản an toàn: B kiểm cũ, A kịp tiếp quản trong khoảng hở -> B KHÔNG được khoá (đúng một người giữ)", () => {
  const { cfg, workDir } = setup();
  writeOwner(workDir, "dieu-phoi", ownerOf());
  const res = {};
  res.B = acquireLock("dieu-phoi", cfg, {
    pid: 222, now: () => T0 + 1000, pidAlive: (p) => p !== DEAD_PID, log: () => {},
    hooks: { afterStaleCheck: () => { res.A = acquireLock("dieu-phoi", cfg, { pid: 111, now: () => T0 + 1000, pidAlive: (p) => p !== DEAD_PID, log: () => {} }); } },
  });
  assert.equal(res.A.acquired, true);
  assert.equal(res.B.acquired, false);
  assert.equal(lockStatus("dieu-phoi", cfg, { pidAlive: (p) => p !== DEAD_PID, now: () => T0 + 2000 }).holder.pid, 111);
  assert.ok(!existsSync(`${lockDir(workDir, "dieu-phoi")}.takeover`), "mutex đã dọn");
});

test("tiếp quản: mutex .takeover còn mới (<30 s) -> coi là đang giữ; quá 30 s -> dọn và tiếp quản", () => {
  const { cfg, workDir } = setup();
  writeOwner(workDir, "dieu-phoi", ownerOf());
  const mutex = `${lockDir(workDir, "dieu-phoi")}.takeover`;
  mkdirSync(mutex);
  const alive = (p) => p !== DEAD_PID;
  const young = acquireLock("dieu-phoi", cfg, { pid: 5, now: () => Date.now(), pidAlive: alive, log: () => {} });
  assert.equal(young.acquired, false);
  const old = new Date(Date.now() - 60000);
  utimesSync(mutex, old, old);
  const r = acquireLock("dieu-phoi", cfg, { pid: 5, now: () => Date.now(), pidAlive: alive, log: () => {} });
  assert.equal(r.acquired, true);
  assert.ok(!existsSync(mutex));
});

test("20 tiến trình cùng tiếp quản một khoá cũ -> đúng một acquired:true", async () => {
  const { configPath, workDir } = setup();
  writeOwner(workDir, "dieu-phoi", ownerOf());
  const run = (i) => new Promise((resolve) => {
    const c = spawn(process.execPath, [SCRIPT, "acquire", "dieu-phoi", "--pid", String(process.pid), "--config", configPath]);
    let out = "";
    c.stdout.on("data", (d) => { out += d; });
    c.on("close", (code) => resolve({ code, out }));
  });
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => run(i)));
  const winners = results.filter((r) => { try { return JSON.parse(r.out).acquired === true; } catch { return false; } });
  assert.equal(winners.length, 1, JSON.stringify(results.map((r) => r.code)));
  assert.equal(results.filter((r) => r.code === 0).length, 1);
  assert.equal(results.filter((r) => r.code === 3).length, 19);
  assert.ok(!existsSync(`${lockDir(workDir, "dieu-phoi")}.takeover`));
});

test("CLI: acquire/heartbeat/release thiếu --pid -> thoát 1 kèm hướng dẫn tiếng Việt", () => {
  const { configPath } = setup();
  for (const a of ["acquire", "heartbeat", "release"]) {
    const r = cli([a, "dieu-phoi"], configPath);
    assert.equal(r.status, 1, a);
    assert.match(r.stderr, /--pid/);
  }
  assert.equal(cli(["status", "dieu-phoi"], configPath).status, 0, "status không cần --pid");
});

test("CLI: khoá của pid đã chết (cùng máy) bị tiếp quản qua CLI", () => {
  const { configPath, workDir } = setup();
  writeOwner(workDir, "dieu-phoi", ownerOf({ heartbeatAt: new Date().toISOString() }));
  const r = cli(["acquire", "dieu-phoi", "--pid", String(process.pid)], configPath);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.acquired, true);
  assert.equal(j.tookOver, true);
});

test("khác máy (host khác): bỏ qua kiểm pid chết, chỉ xét heartbeat", () => {
  const { cfg, workDir } = setup();
  writeOwner(workDir, "dieu-phoi", ownerOf({ host: "may-khac.local", heartbeatAt: new Date(T0).toISOString() }));
  const fresh = acquireLock("dieu-phoi", cfg, { pid: 7, now: () => T0 + 60 * 60000, pidAlive: dead, log: () => {} });
  assert.equal(fresh.acquired, false, "pid 'chết' nhưng khác máy, heartbeat còn mới");
  const stale = acquireLock("dieu-phoi", cfg, { pid: 7, now: () => T0 + 200 * 60000, pidAlive: dead, log: () => {} });
  assert.equal(stale.acquired, true);
});

test("thư mục khoá không có owner.json: dưới 60 s coi là đang giữ, trên 60 s tiếp quản", () => {
  const { cfg, workDir } = setup();
  const d = lockDir(workDir, "dieu-phoi");
  mkdirSync(d, { recursive: true });
  const base = Date.now();
  utimesSync(d, new Date(base - 30000), new Date(base - 30000));
  assert.equal(acquireLock("dieu-phoi", cfg, { pid: 7, now: () => base, pidAlive: alive, log: () => {} }).acquired, false);
  utimesSync(d, new Date(base - 90000), new Date(base - 90000));
  assert.equal(acquireLock("dieu-phoi", cfg, { pid: 7, now: () => base, pidAlive: alive, log: () => {} }).acquired, true);
});
