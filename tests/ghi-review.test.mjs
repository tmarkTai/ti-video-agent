// Lỗi 8: checkedAt của review.json phải là giờ thật lúc ghi (không phải giờ đoán/tương lai) — sửa phía GHI, cổng giữ nguyên.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gioDiaPhuong } from "../scripts/ghi-review.mjs";

const REPO = join(import.meta.dirname, "..");
const CLI = join(REPO, "scripts", "ghi-review.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

test("gioDiaPhuong: ISO có múi giờ (+07:00), không có phần nghìn giây, đúng thời điểm", () => {
  const d = new Date();
  const s = gioDiaPhuong(d);
  assert.match(s, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  assert.ok(Math.abs(Date.parse(s) - d.getTime()) < 1000, s);
});

test("ghi-review: tự điền checkedAt và final.checkedAt = giờ hiện tại, đè giờ tương lai đoán tay; cảnh báo", () => {
  const P = mkdtempSync(join(tmpdir(), "ghi-review-")); roots.push(P);
  const nhap = join(P, "kq.json");
  const rv = { pass: true, checkedAt: "2026-12-31T23:59:00+07:00", file: "x.mp4", sha256: "a".repeat(64), flags: [], technical: { ok: true },
    final: { file: "y.mp4", sha256: "b".repeat(64), mode: "nhanh", pass: true, checkedAt: "2099-01-01T00:00:00+07:00", technical: { ok: true }, flags: [] } };
  writeFileSync(nhap, JSON.stringify(rv));
  const truoc = Date.now();
  const r = spawnSync(process.execPath, [CLI, P, "--json", `@${nhap}`], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const sau = Date.now();
  const ghi = JSON.parse(readFileSync(join(P, "review.json"), "utf8"));
  for (const t of [ghi.checkedAt, ghi.final.checkedAt]) {
    const ms = Date.parse(t);
    assert.ok(ms >= truoc - 1000 && ms <= sau + 1000, `${t} không phải giờ lúc ghi`);
  }
  assert.equal(ghi.sha256, "a".repeat(64), "giữ nguyên các trường khác");
  assert.match(r.stderr, /tương lai/);
  assert.equal(JSON.parse(r.stdout.trim()).checkedAt, ghi.checkedAt);
});

test("ghi-review: JSON hỏng → thoát 1, không ghi review.json", () => {
  const P = mkdtempSync(join(tmpdir(), "ghi-review-")); roots.push(P);
  const r = spawnSync(process.execPath, [CLI, P, "--json", "{hỏng"], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.throws(() => readFileSync(join(P, "review.json")));
});

test("lời Kiểm duyệt: ghi review.json bằng ghi-review.mjs (giờ thật), không tự gõ checkedAt; cổng vẫn chặn giờ tương lai", () => {
  const kd = readFileSync(join(REPO, "skills", "ti-kiem-duyet", "SKILL.md"), "utf8");
  assert.match(kd, /ghi-review\.mjs/);
  const gate = readFileSync(join(REPO, "scripts", "lib", "review-gate.mjs"), "utf8");
  assert.match(gate, /checkedAt > Date\.now\(\) \+ FUTURE_SLACK_MS\) return no\("review_hong"/);
});
