import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkCaptionSync, parseCaptionGroups, pickSpots, offsetFor } from "../scripts/lib/caption-sync.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "caption-sync-check.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

/** wav 48 kHz mono: tiếng sine ở các khoảng `bursts` (giây), lặng chỗ còn lại, dài `total` giây. */
function makeWav(out, bursts, total) {
  const gate = bursts.map(([a, b]) => `between(t,${a},${b})`).join("+");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=300:sample_rate=48000:duration=${total}`,
    "-af", `volume=eval=frame:volume='if(${gate},1,0)'`, "-ac", "1", out]);
}
const html = (starts) => `<div>${starts.map((s, i) => `<p class="cg" data-s="${s}" data-e="${s + 0.5}">Nhóm <b>${i}</b></p>`).join("\n")}</div>`;
function project(bursts, starts, total = 12) {
  const P = mkdtempSync(join(tmpdir(), "va-cs-"));
  roots.push(P);
  mkdirSync(join(P, "media")); mkdirSync(join(P, "compositions"));
  makeWav(join(P, "media/loi.wav"), bursts, total);
  writeFileSync(join(P, "compositions/captions.html"), html(starts));
  return P;
}
const BURSTS = [[1, 3], [4, 6], [7, 9], [10, 11.5]];

test("parseCaptionGroups: lấy data-s, bỏ thẻ HTML; pickSpots: 5 điểm đầu/25%/50%/75%/cuối, ít nhóm thì bỏ trùng", () => {
  const g = parseCaptionGroups(html([1.0, 4.0, 7.0]));
  assert.deepEqual(g.map((x) => x.s), [1, 4, 7]);
  assert.equal(g[1].text, "Nhóm 1");
  const nine = Array.from({ length: 9 }, (_, i) => i);
  assert.deepEqual(pickSpots(nine), [0, 2, 4, 6, 8]);
  assert.deepEqual(pickSpots([0, 1]), [0, 1]);
  assert.deepEqual(pickSpots([]), []);
});

test("offsetFor: trong tiếng = 0; sớm = âm; trễ sau lời = dương", () => {
  const sp = [{ start: 1, end: 3 }, { start: 4, end: 6 }];
  assert.equal(offsetFor(1.5, sp).offset, 0);
  assert.equal(offsetFor(0.95, sp).offset, 0, "dung sai 0,05 s trước tiếng");
  const early = offsetFor(3.4, sp);
  assert.ok(Math.abs(early.offset - -0.6) < 1e-9);
  const late = offsetFor(6.5, sp);
  assert.ok(Math.abs(late.offset - 0.5) < 1e-9);
  assert.equal(offsetFor(2, []).offset, null);
});

test("phụ đề đúng giờ -> ok:true, 5 điểm, độ lệch trong 0,25 s", async () => {
  const P = project(BURSTS, [1.05, 1.9, 4.1, 5.0, 7.2, 8.0, 10.1]);
  const r = await checkCaptionSync(P);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.spots.length, 5);
  assert.ok(r.spots.every((x) => Math.abs(x.offset) <= 0.25));
  assert.equal(r.maxAbsOffset <= 0.25, true);
});

test("một nhóm hiện sớm 0,6 s trong khoảng lặng trước lời -> ok:false, báo đúng độ lệch âm", async () => {
  const P = project(BURSTS, [0.4, 1.9, 3.4, 5.0, 6.4, 8.0, 10.1]);
  const r = await checkCaptionSync(P);
  assert.equal(r.ok, false);
  const bad = r.spots.filter((x) => Math.abs(x.offset) > 0.25);
  assert.ok(bad.length >= 1);
  assert.ok(bad.every((x) => x.offset < 0), "sớm = âm");
  assert.ok(bad.some((x) => Math.abs(x.offset - -0.6) < 0.1), JSON.stringify(r.spots));
});

test("CLI: đúng giờ thoát 0, lệch thoát 3, thiếu file thoát 1, JSON có ok/spots", () => {
  const good = project(BURSTS, [1.05, 4.1, 7.2, 10.1]);
  const g = spawnSync(process.execPath, [SCRIPT, good], { encoding: "utf8" });
  assert.equal(g.status, 0, g.stderr);
  assert.equal(JSON.parse(g.stdout).ok, true);
  const bad = project(BURSTS, [0.2, 3.5, 6.5, 9.4]);
  const b = spawnSync(process.execPath, [SCRIPT, bad], { encoding: "utf8" });
  assert.equal(b.status, 3);
  assert.equal(JSON.parse(b.stdout).ok, false);
  assert.equal(spawnSync(process.execPath, [SCRIPT, join(bad, "khong-co")], { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" }).status, 1);
});

test("không có nhóm phụ đề nào -> lỗi (không được coi là khớp)", async () => {
  const P = project(BURSTS, []);
  await assert.rejects(checkCaptionSync(P), /phụ đề/);
});
