// Loại chuyện và mốc của kênh đi theo từng kênh (kenh.json.chien_luoc), không viết cứng trong skill.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { docChienLuoc, MAU_TU_VAN_VIEN } from "../scripts/lib/chien-luoc.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(REPO, "scripts", "chien-luoc.mjs");
const NAU_AN = {
  loai_chuyen: [
    { so: 1, ten: "món mới thử lần đầu" },
    { so: 2, ten: "đi chợ, chọn nguyên liệu" },
    { so: 3, ten: "khách quen kể chuyện" },
    { so: 4, ten: "đời thường" },
  ],
  moc: ["mở quán", "đơn thứ 100"],
};

test("chien-luoc: kênh khai loại chuyện riêng thì dùng đúng của kênh, không lẫn bộ mẫu", () => {
  const r = docChienLuoc({ ten_kenh: "Bếp Nhỏ", chien_luoc: NAU_AN });
  assert.equal(r.ok, true);
  assert.equal(r.nguon, "kenh");
  assert.deepEqual(r.loai_chuyen.map((l) => l.ten), ["món mới thử lần đầu", "đi chợ, chọn nguyên liệu", "khách quen kể chuyện", "đời thường"]);
  assert.deepEqual(r.moc, ["mở quán", "đơn thứ 100"]);
  assert.ok(!/hợp đồng|hoa hồng|tư vấn viên/.test(JSON.stringify(r)), "chiến lược của kênh khác không được dính chữ của bộ mẫu tư vấn viên");
});

test("chien-luoc: không rõ loại nào thì ghi số cuối cùng của danh sách", () => {
  assert.equal(docChienLuoc({ chien_luoc: NAU_AN }).mac_dinh, 4);
  assert.equal(docChienLuoc({}).mac_dinh, MAU_TU_VAN_VIEN.loai_chuyen.length);
});

test("chien-luoc: kênh chưa khai thì dùng bộ mẫu tư vấn viên và nói rõ là bộ mẫu (kênh cũ không vỡ)", () => {
  for (const kenh of [null, {}, { ten_kenh: "X" }]) {
    const r = docChienLuoc(kenh);
    assert.equal(r.ok, true);
    assert.equal(r.nguon, "mau");
    assert.equal(r.loai_chuyen.length, 7);
    assert.equal(r.loai_chuyen[6].ten, "đời thường");
  }
});

test("chien-luoc: câu liệt kê để skill chép nguyên, đủ số và tên theo thứ tự", () => {
  assert.equal(docChienLuoc({ chien_luoc: NAU_AN }).cau, "1 món mới thử lần đầu, 2 đi chợ, chọn nguyên liệu, 3 khách quen kể chuyện, 4 đời thường");
});

test("chien-luoc: khai sai thì báo lỗi rõ, không lặng lẽ quay về bộ mẫu", () => {
  const sai = (cl, re) => {
    const r = docChienLuoc({ chien_luoc: cl });
    assert.equal(r.ok, false, JSON.stringify(cl));
    assert.match(r.loi.join("\n"), re);
    assert.equal(r.loai_chuyen, undefined);
  };
  sai({ loai_chuyen: [{ so: 1, ten: "a" }, { so: 2, ten: "b" }] }, /3 đến 9/);
  sai({ loai_chuyen: Array.from({ length: 10 }, (_, i) => ({ so: i + 1, ten: `loại ${i + 1}` })) }, /3 đến 9/);
  sai({ loai_chuyen: [{ so: 1, ten: "a" }, { so: 3, ten: "b" }, { so: 4, ten: "c" }] }, /liền nhau từ 1/);
  sai({ loai_chuyen: [{ so: 1, ten: "a" }, { so: 2, ten: " " }, { so: 3, ten: "c" }] }, /tên/);
  sai({ loai_chuyen: [{ so: 1, ten: "a" }, { so: 2, ten: "a" }, { so: 3, ten: "c" }] }, /trùng/);
  sai({ loai_chuyen: "hợp đồng" }, /mảng/);
  sai({ loai_chuyen: NAU_AN.loai_chuyen, moc: "mở quán" }, /moc/);
  sai({ loai_chuyen: NAU_AN.loai_chuyen, moc: ["ok", ""] }, /moc/);
});

test("chien-luoc: mốc không khai thì là mảng rỗng (kênh không có clip mốc), không mượn mốc của bộ mẫu", () => {
  assert.deepEqual(docChienLuoc({ chien_luoc: { loai_chuyen: NAU_AN.loai_chuyen } }).moc, []);
});

test("chien-luoc CLI: đọc kenh.json, in JSON; file khai sai thì thoát 1 kèm lý do; không có file thì bộ mẫu", () => {
  const d = mkdtempSync(join(tmpdir(), "va-cl-"));
  try {
    const f = join(d, "kenh.json");
    writeFileSync(f, JSON.stringify({ ten_kenh: "Bếp Nhỏ", chien_luoc: NAU_AN }));
    const a = spawnSync(process.execPath, [CLI, "--kenh", f], { encoding: "utf8" });
    assert.equal(a.status, 0, a.stderr);
    assert.equal(JSON.parse(a.stdout).nguon, "kenh");
    assert.equal(JSON.parse(a.stdout).mac_dinh, 4);

    writeFileSync(f, JSON.stringify({ chien_luoc: { loai_chuyen: [] } }));
    const b = spawnSync(process.execPath, [CLI, "--kenh", f], { encoding: "utf8" });
    assert.equal(b.status, 1);
    assert.match(b.stderr, /3 đến 9/);

    const c = spawnSync(process.execPath, [CLI, "--kenh", join(d, "khong-co.json")], { encoding: "utf8" });
    assert.equal(c.status, 0, c.stderr);
    assert.equal(JSON.parse(c.stdout).nguon, "mau");

    const e = spawnSync(process.execPath, [CLI], { encoding: "utf8" });
    assert.equal(e.status, 1);
    assert.match(e.stderr, /Cách dùng/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("chien-luoc: loại chuyện đánh dấu tin_vui là loại được hiện dòng tiến độ; bộ mẫu là 1, 4, 5; kênh không đánh dấu thì rỗng", () => {
  assert.deepEqual(docChienLuoc({}).tin_vui, [1, 4, 5]);
  assert.deepEqual(docChienLuoc({ chien_luoc: NAU_AN }).tin_vui, []);
  const co = { loai_chuyen: NAU_AN.loai_chuyen.map((l) => (l.so === 3 ? { ...l, tin_vui: true } : l)) };
  assert.deepEqual(docChienLuoc({ chien_luoc: co }).tin_vui, [3]);
});
