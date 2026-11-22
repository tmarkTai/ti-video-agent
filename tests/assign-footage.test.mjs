import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { assignFootage, footageStatus, listInbox, assignedCodes } from "../scripts/lib/assign-footage.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "assign-footage.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
const NOW = () => Date.parse("2026-11-25T10:00:00Z");
function inbox(name = "01_IMG_0001", { canh = { summary: "s", usable: [] }, meta = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), "va-as-"));
  roots.push(root);
  const d = join(root, name);
  mkdirSync(d);
  if (meta) writeFileSync(join(d, "meta.json"), "{}");
  if (canh) writeFileSync(join(d, "canh.json"), JSON.stringify(canh));
  return { root, d };
}
const canh = (d) => JSON.parse(readFileSync(join(d, "canh.json"), "utf8"));

test("A1 gán lần đầu: ghi assigned = [{code, at}] (mảng), giữ nguyên các trường khác, không để lại .part", () => {
  const { d } = inbox();
  const r = assignFootage(d, { code: "0912-01", now: NOW });
  assert.equal(r.changed, true);
  assert.deepEqual(canh(d).assigned, [{ code: "0912-01", at: "2026-11-25T10:00:00.000Z" }]);
  assert.equal(canh(d).summary, "s");
  assert.ok(!existsSync(join(d, "canh.json.part")));
});

test("gán lại cùng mã: không đổi gì (giữ `at` cũ)", () => {
  const { d } = inbox();
  assignFootage(d, { code: "0912-01", now: NOW });
  const r = assignFootage(d, { code: "0912-01", now: () => NOW() + 99999 });
  assert.equal(r.changed, false);
  assert.equal(canh(d).assigned[0].at, "2026-11-25T10:00:00.000Z");
});

test("A1/B9 mã thứ hai: thêm vào mảng, không từ chối (một file dài nuôi nhiều clip); --reassign đúng mã cũ thì thay mã đó; sai mã cũ thì từ chối", () => {
  const { d } = inbox();
  assignFootage(d, { code: "0912-01", now: NOW });
  const r2 = assignFootage(d, { code: "0912-03", now: () => NOW() + 1000 });
  assert.equal(r2.changed, true);
  assert.deepEqual(canh(d).assigned.map((x) => x.code), ["0912-01", "0912-03"]);
  assert.equal(canh(d).assigned[0].at, "2026-11-25T10:00:00.000Z", "mã cũ giữ nguyên `at`");
  assert.equal(assignFootage(d, { code: "0912-03" }).changed, false, "mã đã có: không thêm lần hai");
  assert.throws(() => assignFootage(d, { code: "0912-02", reassign: "9999-99" }), (e) => e.exitCode === 3);
  const r = assignFootage(d, { code: "0912-02", reassign: "0912-01", now: NOW });
  assert.equal(r.changed, true);
  assert.deepEqual(r.previous.map((x) => x.code), ["0912-01", "0912-03"]);
  assert.deepEqual(canh(d).assigned.map((x) => x.code), ["0912-02", "0912-03"]);
});

test("A1 dạng cũ vẫn đọc được: {code, at} và chuỗi mã; ghi thêm thì đổi sang mảng, giữ mã cũ và `at` cũ", () => {
  const a = inbox("01_a", { canh: { summary: "s", assigned: { code: "0912-01", at: "2026-11-22T10:10:37.072Z" } } });
  assert.deepEqual(assignedCodes(canh(a.d).assigned), ["0912-01"]);
  assert.equal(footageStatus(a.d).isNew, false);
  assert.deepEqual(footageStatus(a.d).codes, ["0912-01"]);
  assert.equal(assignFootage(a.d, { code: "0912-01" }).changed, false, "cùng mã: không ghi lại, giữ nguyên dạng cũ");
  assert.deepEqual(canh(a.d).assigned, { code: "0912-01", at: "2026-11-22T10:10:37.072Z" });
  assignFootage(a.d, { code: "0912-04", now: NOW });
  assert.deepEqual(canh(a.d).assigned, [{ code: "0912-01", at: "2026-11-22T10:10:37.072Z" }, { code: "0912-04", at: "2026-11-25T10:00:00.000Z" }]);
  const b = inbox("01_b", { canh: { summary: "s", assigned: "0912-01" } });
  assert.deepEqual(assignedCodes(canh(b.d).assigned), ["0912-01"]);
  assert.equal(footageStatus(b.d).isNew, false);
  assignFootage(b.d, { code: "0912-05", now: NOW });
  assert.deepEqual(canh(b.d).assigned, [{ code: "0912-01", at: null }, { code: "0912-05", at: "2026-11-25T10:00:00.000Z" }]);
  assert.deepEqual(assignedCodes(["0912-01", { code: "0912-02", at: "x" }]), ["0912-01", "0912-02"]);
  assert.deepEqual(assignedCodes(null), []);
  assert.deepEqual(assignedCodes([]), []);
});

test("thiếu canh.json hoặc mã sai dạng -> lỗi, không tạo file", () => {
  const { d } = inbox("x", { canh: null });
  assert.throws(() => assignFootage(d, { code: "0912-01" }), /canh\.json/);
  assert.ok(!existsSync(join(d, "canh.json")));
  const b = inbox();
  for (const bad of ["", "abc", "2612-1", "../x", undefined]) assert.throws(() => assignFootage(b.d, { code: bad }), /mã/i);
});

test("footageStatus: mới = có meta.json và chưa có assigned; đã gán; chưa phân cảnh (không canh.json)", () => {
  const a = inbox();
  assert.deepEqual(footageStatus(a.d), { dir: a.d, name: "01_IMG_0001", hasMeta: true, hasCanh: true, assigned: null, codes: [], isNew: true });
  assignFootage(a.d, { code: "0912-01", now: NOW });
  const s = footageStatus(a.d);
  assert.equal(s.isNew, false);
  assert.deepEqual(s.codes, ["0912-01"]);
  const b = inbox("02_x", { canh: null });
  assert.equal(footageStatus(b.d).isNew, true);
  assert.equal(footageStatus(b.d).hasCanh, false);
  const c = inbox("03_y", { meta: false });
  assert.equal(footageStatus(c.d).isNew, false, "chưa ingest xong (không meta.json) thì chưa tính");
});

test("listInbox: liệt kê các thư mục con có meta.json", () => {
  const { root, d } = inbox();
  mkdirSync(join(root, "_rac"));
  mkdirSync(join(root, "02_khac")); writeFileSync(join(root, "02_khac/meta.json"), "{}");
  const l = listInbox(root);
  assert.deepEqual(l.map((x) => [x.name, x.isNew]), [["01_IMG_0001", true], ["02_khac", true]]);
});

test("CLI: --code, --status, --reassign, mã thoát 0/3/1", () => {
  const { root, d } = inbox();
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: "utf8" });
  const a = run(d, "--code", "0912-01");
  assert.equal(a.status, 0, a.stderr);
  assert.deepEqual(JSON.parse(a.stdout).assigned.map((x) => x.code), ["0912-01"]);
  const st = run(d, "--status");
  assert.equal(st.status, 0);
  assert.equal(JSON.parse(st.stdout).isNew, false);
  const b = run(d, "--code", "0912-02");
  assert.equal(b.status, 0, "mã thứ hai được thêm");
  assert.deepEqual(JSON.parse(b.stdout).assigned.map((x) => x.code), ["0912-01", "0912-02"]);
  assert.equal(run(d, "--code", "0912-03", "--reassign", "9999-99").status, 3);
  assert.equal(run(d, "--code", "0912-03", "--reassign", "0912-01").status, 0);
  const all = run(root, "--status");
  assert.equal(all.status, 0);
  assert.equal(JSON.parse(all.stdout).dirs.length, 1);
  assert.equal(run(d).status, 1);
  assert.equal(run().status, 1);
});

// ---------- review vòng 3 ----------
test("assigned có nhưng sai dạng ({}, chuỗi không phải mã, thiếu code, mảng có phần tử hỏng): không bị ghi đè lặng lẽ khi không có --reassign", () => {
  for (const bad of [{}, "abc", { code: 5 }, { at: "x" }, [{ code: "0912-01" }, { x: 1 }], null]) {
    const { d } = inbox("01_x", { canh: { summary: "s", assigned: bad } });
    if (bad === null) { assignFootage(d, { code: "0912-01", now: NOW }); continue; } // null = chưa gán
    assert.throws(() => assignFootage(d, { code: "0912-02" }), (e) => e.exitCode === 3 && /sai dạng/.test(e.message), JSON.stringify(bad));
    assert.deepEqual(canh(d).assigned, bad);
    assert.equal(assignFootage(d, { code: "0912-02", reassign: "sai-dang", now: NOW }).changed, true);
  }
});

test("canh.json hỏng: --status không báo là clip mới (isNew:false, corrupt:true); assign từ chối", () => {
  const { d } = inbox("01_x");
  writeFileSync(join(d, "canh.json"), "{hỏng");
  const st = footageStatus(d);
  assert.equal(st.isNew, false);
  assert.equal(st.corrupt, true);
  assert.throws(() => assignFootage(d, { code: "0912-01" }), /canh\.json không đọc được/);
});

test("khoá đọc-sửa-ghi: có khoá <canh.json>.lock còn mới thì từ chối ghi; xong thì khoá được gỡ", () => {
  const { d } = inbox("01_x");
  writeFileSync(join(d, "canh.json.lock"), JSON.stringify({ pid: process.pid, nonce: "khac", at: Date.now() }));
  assert.throws(() => assignFootage(d, { code: "0912-01" }), /lần chạy khác|khoá/);
  rmSync(join(d, "canh.json.lock"));
  assignFootage(d, { code: "0912-01", now: NOW });
  assert.ok(!existsSync(join(d, "canh.json.lock")));
});
