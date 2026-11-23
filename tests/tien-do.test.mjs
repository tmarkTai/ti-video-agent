import { test } from "node:test";
import assert from "node:assert/strict";
import { dongTienDo } from "../scripts/lib/tien-do.mjs";

const MAU = "Tháng {thang} nghề mới · {hop_dong} hợp đồng";

test("tien-do: dòng trước ngày đăng điền đúng mẫu", () => {
  const r = dongTienDo([{ Ngày: "2026-12-01", Tháng: "1", "Hợp đồng": "0" }], "2026-12-05", MAU);
  assert.equal(r.text, "Tháng 1 nghề mới · 0 hợp đồng");
});

test("tien-do: ngày đăng trước mọi dòng thì không có dòng tiến độ (không tự ghi 0)", () => {
  const r = dongTienDo([{ Ngày: "2026-12-01", Tháng: "1", "Hợp đồng": "0" }], "2026-11-30", MAU);
  assert.equal(r.text, null);
  assert.equal(r.row, null);
});

test("tien-do: bảng rỗng thì null", () => {
  assert.equal(dongTienDo([], "2026-12-05", MAU).text, null);
});

test("tien-do: lấy dòng có Ngày lớn nhất không quá ngày đăng", () => {
  const rows = [
    { Ngày: "2026-12-10", Tháng: "1", "Hợp đồng": "2" },
    { Ngày: "2026-12-03", Tháng: "1", "Hợp đồng": "1" },
    { Ngày: "2026-12-20", Tháng: "1", "Hợp đồng": "3" },
  ];
  assert.equal(dongTienDo(rows, "2026-12-15", MAU).text, "Tháng 1 nghề mới · 2 hợp đồng");
});

test("tien-do: cùng ngày thì dòng đứng sau thắng", () => {
  const rows = [
    { Ngày: "2026-12-03", Tháng: "1", "Hợp đồng": "1" },
    { Ngày: "2026-12-03", Tháng: "1", "Hợp đồng": "2" },
  ];
  assert.equal(dongTienDo(rows, "2026-12-03", MAU).text, "Tháng 1 nghề mới · 2 hợp đồng");
});

test("tien-do: dòng sai dạng ngày bị bỏ kèm một cảnh báo", () => {
  const rows = [
    { Ngày: "5/12", Tháng: "1", "Hợp đồng": "9" },
    { Ngày: "2026-12-01", Tháng: "1", "Hợp đồng": "0" },
  ];
  const r = dongTienDo(rows, "2026-12-06", MAU);
  assert.equal(r.text, "Tháng 1 nghề mới · 0 hợp đồng");
  assert.equal(r.canh_bao.length, 1);
});

test("tien-do: ô rỗng thì bỏ cả cụm có chỗ trống đó, không còn dấu · thừa", () => {
  const mau = "Tháng {thang} · {hop_dong} hợp đồng · hoa hồng {hoa_hong}";
  const r = dongTienDo([{ Ngày: "2026-12-01", Tháng: "1", "Hợp đồng": "1", "Hoa hồng": "" }], "2026-12-02", mau);
  assert.equal(r.text, "Tháng 1 · 1 hợp đồng");
});

test("dongTienDo: ô Ngày có khoảng trắng vẫn so đúng, dòng mới hơn thắng", () => {
  const rows = [
    { "Ngày": " 2026-12-10", "Tháng": "1", "Hợp đồng": "3" },
    { "Ngày": "2026-12-03", "Tháng": "1", "Hợp đồng": "1" },
  ];
  const r = dongTienDo(rows, "2026-12-15", "Tháng {thang} nghề mới · {hop_dong} hợp đồng");
  assert.equal(r.text, "Tháng 1 nghề mới · 3 hợp đồng");
});
