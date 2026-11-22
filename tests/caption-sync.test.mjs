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

test("offsetFor: đo theo ĐIỂM BẮT ĐẦU tiếng (onset): đúng lúc = khớp; sớm = âm; trễ sau onset = dương; giữa tiếng liền = không đo được", () => {
  const sp = [{ start: 1, end: 3 }, { start: 4, end: 6 }, { start: 7, end: 20 }];
  const f = (t) => offsetFor(t, sp);
  assert.deepEqual([f(1.1).state, Math.round(f(1.1).offset * 100) / 100], ["khop", 0.1]);
  assert.equal(f(0.96).state, "khop");
  assert.equal(f(0.96).offset < 0, true);
  assert.deepEqual([f(1.5).state, f(1.5).offset], ["tre", 0.5], "trễ 0,5 s sau onset, dù vẫn trong tiếng");
  assert.equal(f(2.3).state, "khong_do_duoc", "giữa tiếng, xa onset: không có mốc để đo");
  assert.equal(f(2.3).offset, null);
  assert.equal(f(3.4).state, "som");
  assert.ok(Math.abs(f(3.4).offset - -0.6) < 1e-9);
  assert.ok(Math.abs(f(6.5).offset - -0.5) < 1e-9);
  assert.equal(f(21).state, "tre", "sau lời cuối");
  assert.equal(f(15).state, "khong_do_duoc");
  assert.deepEqual(offsetFor(2, []), { offset: null, state: "khong_co_tieng" });
});

test("phụ đề đúng giờ (mỗi nhóm bắt đầu ngay onset) -> ok:true, coverage 1", async () => {
  const P = project(BURSTS, [1.05, 4.05, 4.2, 7.1, 10.1]);
  const r = await checkCaptionSync(P);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.spots.length, 5);
  assert.equal(r.coverage, 1);
  assert.ok(r.spots.every((x) => x.state === "khop" && Math.abs(x.offset) <= 0.25));
  assert.equal(r.maxAbsOffset <= 0.25, true);
});

test("một nhóm hiện sớm 0,6 s trong khoảng lặng trước lời -> ok:false, báo đúng độ lệch âm", async () => {
  const P = project(BURSTS, [0.4, 3.4, 6.4, 9.4]);
  const r = await checkCaptionSync(P);
  assert.equal(r.ok, false);
  const bad = r.spots.filter((x) => x.state === "som");
  assert.ok(bad.length >= 1);
  assert.ok(bad.every((x) => x.offset < -0.25));
  assert.ok(bad.some((x) => Math.abs(x.offset - -0.6) < 0.1), JSON.stringify(r.spots));
});

test("ca của reviewer: tiếng liền một mạch, mọi phụ đề trễ 0,85 s -> KHÔNG được ok", async () => {
  const P = project([[0.5, 11.5]], [1.35, 3.85, 5.85, 7.85, 9.85]); // phụ đề thật ra phải ở 0,5 / 3,0 / 5,0 / 7,0 / 9,0
  const r = await checkCaptionSync(P);
  assert.equal(r.ok, false, JSON.stringify(r.spots));
  assert.equal(r.spots[0].state, "tre", "nhóm đầu trễ 0,85 s sau onset");
  assert.ok(Math.abs(r.spots[0].offset - 0.85) < 0.08);
  assert.ok(r.coverage < 0.5);
  assert.ok(!r.spots.some((x) => x.state === "khop"));
});

test("ít nhất 50% điểm đo được thì mới có thể ok: 1/5 đo được và đúng -> ok:false; 3/5 đo được và đúng -> ok:true", async () => {
  const a = await checkCaptionSync(project([[0.5, 11.5]], [0.55, 4, 6, 8, 10]));
  assert.equal(a.coverage, 0.2);
  assert.equal(a.ok, false);
  assert.equal(a.spots.filter((x) => x.state === "khong_do_duoc").length, 4);
  const b = await checkCaptionSync(project([[0.5, 2], [3, 4.5], [6, 11.5]], [0.55, 3.05, 6.05, 8.5, 10]));
  assert.equal(b.coverage, 0.6);
  assert.equal(b.ok, true, JSON.stringify(b.spots));
  assert.equal(b.maxAbsOffset <= 0.25, true);
});

test("CLI: đúng giờ thoát 0, lệch thoát 3, thiếu file thoát 1, JSON có ok/coverage/spots", () => {
  const good = project(BURSTS, [1.05, 4.1, 7.2, 10.1]);
  const g = spawnSync(process.execPath, [SCRIPT, good], { encoding: "utf8" });
  assert.equal(g.status, 0, g.stderr);
  assert.equal(JSON.parse(g.stdout).ok, true);
  assert.equal(JSON.parse(g.stdout).coverage, 1);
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
