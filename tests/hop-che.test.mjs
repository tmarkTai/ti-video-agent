// Lỗi 7: hộp che (box [x, y, rộng, cao]) phải nằm trong khung 0..1080 × 0..1920.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { kepHop, hopTuToaDo, kiemHop, kiemFile } from "../scripts/lib/hop-che.mjs";

const CLI = join(import.meta.dirname, "..", "scripts", "hop-che.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), "hop-che-")); roots.push(d); return d; };

test("kepHop: kẹp vào 0..1080 × 0..1920 (x 1000–1120 của báo cáo Kiểm duyệt → tới mép phải 1080)", () => {
  assert.deepEqual(kepHop([1000, 1000, 120, 100]), [1000, 1000, 80, 100]);
  assert.deepEqual(kepHop([-30, -10, 100, 50]), [0, 0, 70, 40]);
  assert.deepEqual(kepHop([900, 1850, 400, 200]), [900, 1850, 180, 70]);
  assert.deepEqual(kepHop([10, 20, 30, 40]), [10, 20, 30, 40]);
  assert.equal(kepHop(null), null, "null = che cả khung, giữ nguyên");
  assert.equal(kepHop([1100, 10, 50, 50]), null, "nằm hẳn ngoài khung → không còn gì để che");
});

test("hopTuToaDo: từ x0–x1, y0–y1 (cách Kiểm duyệt ghi) ra box đã kẹp", () => {
  assert.deepEqual(hopTuToaDo({ x0: 1000, x1: 1120, y0: 1000, y1: 1100 }), [1000, 1000, 80, 100]);
});

test("kiemHop: báo lỗi khi box vượt khung hay sai dạng; đúng thì rỗng", () => {
  assert.deepEqual(kiemHop([1000, 1000, 80, 100]), []);
  assert.deepEqual(kiemHop(null), []);
  assert.match(kiemHop([1000, 1000, 120, 100]).join(), /vượt khung.*1080/);
  assert.match(kiemHop([0, 1900, 10, 40]).join(), /vượt khung.*1920/);
  assert.match(kiemHop([1, 2, 3]).join(), /\[x, y, rộng, cao\]/);
  assert.match(kiemHop([1, 2, 0, 5]).join(), /> 0/);
});

test("kiemFile + CLI: quét covers[].box (cat.json) và scenes[].risks[].box (clip.json/canh.json); --kep sửa tại chỗ", () => {
  const d = tmp();
  const cat = join(d, "cat.json");
  writeFileSync(cat, JSON.stringify({ duration: 40, covers: [{ start: 33.4, end: 34.1, box: [1000, 990, 120, 120], kind: "hinh" }, { start: 1, end: 2, box: null }] }));
  const clip = join(d, "clip.json");
  writeFileSync(clip, JSON.stringify({ scenes: [{ inbox: "a", risks: [{ flag: 4, start: 1, end: 2, box: [-20, 100, 200, 100] }] }] }));
  assert.equal(kiemFile(JSON.parse(readFileSync(cat, "utf8"))).length, 1);
  let r = spawnSync(process.execPath, [CLI, cat, clip], { encoding: "utf8" });
  assert.equal(r.status, 3, r.stdout + r.stderr);
  const out = JSON.parse(r.stdout.trim());
  assert.deepEqual(out.loi.map((x) => x.cho), ["covers[0].box", "scenes[0].risks[0].box"]);
  r = spawnSync(process.execPath, [CLI, cat, clip, "--kep"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(JSON.parse(readFileSync(cat, "utf8")).covers[0].box, [1000, 990, 80, 120]);
  assert.deepEqual(JSON.parse(readFileSync(clip, "utf8")).scenes[0].risks[0].box, [0, 100, 180, 100]);
  r = spawnSync(process.execPath, [CLI, cat, clip], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout);
});

test("lời skill: che.md liệt kê rủi ro bằng kepHop và không tạo khối che (08/12); Kiểm duyệt ghi toạ độ đã kẹp", () => {
  const che = readFileSync(join(import.meta.dirname, "..", "skills", "ti-dung", "references", "che.md"), "utf8");
  assert.match(che, /kepHop/);
  assert.match(che, /cat\.covers = \[\]/);
  const kd = readFileSync(join(import.meta.dirname, "..", "skills", "ti-kiem-duyet", "SKILL.md"), "utf8");
  assert.match(kd, /hop-che\.mjs/);
});
