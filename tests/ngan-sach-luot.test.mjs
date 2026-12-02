// Cổng ngân sách một lượt: hết trần phút thì không nhận việc mới, và mỗi lượt để lại
// một dòng Nhật ký có số phút. Cổng phải là số trong mã, không phải lời khuyên trong skill.
import test from "node:test";
import assert from "node:assert/strict";
import { TRAN_PHUT, tranPhut, conNhanViecMoi, moTaLuot } from "../scripts/lib/ngan-sach-luot.mjs";

const phut = (n) => new Date(Date.parse("2026-12-02T08:00:00Z") + n * 60000).toISOString();
const DAU = phut(0);

test("trần của mỗi chế độ là hằng số trong mã; chế độ lạ dùng mức mặc định", () => {
  assert.equal(tranPhut("hang-ngay"), 90);
  assert.equal(tranPhut("quet-trend"), 20);
  assert.equal(tranPhut("bao-cao-tuan"), 20);
  assert.equal(tranPhut("chua-co-che-do-nay"), TRAN_PHUT.mac_dinh);
  assert.equal(tranPhut(undefined), TRAN_PHUT.mac_dinh);
});

test("chưa hết trần thì nhận việc mới, và nói rõ đã chạy bao nhiêu phút", () => {
  const kq = conNhanViecMoi({ batDauLuc: DAU, bayGio: phut(40), cheDo: "hang-ngay" });
  assert.equal(kq.nhan, true);
  assert.equal(kq.da_chay_phut, 40);
  assert.equal(kq.tran_phut, 90);
});

test("hết trần thì không nhận clip mới", () => {
  const kq = conNhanViecMoi({ batDauLuc: DAU, bayGio: phut(91), cheDo: "hang-ngay" });
  assert.equal(kq.nhan, false);
  assert.equal(kq.da_chay_phut, 91);
  assert.match(kq.ly_do, /91/);
  assert.match(kq.ly_do, /90/);
});

test("đúng bằng trần cũng là hết trần", () => {
  assert.equal(conNhanViecMoi({ batDauLuc: DAU, bayGio: phut(90), cheDo: "hang-ngay" }).nhan, false);
});

test("số phút làm tròn xuống, không làm tròn lên cho đủ trần", () => {
  const kq = conNhanViecMoi({ batDauLuc: DAU, bayGio: phut(89.9), cheDo: "hang-ngay" });
  assert.equal(kq.da_chay_phut, 89);
  assert.equal(kq.nhan, true);
});

test("chế độ lạ bị trần mặc định chặn, không chạy vô hạn", () => {
  const kq = conNhanViecMoi({ batDauLuc: DAU, bayGio: phut(31), cheDo: "chua-co-che-do-nay" });
  assert.equal(kq.nhan, false);
  assert.equal(kq.tran_phut, TRAN_PHUT.mac_dinh);
});

test("thời điểm bắt đầu hỏng thì vẫn nhận việc: cổng đo không được không bao giờ làm dừng cả bộ", () => {
  for (const xau of [undefined, "", "hôm nay", "2026-13-45T00:00:00Z"]) {
    const kq = conNhanViecMoi({ batDauLuc: xau, bayGio: phut(500), cheDo: "hang-ngay" });
    assert.equal(kq.nhan, true, String(xau));
    assert.equal(kq.da_chay_phut, null, String(xau));
    assert.match(kq.ly_do, /không đo được/, String(xau));
  }
});

test("đồng hồ chạy lùi thì coi như chưa chạy phút nào, không chặn", () => {
  const kq = conNhanViecMoi({ batDauLuc: DAU, bayGio: phut(-30), cheDo: "hang-ngay" });
  assert.equal(kq.nhan, true);
  assert.equal(kq.da_chay_phut, 0);
});

test("ngày 25: lượt hang-ngay gần hết trần vẫn không ăn vào trần của khoa-ke-hoach (hai đồng hồ riêng)", () => {
  assert.equal(conNhanViecMoi({ batDauLuc: DAU, bayGio: phut(85), cheDo: "hang-ngay" }).nhan, true);
  const khoa = conNhanViecMoi({ batDauLuc: phut(85), bayGio: phut(90), cheDo: "khoa-ke-hoach" });
  assert.equal(khoa.nhan, true);
  assert.equal(khoa.da_chay_phut, 5);
});

test("mô tả lượt: HEAD, số phút, số clip — đúng thứ tự, ngăn bằng dấu chấm giữa", () => {
  assert.equal(
    moTaLuot({ batDauLuc: DAU, ketThucLuc: phut(73), cheDo: "hang-ngay", soClip: 4, sha: "abc1234" }),
    "HEAD abc1234 · 73 phút · 4 clip",
  );
});

test("mô tả lượt: sha dài thì rút còn bảy ký tự đầu", () => {
  const s = moTaLuot({ batDauLuc: DAU, ketThucLuc: phut(10), soClip: 1, sha: "b0f8546c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f60" });
  assert.equal(s, "HEAD b0f8546 · 10 phút · 1 clip");
});

test("mô tả lượt: thiếu sha thì bỏ hẳn đoạn đó, không in undefined", () => {
  const s = moTaLuot({ batDauLuc: DAU, ketThucLuc: phut(12), soClip: 0 });
  assert.equal(s, "12 phút · 0 clip");
  assert.doesNotMatch(s, /undefined|HEAD/);
});

test("mô tả lượt: thời điểm hỏng thì bỏ đoạn phút, vẫn ghi được dòng Nhật ký", () => {
  const s = moTaLuot({ batDauLuc: "hỏng", ketThucLuc: phut(12), soClip: 3, sha: "abc1234" });
  assert.equal(s, "HEAD abc1234 · 3 clip");
  assert.doesNotMatch(s, /NaN|undefined/);
});

// Hai test dưới đi vào nhánh "không truyền giờ, lấy đồng hồ máy". Mốc tính lùi từ
// chính lúc chạy test, không viết cứng ngày nào, nên chúng không có hạn sử dụng.
test("không truyền bayGio thì đo theo đồng hồ máy", () => {
  const lui = (n) => new Date(Date.now() - n * 60000).toISOString();
  assert.equal(conNhanViecMoi({ batDauLuc: lui(95), cheDo: "hang-ngay" }).nhan, false);
  const vua = conNhanViecMoi({ batDauLuc: lui(1), cheDo: "hang-ngay" });
  assert.equal(vua.nhan, true);
  assert.equal(vua.da_chay_phut, 1);
});

test("mô tả lượt: không truyền lúc kết thúc thì tính tới bây giờ", () => {
  const s = moTaLuot({ batDauLuc: new Date(Date.now() - 73 * 60000).toISOString(), soClip: 2, sha: "abc1234" });
  assert.equal(s, "HEAD abc1234 · 73 phút · 2 clip");
});

test("mô tả lượt: số clip không phải số thì ghi 0, không ghi NaN", () => {
  for (const x of [undefined, null, "bốn", -2]) {
    assert.match(moTaLuot({ batDauLuc: DAU, ketThucLuc: phut(5), soClip: x, sha: "abc1234" }), /· 0 clip$/, String(x));
  }
});
