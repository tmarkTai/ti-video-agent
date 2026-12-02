import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { canhBaoNguon, SO_NGAY_CANH_BAO, TIEU_DE_KHOI } from "../scripts/lib/canh-bao-nguon.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
// 2026-12-02 là thứ Tư. +3 ngày = 05/12 (thứ Bảy), +4 ngày = 06/12 (Chủ nhật).
const HOM_NAY = "2026-12-02";

const kh = (ma, ngay, x = {}) => ({ "Mã": ma, "Ngày đăng": ngay, "Giờ": "12:00", "Tiêu đề vàng": `Tiêu đề ${ma.split("-")[1]}`, "Cảnh cần quay": "", "Duyệt": "Duyệt", ...x });
const td = (ma, trang_thai, x = {}) => ({ "Mã": ma, "Trạng thái": trang_thai, "Trạng thái trước": "", ...x });
const nl = (ma, stt, x = {}) => ({ "Mã": ma, "STT": stt, "Loại": "Quay", "Cần gì": `cảnh ${stt}`, "Trạng thái": "Thiếu", "Anh quyết": "", ...x });

const chay = (vao) => canhBaoNguon({ hom_nay: HOM_NAY, ...vao });
const ma = (kq) => kq.canh_bao.map((c) => c.ma);

test("ngưỡng cảnh báo là 3 ngày", () => {
  assert.equal(SO_NGAY_CANH_BAO, 3);
  assert.match(TIEU_DE_KHOI, /^\[WARNING\] Còn ≤3 ngày mà chưa có nguồn dựng — cần làm gấp:$/);
});

test("clip đã duyệt đăng trong 3 ngày mà chưa có clip thô → có cảnh báo", () => {
  const kq = chay({
    ke_hoach: [kh("2612-05", "2026-12-05", { "Cảnh cần quay": "quay cảnh đi gặp khách" })],
    tien_do: [td("2612-05", "Đã duyệt")],
  });
  assert.deepEqual(ma(kq), ["2612-05"]);
  const c = kq.canh_bao[0];
  assert.equal(c.so_clip, 1);
  assert.equal(c.tieu_de, "Tiêu đề 05");
  assert.equal(c.ngay_dang, "2026-12-05");
  assert.equal(c.con_ngay, 3);
  assert.deepEqual(c.can, ["quay cảnh đi gặp khách"]);
  assert.equal(c.dong, "Clip 1 · Tiêu đề 05 · đăng thứ Bảy, 05/12 (còn 3 ngày) · cần quay cảnh đi gặp khách");
});

test("đăng sau 4 ngày → chưa cảnh báo", () => {
  const kq = chay({ ke_hoach: [kh("2612-06", "2026-12-06")], tien_do: [td("2612-06", "Đã duyệt")] });
  assert.deepEqual(kq.canh_bao, []);
  assert.equal(kq.tin, "");
});

test("có clip thô và không còn dòng nguyên liệu mở → không cảnh báo", () => {
  const kq = chay({
    ke_hoach: [kh("2612-03", "2026-12-03"), kh("2612-04", "2026-12-04")],
    tien_do: [td("2612-03", "Có clip thô"), td("2612-04", "Đã duyệt")],
    clip_tho: ["2612-04"], // Phân cảnh đã gán, Điều phối chưa kịp chuyển trạng thái
    nguyen_lieu: [nl("2612-03", 1, { "Trạng thái": "Đã có" }), nl("2612-04", 1, { "Trạng thái": "Dùng luôn" })],
  });
  assert.deepEqual(kq.canh_bao, []);
});

test("có clip thô nhưng còn dòng Quay/Thu âm mở → cảnh báo, nêu đúng thứ cần", () => {
  const kq = chay({
    ke_hoach: [kh("2612-03", "2026-12-03")],
    tien_do: [td("2612-03", "Có clip thô")],
    nguyen_lieu: [
      nl("2612-03", 1, { "Trạng thái": "Đã có" }),
      nl("2612-03", 2, { "Loại": "Thu âm", "Cần gì": "CLIP 2612-03 · THU ÂM LẠI · Gặp khách: câu chào đầu" }),
      nl("2612-03", 3, { "Trạng thái": "Nên làm lại", "Anh quyết": "Sẽ làm lại", "Cần gì": "cảnh ký hợp đồng" }),
    ],
  });
  assert.deepEqual(ma(kq), ["2612-03"]);
  assert.deepEqual(kq.canh_bao[0].can, ["thu âm câu chào đầu", "quay cảnh ký hợp đồng"]);
  assert.equal(kq.canh_bao[0].dong, "Clip 1 · Tiêu đề 03 · đăng thứ Năm, 03/12 (còn 1 ngày) · cần thu âm câu chào đầu; quay cảnh ký hợp đồng");
});

test("mọi dòng mở đã được anh chọn Bỏ hoặc Dùng luôn → không cảnh báo", () => {
  const kq = chay({
    ke_hoach: [kh("2612-03", "2026-12-03"), kh("2612-04", "2026-12-04")],
    tien_do: [td("2612-03", "Có clip thô"), td("2612-04", "Đã duyệt")],
    nguyen_lieu: [
      nl("2612-03", 1, { "Anh quyết": "Bỏ" }),
      nl("2612-03", 2, { "Anh quyết": "Dùng luôn", "Trạng thái": "Nên làm lại" }),
      nl("2612-04", 1, { "Anh quyết": "Bỏ" }),
    ],
  });
  assert.deepEqual(kq.canh_bao, []);
});

test("một dòng Bỏ, một dòng còn mở chưa quyết → vẫn cảnh báo, chỉ nêu dòng chưa quyết", () => {
  const kq = chay({
    ke_hoach: [kh("2612-03", "2026-12-03")],
    tien_do: [td("2612-03", "Có clip thô")],
    nguyen_lieu: [nl("2612-03", 1, { "Anh quyết": "Bỏ" }), nl("2612-03", 2, { "Cần gì": "cảnh quán cà phê" })],
  });
  assert.deepEqual(kq.canh_bao[0].can, ["quay cảnh quán cà phê"]);
});

test("dòng đóng bằng Nhật ký (Đóng = true) không tính là mở", () => {
  const kq = chay({
    ke_hoach: [kh("2612-03", "2026-12-03")],
    tien_do: [td("2612-03", "Có clip thô")],
    nguyen_lieu: [nl("2612-03", 1, { "Đóng": true })],
  });
  assert.deepEqual(kq.canh_bao, []);
});

test("clip đã Bỏ, chưa duyệt, hay đã đăng → không cảnh báo", () => {
  const kq = chay({
    ke_hoach: [
      kh("2612-02", "2026-12-02", { "Duyệt": "Bỏ" }),
      kh("2612-03", "2026-12-03", { "Duyệt": "" }),
      kh("2612-04", "2026-12-04", { "Duyệt": "" }),
      kh("2612-01", "2026-12-01"),
    ],
    tien_do: [td("2612-03", "Chờ duyệt kế hoạch"), td("2612-04", "Chờ anh", { "Trạng thái trước": "Chờ duyệt kế hoạch" }), td("2612-01", "Đã đăng")],
  });
  assert.deepEqual(kq.canh_bao, []);
});

test("clip trend không có ô Duyệt nhưng Tiến độ đã Đã duyệt → vẫn tính là đã duyệt", () => {
  const kq = chay({ ke_hoach: [kh("2612-T1", "2026-12-04", { "Duyệt": "" })], tien_do: [td("2612-T1", "Đã duyệt")] });
  assert.deepEqual(ma(kq), ["2612-T1"]);
});

test("dòng Chờ anh / Lỗi xét theo Trạng thái trước", () => {
  const kq = chay({
    ke_hoach: [kh("2612-03", "2026-12-03"), kh("2612-04", "2026-12-04")],
    tien_do: [td("2612-03", "Chờ anh", { "Trạng thái trước": "Đã duyệt" }), td("2612-04", "Lỗi", { "Trạng thái trước": "Đang dựng" })],
  });
  assert.deepEqual(ma(kq), ["2612-03"]);
});

test("đăng hôm nay → ghi 'đăng hôm nay'", () => {
  const kq = chay({ ke_hoach: [kh("2612-02", "2026-12-02")], tien_do: [td("2612-02", "Đã duyệt")] });
  assert.equal(kq.canh_bao[0].con_ngay, 0);
  assert.match(kq.canh_bao[0].dong, /· đăng hôm nay, 02\/12 ·/);
});

test("đã qua ngày đăng mà vẫn chưa có nguồn → có, ghi QUÁ HẠN", () => {
  const kq = chay({ ke_hoach: [kh("2611-30", "2026-11-30")], tien_do: [td("2611-30", "Đã duyệt")] });
  assert.deepEqual(ma(kq), ["2611-30"]);
  assert.equal(kq.canh_bao[0].con_ngay, -2);
  assert.equal(kq.canh_bao[0].qua_han, true);
  assert.match(kq.canh_bao[0].dong, /^QUÁ HẠN · Clip 1 · Tiêu đề 30 · đăng thứ Hai, 30\/11 \(trễ 2 ngày\) · /);
});

test("câu `dong` không chứa mã clip, mã dòng hay tên file", () => {
  const kq = chay({
    ke_hoach: [kh("2612-03", "2026-12-03", { "Tiêu đề vàng": "Ngày đầu đi làm" })],
    tien_do: [td("2612-03", "Có clip thô")],
    nguyen_lieu: [
      nl("2612-03", 1, { "Cần gì": "quay lại 2612-03#1 giống IMG_0412.MOV" }),
      nl("2612-03", 2, { "Loại": "Thu âm", "Cần gì": "CLIP 2612-03 · THU THÊM LỜI · voice-2612-03.m4a" }),
    ],
  });
  const d = kq.canh_bao[0].dong;
  assert.doesNotMatch(d, /\d{4}-\d{2}(?!\/)/, d);
  assert.doesNotMatch(d, /#\d/, d);
  assert.doesNotMatch(d, /\.(mov|mp4|m4a|wav|mp3|json|txt|jpe?g|png)\b/i, d);
  assert.doesNotMatch(d, /IMG_/, d);
});

test("sắp theo ngày đăng gần trước, quá hạn đứng đầu; số Clip theo thứ tự lên sóng của mọi tháng", () => {
  const kq = chay({
    ke_hoach: [
      kh("2611-28", "2026-11-28"),
      kh("2612-05", "2026-12-05"),
      kh("2612-03", "2026-12-03", { "Giờ": "18:00" }),
      kh("2612-03b", "2026-12-03", { "Giờ": "07:00" }),
      kh("2612-01", "2026-12-01"),
    ],
    tien_do: [td("2611-28", "Đã đăng"), td("2612-05", "Đã duyệt"), td("2612-03", "Đã duyệt"), td("2612-03b", "Đã duyệt"), td("2612-01", "Đã duyệt")],
  });
  assert.deepEqual(ma(kq), ["2612-01", "2612-03b", "2612-03", "2612-05"]);
  assert.deepEqual(kq.canh_bao.map((c) => c.so_clip), [2, 3, 4, 5]);
  assert.equal(kq.tin.split("\n")[0], TIEU_DE_KHOI);
  assert.deepEqual(kq.tin.split("\n").slice(1), kq.canh_bao.map((c) => c.dong));
});

test("dòng kế hoạch Ngày đăng sai dạng → vào bo_qua, không đoán", () => {
  const kq = chay({ ke_hoach: [kh("2612-09", "05/12")], tien_do: [td("2612-09", "Đã duyệt")] });
  assert.deepEqual(kq.canh_bao, []);
  assert.equal(kq.bo_qua[0].ma, "2612-09");
});

test("hom_nay sai dạng thì ném", () => {
  assert.throws(() => canhBaoNguon({ hom_nay: "02/12/2026" }), /hom_nay/);
});

test("canh-bao-nguon.mjs: --in + --hom-nay in JSON, thoát 0; đầu vào hỏng thoát 2", () => {
  const d = mkdtempSync(join(tmpdir(), "va-cbn-"));
  try {
    const f = join(d, "vao.json");
    writeFileSync(f, JSON.stringify({ ke_hoach: [kh("2612-04", "2026-12-04")], tien_do: [td("2612-04", "Đã duyệt")] }));
    const kq = JSON.parse(execFileSync("node", [join(REPO, "scripts", "canh-bao-nguon.mjs"), "--in", f, "--hom-nay", HOM_NAY], { encoding: "utf8" }));
    assert.equal(kq.hom_nay, HOM_NAY);
    assert.deepEqual(kq.canh_bao.map((c) => c.ma), ["2612-04"]);
    assert.match(kq.canh_bao[0].dong, /đăng thứ Sáu, 04\/12 \(còn 2 ngày\)/);
    // --hom-nay thắng hom_nay trong file
    writeFileSync(f, JSON.stringify({ hom_nay: "2026-11-01", ke_hoach: [kh("2612-04", "2026-12-04")], tien_do: [td("2612-04", "Đã duyệt")] }));
    const kq2 = JSON.parse(execFileSync("node", [join(REPO, "scripts", "canh-bao-nguon.mjs"), "--in", f, "--hom-nay", HOM_NAY], { encoding: "utf8" }));
    assert.equal(kq2.hom_nay, HOM_NAY);
    writeFileSync(f, "{ khong phai json");
    const hong = spawnSync("node", [join(REPO, "scripts", "canh-bao-nguon.mjs"), "--in", f, "--hom-nay", HOM_NAY], { encoding: "utf8" });
    assert.equal(hong.status, 2);
    const ngay_hong = spawnSync("node", [join(REPO, "scripts", "canh-bao-nguon.mjs"), "--in", join(d, "khong-co.json"), "--hom-nay", "2/12"], { encoding: "utf8" });
    assert.equal(ngay_hong.status, 2);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("skill Điều phối dùng cổng cảnh báo nguồn ở lượt 08:00, khối WARNING đứng đầu tin nguyên liệu", () => {
  const s = readFileSync(join(REPO, "skills", "ti-dieu-phoi", "SKILL.md"), "utf8");
  assert.match(s, /scripts\/canh-bao-nguon\.mjs" --in/);
  assert.ok(s.includes(TIEU_DE_KHOI), "SKILL.md phải có đúng tiêu đề khối WARNING");
  const h = readFileSync(join(REPO, "docs", "hop-dong-du-lieu.md"), "utf8");
  assert.match(h, /## Cảnh báo thiếu nguồn/);
});
