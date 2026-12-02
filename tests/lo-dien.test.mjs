// Kênh giấu mặt có một ngày dự kiến lộ mặt (kenh.json.lo_dien_du_kien); tới tháng đó kế hoạch có clip lộ diện.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { xetLoDien } from "../scripts/lib/lo-dien.mjs";

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "scripts", "lo-dien.mjs");

test("lo-dien: kênh thấy mặt thì không có clip lộ diện, không nhắc gì", () => {
  const r = xetLoDien({ giai_doan: "lo_dien", kenh: { lo_dien_du_kien: "2027-02-10" }, thang: "2027-02" });
  assert.deepEqual({ ok: r.ok, can_clip: r.can_clip, hoi: r.hoi }, { ok: true, can_clip: false, hoi: null });
});

test("lo-dien: kênh giấu mặt, ngày dự kiến nằm trong tháng đang soạn → cần một clip lộ diện đúng ngày đó", () => {
  const r = xetLoDien({ giai_doan: "an_danh", kenh: { lo_dien_du_kien: "2027-02-10" }, thang: "2027-02" });
  assert.equal(r.can_clip, true);
  assert.equal(r.ngay, "2027-02-10");
  assert.match(r.nhac, /giai_doan/);
  assert.match(r.nhac, /quy định công ty/);
});

test("lo-dien: ngày dự kiến ở tháng sau nữa → chưa cần clip, không hỏi", () => {
  const r = xetLoDien({ giai_doan: "an_danh", kenh: { lo_dien_du_kien: "2027-04-01" }, thang: "2027-02" });
  assert.deepEqual({ can_clip: r.can_clip, hoi: r.hoi }, { can_clip: false, hoi: null });
});

test("lo-dien: kênh giấu mặt chưa có ngày dự kiến → không tự đặt ngày, hỏi chủ kênh", () => {
  for (const kenh of [null, {}, { lo_dien_du_kien: "" }]) {
    const r = xetLoDien({ giai_doan: "an_danh", kenh, thang: "2027-02" });
    assert.equal(r.can_clip, false);
    assert.match(r.hoi, /dự kiến lộ mặt/);
  }
});

test("lo-dien: ngày dự kiến đã qua mà kênh vẫn giấu mặt → hỏi dời ngày hay lộ mặt, không tự làm clip", () => {
  const r = xetLoDien({ giai_doan: "an_danh", kenh: { lo_dien_du_kien: "2027-01-15" }, thang: "2027-02" });
  assert.equal(r.can_clip, false);
  assert.equal(r.qua_han, true);
  assert.match(r.hoi, /2027-01-15/);
});

test("lo-dien: ngày sai dạng, tháng sai dạng hay giai đoạn lạ → lỗi, không đoán", () => {
  assert.equal(xetLoDien({ giai_doan: "an_danh", kenh: { lo_dien_du_kien: "10/02/2027" }, thang: "2027-02" }).ok, false);
  assert.equal(xetLoDien({ giai_doan: "an_danh", kenh: { lo_dien_du_kien: "2027-02-31" }, thang: "2027-02" }).ok, false);
  assert.equal(xetLoDien({ giai_doan: "an_danh", kenh: {}, thang: "02/2027" }).ok, false);
  assert.equal(xetLoDien({ giai_doan: "", kenh: {}, thang: "2027-02" }).ok, false);
});

test("lo-dien CLI: in JSON; thiếu tham số hay dữ liệu sai thì thoát 1", () => {
  const d = mkdtempSync(join(tmpdir(), "va-ld-"));
  try {
    const f = join(d, "kenh.json");
    writeFileSync(f, JSON.stringify({ lo_dien_du_kien: "2027-02-10" }));
    const a = spawnSync(process.execPath, [CLI, "--kenh", f, "--thang", "2027-02", "--giai-doan", "an_danh"], { encoding: "utf8" });
    assert.equal(a.status, 0, a.stderr);
    assert.equal(JSON.parse(a.stdout).can_clip, true);
    const b = spawnSync(process.execPath, [CLI, "--kenh", f, "--thang", "2027-02"], { encoding: "utf8" });
    assert.equal(b.status, 1);
    assert.match(b.stderr, /Cách dùng/);
    writeFileSync(f, JSON.stringify({ lo_dien_du_kien: "sớm thôi" }));
    const c = spawnSync(process.execPath, [CLI, "--kenh", f, "--thang", "2027-02", "--giai-doan", "an_danh"], { encoding: "utf8" });
    assert.equal(c.status, 1);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
