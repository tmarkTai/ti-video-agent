// Tự đăng sau khi dựng: chủ kênh duyệt dễ 10 clip liền thì được mời bật; bật rồi thì clip chỉ có cờ nhẹ tự qua bước duyệt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { xetTuDang, demDuyetDe, CO_TU_DUYET, CO_TU_XU_LY, NGUON_TU_DUYET, SO_CLIP_MOI_HOI } from "../scripts/lib/tu-dang-sau-dung.mjs";

const CLI = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "scripts", "tu-dang-sau-dung.mjs");
let t = 0;
const dong = (ma, kq, ghi = "kiem_duyet | ") => ({ "Thời điểm": `2026-12-${String(++t).padStart(2, "0")}T08:00:00+07:00`, Vai: "dieu-phoi", Mã: ma, Việc: "anh_quyet", "Kết quả": kq, "Ghi chú": ghi });
const duyet = (n, tu = 1) => Array.from({ length: n }, (_, i) => dong(`2612-${String(tu + i).padStart(2, "0")}`, "Duyệt"));

test("đếm: chỉ tính Duyệt ở bước duyệt clip, liên tiếp tính từ lần Sửa/Bỏ gần nhất", () => {
  assert.equal(demDuyetDe([]), 0);
  assert.equal(demDuyetDe(duyet(4)), 4);
  assert.equal(demDuyetDe([...duyet(6), dong("2612-07", "Sửa"), ...duyet(3, 8)]), 3);
  assert.equal(demDuyetDe([...duyet(6), dong("2612-07", "Bỏ"), ...duyet(2, 8)]), 2);
  // Duyệt cho câu hỏi khác (kế hoạch, TikTok đã hẹn…) không tính và không làm đứt chuỗi
  assert.equal(demDuyetDe([...duyet(3), dong("2612-04", "Duyệt", "tu_dang_tiktok | "), dong("2612-05", "Sửa", "ke_hoach | đổi ngày"), ...duyet(2, 6)]), 5);
  // dòng không phải anh_quyet bị bỏ qua
  assert.equal(demDuyetDe([...duyet(2), { Việc: "dung_cho", "Kết quả": "", "Ghi chú": "" }]), 2);
});

test("đếm: bản cắt Facebook (<mã>-fb) không cộng thêm, nhưng Sửa/Bỏ ở bản cắt vẫn làm đứt chuỗi", () => {
  assert.equal(demDuyetDe([...duyet(3), dong("2612-03-fb", "Duyệt")]), 3);
  assert.equal(demDuyetDe([...duyet(3), dong("2612-03-fb", "Sửa")]), 0);
});

test("mời bật: đủ 10 clip duyệt liền và khoá chưa bật thì hỏi; chưa đủ thì không", () => {
  assert.equal(SO_CLIP_MOI_HOI, 10);
  assert.equal(xetTuDang({ khoa: "tắt", nhat_ky: duyet(9), co: [] }).nen_hoi, false);
  const r = xetTuDang({ khoa: "tắt", nhat_ky: duyet(10), co: [] });
  assert.equal(r.nen_hoi, true);
  assert.equal(r.dem, 10);
  assert.match(r.cau_hoi, /tu_dang_sau_dung/);
  assert.match(r.cau_hoi, /10 clip/);
  // khoá trống = bật (chủ kênh chốt 08/12/2026): không mời nữa
  assert.equal(xetTuDang({ khoa: "", nhat_ky: duyet(12), co: [] }).nen_hoi, false);
});

test("mời bật: đã hỏi rồi thì chỉ hỏi lại sau khi có thêm 10 clip duyệt liền kể từ lần hỏi; đã bật thì không hỏi nữa", () => {
  const hoi = { "Thời điểm": "x", Vai: "dieu-phoi", Mã: "", Việc: "moi_tu_dang_sau_dung", "Kết quả": "đã gửi", "Ghi chú": "" };
  assert.equal(xetTuDang({ khoa: "tắt", nhat_ky: [...duyet(10), hoi, ...duyet(9, 11)], co: [] }).nen_hoi, false);
  assert.equal(xetTuDang({ khoa: "tắt", nhat_ky: [...duyet(10), hoi, ...duyet(10, 11)], co: [] }).nen_hoi, true);
  assert.equal(xetTuDang({ khoa: "tắt", nhat_ky: [...duyet(10), hoi, ...duyet(5, 11), dong("2612-16", "Sửa"), ...duyet(9, 17)], co: [] }).nen_hoi, false);
  assert.equal(xetTuDang({ khoa: "bật", nhat_ky: duyet(30), co: [] }).nen_hoi, false);
});

test("tự duyệt (08/12/2026): khoá bật hay trống thì clip dựng xong là đã duyệt, kể cả cờ 3, 5, 6, 7, 8; khoá tắt thì dừng hỏi", () => {
  assert.deepEqual(CO_TU_DUYET, [3, 5, 6, 7, 8]);
  const bat = (co, them = {}) => xetTuDang({ khoa: "bật", nhat_ky: [], co, ...them });
  for (const c of CO_TU_DUYET) assert.equal(bat([c]).tu_duyet, true, `cờ ${c}`);
  assert.equal(bat([3, 6, 7, 8]).tu_duyet, true);
  assert.deepEqual(bat([3, 8]).tu_xu_ly, []);
  assert.equal(xetTuDang({ khoa: "", nhat_ky: [], co: [3] }).tu_duyet, true);
  assert.equal(xetTuDang({ khoa: "tắt", nhat_ky: duyet(20), co: [6] }).tu_duyet, false);
  assert.deepEqual(xetTuDang({ khoa: "tắt", nhat_ky: [], co: [4] }).tu_xu_ly, []);
  // không cờ thì không cần tự duyệt: clip sạch vốn đã đi thẳng
  assert.equal(bat([]).tu_duyet, false);
  assert.match(NGUON_TU_DUYET, /08\/12/);
});

test("quy định cứng (cờ 1, 2, 4, 9): không hỏi chủ kênh, không tự duyệt, trả tu_xu_ly để giao sửa cho an toàn", () => {
  assert.deepEqual(CO_TU_XU_LY, [1, 2, 4, 9]);
  for (const c of CO_TU_XU_LY) {
    const r = xetTuDang({ khoa: "bật", nhat_ky: [], co: [c] });
    assert.equal(r.tu_duyet, false, `cờ ${c}`);
    assert.deepEqual(r.tu_xu_ly, [c]);
    assert.match(r.ly_do, new RegExp(`cờ ${c}`));
  }
  const r = xetTuDang({ khoa: "bật", nhat_ky: [], co: [3, 4, 9, 8] });
  assert.equal(r.tu_duyet, false);
  assert.deepEqual(r.tu_xu_ly, [4, 9]);
});

test("mẫu đầu tiên: khoá bật thì cũng tự duyệt (kể cả clip không cờ), khoá tắt thì dừng hỏi", () => {
  const r = xetTuDang({ khoa: "bật", nhat_ky: [], co: [6], mau_dau: true });
  assert.equal(r.tu_duyet, true);
  assert.match(r.ly_do, /mẫu đầu tiên/);
  assert.equal(xetTuDang({ khoa: "bật", nhat_ky: [], co: [], mau_dau: true }).tu_duyet, true);
  assert.equal(xetTuDang({ khoa: "bật", nhat_ky: [], co: [4], mau_dau: true }).tu_duyet, false);
  assert.equal(xetTuDang({ khoa: "tắt", nhat_ky: [], co: [], mau_dau: true }).tu_duyet, false);
});

test("dữ liệu sai thì báo lỗi, không tự cho qua", () => {
  assert.equal(xetTuDang({ khoa: "có", nhat_ky: [], co: [6] }).ok, false);
  assert.equal(xetTuDang({ khoa: "bật", nhat_ky: "x", co: [6] }).ok, false);
  assert.equal(xetTuDang({ khoa: "bật", nhat_ky: [], co: [6, "7"] }).ok, false);
  assert.equal(xetTuDang({ khoa: "bật", nhat_ky: [], co: null }).ok, false);
});

test("CLI: đọc file JSON, in một dòng JSON; dữ liệu sai thoát 1", () => {
  const d = mkdtempSync(join(tmpdir(), "va-tdsd-"));
  try {
    const f = join(d, "in.json");
    writeFileSync(f, JSON.stringify({ khoa: "bật", nhat_ky: duyet(3), co: [6] }));
    const a = spawnSync(process.execPath, [CLI, "--in", f], { encoding: "utf8" });
    assert.equal(a.status, 0, a.stderr);
    assert.equal(JSON.parse(a.stdout).tu_duyet, true);
    writeFileSync(f, JSON.stringify({ khoa: "bật", nhat_ky: [], co: "6" }));
    assert.equal(spawnSync(process.execPath, [CLI, "--in", f], { encoding: "utf8" }).status, 1);
    const c = spawnSync(process.execPath, [CLI], { encoding: "utf8" });
    assert.equal(c.status, 1);
    assert.match(c.stderr, /Cách dùng/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
