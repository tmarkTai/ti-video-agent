import test from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../scripts/lib/config.mjs";

test("loadConfig áp mặc định và mở rộng ~", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, JSON.stringify({ driveMedia: "~/media", workDir: "~/work", modelPath: "~/m.bin", sheetId: "x" }));
  const c = loadConfig(p);
  assert.equal(c.driveMedia, join(homedir(), "media"));
  assert.equal(c.workDir, join(homedir(), "work"));
  assert.equal(c.postTime, "19:30");
  assert.deepEqual(c.postDays, [1, 2, 3, 4, 5]);
  assert.equal(c.fbDelayDays, 1);
  assert.equal(c.maxUploadsPerRun, 3);
  assert.deepEqual(c.bannedTerms, []);
  assert.deepEqual(c.holidays, []);
  assert.equal(c.phase, "an_danh");
});

test("loadConfig ghi đè mặc định bằng giá trị trong file", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  const p = join(dir, "config.json");
  writeFileSync(p, JSON.stringify({ phase: "lo_dien", postTime: "20:00" }));
  const c = loadConfig(p);
  assert.equal(c.phase, "lo_dien");
  assert.equal(c.postTime, "20:00");
});

test("loadConfig báo lỗi tiếng Việt khi thiếu file", () => {
  assert.throws(() => loadConfig("/khong/ton/tai/config.json"), /Không tìm thấy file cấu hình/);
});
