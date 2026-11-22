import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
const home = () => { const d = mkdtempSync(join(tmpdir(), "va-inst-")); roots.push(d); return d; };
const install = (HOME) => spawnSync("bash", [join(REPO, "install.sh")], { encoding: "utf8", env: { ...process.env, HOME } });

test("install.sh: config mới có repoPath tuyệt đối của gói đang chạy; đường dẫn mặc định thật", () => {
  const HOME = home();
  install(HOME);
  const c = JSON.parse(readFileSync(join(HOME, "VideoAgent", "config.json"), "utf8"));
  assert.equal(c.repoPath, REPO);
  assert.equal(c.workDir, "~/VideoAgent/work");
  assert.match(c.driveMedia, /PLACEHOLDER/);
});

test("install.sh: config có sẵn không bị sửa; thiếu repoPath thì báo đúng dòng cần thêm và tính là việc còn lại", () => {
  const HOME = home();
  mkdirSync(join(HOME, "VideoAgent"), { recursive: true });
  const cfg = join(HOME, "VideoAgent", "config.json");
  const text = '{"driveMedia": "~/x", "workDir": "~/VideoAgent/work"}\n';
  writeFileSync(cfg, text);
  const r = install(HOME);
  assert.equal(readFileSync(cfg, "utf8"), text, "không sửa config có sẵn");
  const out = r.stdout + r.stderr;
  assert.ok(out.includes(`"repoPath": "${REPO}"`), "in đúng dòng cần thêm");
  assert.notEqual(r.status, 0);
  writeFileSync(cfg, JSON.stringify({ repoPath: REPO }));
  const again = install(HOME);
  assert.doesNotMatch(again.stdout + again.stderr, /thiếu repoPath/i, "đủ repoPath thì không báo");
});

test("install.sh: kiểm cả skill hyperframes-creative", () => {
  const HOME = home();
  const r = install(HOME);
  assert.match(r.stdout + r.stderr, /hyperframes-creative/);
});
