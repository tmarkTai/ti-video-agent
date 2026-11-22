// I-6: số Clip của một mã đóng băng lúc thư mục gói được tạo lần đầu; lần sau không đánh lại; số đã bị mã khác giữ → không tạo.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { resolvePackageDir } from "../scripts/lib/thu-muc-goi.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "thu-muc-goi.mjs");
function world(folders = [], clip = { code: "9912-08" }) {
  const root = mkdtempSync(join(tmpdir(), "va-i6-"));
  const xr = join(root, "Xuất ra"); mkdirSync(xr);
  for (const f of folders) mkdirSync(join(xr, f));
  const P = join(root, "P"); mkdirSync(P);
  writeFileSync(join(P, "clip.json"), JSON.stringify(clip));
  return { xr, P, clipFile: join(P, "clip.json") };
}

test("I-6 mã chưa có thư mục, số chưa ai giữ → tạo 'Clip NN - <mã>_<tên>' và ghi so_clip", () => {
  const { xr } = world(["Clip 07 - 9912-07_cu"]);
  const r = resolvePackageDir({ xuatRa: xr, code: "9912-08", nn: "08", slug: "ten-moi", clip: { code: "9912-08" } });
  assert.equal(r.ok, true);
  assert.equal(basename(r.out), "Clip 08 - 9912-08_ten-moi");
  assert.equal(r.so_clip, 8); assert.equal(r.moi, true);
});

test("I-6 mã đã có thư mục gói → dùng đúng thư mục và số của nó, dù số tính lại đã khác (một dòng Bỏ)", () => {
  const { xr } = world(["Clip 09 - 9912-07_ten"]);
  const r = resolvePackageDir({ xuatRa: xr, code: "9912-07", nn: "08", slug: "khac", clip: { code: "9912-07" } });
  assert.equal(r.ok, true);
  assert.equal(basename(r.out), "Clip 09 - 9912-07_ten");
  assert.equal(r.so_clip, 9); assert.equal(r.moi, false);
});

test("I-6 mã mới mà số tính ra đã thuộc thư mục của mã khác → không tạo, needs_owner nêu cả hai clip", () => {
  const { xr } = world(["Clip 09 - 9912-07_ten"]);
  const r = resolvePackageDir({ xuatRa: xr, code: "9912-08", nn: "09", slug: "moi", clip: { code: "9912-08" } });
  assert.equal(r.ok, false); assert.equal(r.ly_do, "so_clip_da_dung");
  assert.match(r.needs_owner, /9912-07/); assert.match(r.needs_owner, /9912-08/); assert.match(r.needs_owner, /Clip 09/);
  assert.deepEqual(readdirSync(xr), ["Clip 09 - 9912-07_ten"]);
});

test("I-6 clip.json.so_clip đã đóng băng (thư mục bị xoá tay) thắng số tính lại; thư mục dạng cũ dùng lại, không cần số", () => {
  const { xr } = world([]);
  const r = resolvePackageDir({ xuatRa: xr, code: "9912-08", nn: "07", slug: "moi", clip: { code: "9912-08", so_clip: 9 } });
  assert.equal(basename(r.out), "Clip 09 - 9912-08_moi");
  const w = world(["2099-12-03_9912-03_ten-cu"]);
  const o = resolvePackageDir({ xuatRa: w.xr, code: "9912-03", slug: "x", clip: { code: "9912-03" } });
  assert.equal(o.ok, true); assert.equal(basename(o.out), "2099-12-03_9912-03_ten-cu"); assert.equal(o.so_clip, null);
});

test("I-6 một mã có hai thư mục, hay thư mục mang số khác clip.json.so_clip → thư mục thắng; hai thư mục → dừng", () => {
  const { xr } = world(["Clip 05 - 9912-03_a", "2099-12-03_9912-03_b"]);
  const r = resolvePackageDir({ xuatRa: xr, code: "9912-03", nn: "05", slug: "a", clip: { code: "9912-03" } });
  assert.equal(r.ok, false); assert.equal(r.ly_do, "hai_thu_muc");
  const w = world(["Clip 05 - 9912-03_a"]);
  const s = resolvePackageDir({ xuatRa: w.xr, code: "9912-03", nn: "06", slug: "a", clip: { code: "9912-03", so_clip: 6 } });
  assert.equal(s.ok, true); assert.equal(s.so_clip, 5);
  assert.equal(resolvePackageDir({ xuatRa: w.xr, code: "9912-3", nn: "05", slug: "a", clip: {} }).ly_do, "so_clip_da_dung", "mã gần giống không phải cùng mã");
  assert.equal(resolvePackageDir({ xuatRa: w.xr, code: "9912-09", slug: "a", clip: {} }).ly_do, "thieu_so_clip");
});

test("I-6 CLI: tạo thư mục và ghi clip.json.so_clip; chạy lại với số tính khác vẫn ra đúng thư mục; trùng số → mã 3", () => {
  const { xr, clipFile } = world(["Clip 09 - 9912-07_ten"]);
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: "utf8" });
  const a = run("--xuat-ra", xr, "--code", "9912-08", "--nn", "10", "--slug", "moi", "--clip", clipFile);
  assert.equal(a.status, 0, a.stderr);
  assert.ok(existsSync(join(xr, "Clip 10 - 9912-08_moi")));
  assert.equal(JSON.parse(readFileSync(clipFile, "utf8")).so_clip, 10);
  const b = run("--xuat-ra", xr, "--code", "9912-08", "--nn", "09", "--slug", "moi", "--clip", clipFile);
  assert.equal(b.status, 0); assert.equal(JSON.parse(b.stdout).out, join(xr, "Clip 10 - 9912-08_moi"));
  const w = world(["Clip 09 - 9912-07_ten"]);
  const c = run("--xuat-ra", w.xr, "--code", "9912-08", "--nn", "09", "--slug", "moi", "--clip", w.clipFile);
  assert.equal(c.status, 3); assert.match(JSON.parse(c.stdout).needs_owner, /9912-07/);
  assert.equal(JSON.parse(readFileSync(w.clipFile, "utf8")).so_clip, undefined);
});

test("Re-review n-4: câu hỏi trùng số chỉ cách trả lời bằng Ghi chú; chạy lại với số chủ kênh chọn (--nn) thì không dừng nữa", () => {
  const { xr } = world(["Clip 09 - 9912-07_ten"]);
  const r = resolvePackageDir({ xuatRa: xr, code: "9912-08", nn: "09", slug: "moi", clip: { code: "9912-08" } });
  assert.match(r.needs_owner, /Ghi chú/); assert.match(r.needs_owner, /Clip <số>/);
  const s = resolvePackageDir({ xuatRa: xr, code: "9912-08", nn: "10", slug: "moi", clip: { code: "9912-08" } });
  assert.equal(s.ok, true); assert.equal(s.NN, "10");
});
