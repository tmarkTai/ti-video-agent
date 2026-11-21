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
  assert.deepEqual(Object.keys(owner).sort(), ["heartbeatAt", "host", "pid", "startedAt"]);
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
