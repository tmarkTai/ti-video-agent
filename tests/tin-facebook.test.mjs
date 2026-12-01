import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  chonTin,
  tuanFacebook,
  canHomNay,
  LY_DO,
  SO_TIN_MOI_TUAN,
  TOI_DA_TIN_MOI_NGAY,
  CACH_LAI_NGAY,
} from "../scripts/lib/tin-facebook.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
// 2026-12-01 là thứ Ba; tuần nhiệm vụ Facebook của nó là 29/11 (Chủ nhật) tới 05/12 (thứ Bảy).
const HOM_NAY = "2026-12-01";

const reel = (x = {}) => ({ ma: "2612-06", ngay_dang: HOM_NAY, link: "https://www.facebook.com/reel/1018874167933077", ...x });

test("tin: tuần nhiệm vụ là Chủ nhật tới thứ Bảy, đúng như Bảng điều khiển Facebook hiển thị", () => {
  assert.deepEqual(tuanFacebook(HOM_NAY), { tu: "2026-11-29", den: "2026-12-05" });
  // Chính Chủ nhật là ngày đầu tuần, không bị lùi về tuần trước.
  assert.deepEqual(tuanFacebook("2026-11-29"), { tu: "2026-11-29", den: "2026-12-05" });
  // Thứ Bảy là ngày cuối tuần đó, không nhảy sang tuần sau.
  assert.deepEqual(tuanFacebook("2026-12-05"), { tu: "2026-11-29", den: "2026-12-05" });
  assert.deepEqual(tuanFacebook("2026-12-06"), { tu: "2026-12-06", den: "2026-12-12" });
});

test("tin: hom_nay sai dạng thì ném, không đoán ngày", () => {
  assert.throws(() => tuanFacebook("01/12/2026"), /hom_nay/);
  assert.throws(() => chonTin({ hom_nay: "01/12/2026" }), /hom_nay/);
});

test("tin: Reel lên sóng hôm nay được chọn, kèm link và ngày", () => {
  const r = chonTin({ hom_nay: HOM_NAY, reel: [reel()] });
  assert.equal(r.dat.length, 1, JSON.stringify(r));
  assert.deepEqual(r.dat[0], { ma: "2612-06", link: reel().link, ngay: HOM_NAY });
  assert.deepEqual(r.tuan, { tu: "2026-11-29", den: "2026-12-05" });
});

test("tin: Reel chưa lên sóng thì không chia sẻ được", () => {
  const r = chonTin({ hom_nay: HOM_NAY, reel: [reel({ ngay_dang: "2026-12-02" })] });
  assert.deepEqual(r.dat, []);
  assert.equal(r.bo[0].ly_do, "chua_len_song");
});

test("tin: thiếu mã, ngày hỏng hay chưa có link đều bị loại, không làm hỏng cả lượt", () => {
  const r = chonTin({
    hom_nay: HOM_NAY,
    reel: [reel({ ma: "" }), reel({ ma: "a", ngay_dang: "01/12/2026" }), reel({ ma: "b", link: "" }), reel()],
  });
  assert.equal(r.dat.length, 1);
  assert.deepEqual(r.bo.map((b) => b.ly_do).sort(), ["ngay_hong", "thieu_link", "thieu_ma"]);
});

test(`tin: một Reel vừa lên Tin trong ${CACH_LAI_NGAY} ngày thì chưa dùng lại`, () => {
  const vua = chonTin({
    hom_nay: HOM_NAY,
    reel: [reel()],
    tin_da_dang: [{ ma: "2612-06", ngay: "2026-11-30" }],
  });
  assert.deepEqual(vua.dat, []);
  assert.equal(vua.bo[0].ly_do, "vua_len_tin");

  const lau = chonTin({
    hom_nay: HOM_NAY,
    reel: [reel({ ngay_dang: "2026-11-20" })],
    tin_da_dang: [{ ma: "2612-06", ngay: "2026-11-24" }],
  });
  assert.equal(lau.dat.length, 1, JSON.stringify(lau));
});

test(`tin: tuần đã đủ ${SO_TIN_MOI_TUAN} tin thì dừng`, () => {
  const tin_da_dang = [];
  for (let i = 0; i < SO_TIN_MOI_TUAN; i++) tin_da_dang.push({ ma: `cu${i}`, ngay: "2026-11-29" });
  const r = chonTin({ hom_nay: HOM_NAY, reel: [reel()], tin_da_dang });
  assert.equal(r.da_co, SO_TIN_MOI_TUAN);
  assert.equal(r.con_thieu, 0);
  assert.deepEqual(r.dat, []);
  assert.equal(r.bo[0].ly_do, "du_tuan");
});

test("tin: tin của tuần khác không tính vào tuần này", () => {
  const r = chonTin({
    hom_nay: HOM_NAY,
    reel: [reel()],
    tin_da_dang: [{ ma: "x", ngay: "2026-11-28" }, { ma: "y", ngay: "2026-12-06" }],
  });
  assert.equal(r.da_co, 0);
  assert.equal(r.dat.length, 1);
});

test(`tin: mỗi ngày nhiều nhất ${TOI_DA_TIN_MOI_NGAY} tin, kể cả khi đang thiếu nhiều`, () => {
  const uv = [1, 2, 3, 4, 5].map((i) => reel({ ma: `m${i}`, ngay_dang: "2026-11-20" }));
  const r = chonTin({ hom_nay: HOM_NAY, reel: uv });
  assert.equal(r.can, TOI_DA_TIN_MOI_NGAY);
  assert.equal(r.dat.length, TOI_DA_TIN_MOI_NGAY);
  assert.equal(r.bo.filter((b) => b.ly_do === "du_ngay").length, 3);
});

test("tin: đã đăng đủ phần của hôm nay rồi thì lượt sau trong ngày không đăng thêm", () => {
  const tin_da_dang = [
    { ma: "a", ngay: HOM_NAY },
    { ma: "b", ngay: HOM_NAY },
  ];
  const r = chonTin({ hom_nay: HOM_NAY, reel: [reel({ ma: "c", ngay_dang: "2026-11-20" })], tin_da_dang });
  assert.equal(r.can, 0);
  assert.deepEqual(r.dat, []);
  assert.equal(r.bo[0].ly_do, "du_ngay");
});

test("tin: chia đều theo số ngày còn lại, không dồn cục cuối tuần", () => {
  // Còn thiếu ít hơn số ngày còn lại: mỗi ngày một tin là đủ.
  assert.equal(canHomNay({ con_thieu: 3, con_ngay: 5 }), 1);
  // Thiếu đúng bằng số ngày: vẫn một tin một ngày.
  assert.equal(canHomNay({ con_thieu: 5, con_ngay: 5 }), 1);
  // Thiếu nhiều hơn số ngày còn lại: phải bù, nhưng không quá mức mỗi ngày.
  assert.equal(canHomNay({ con_thieu: 6, con_ngay: 5 }), 2);
  assert.equal(canHomNay({ con_thieu: 9, con_ngay: 2 }), TOI_DA_TIN_MOI_NGAY);
  // Không còn thiếu, hoặc hết tuần: không đăng.
  assert.equal(canHomNay({ con_thieu: 0, con_ngay: 5 }), 0);
  assert.equal(canHomNay({ con_thieu: 3, con_ngay: 0 }), 0);
});

test("tin: đi hết tuần theo lịch thật thì đủ 7 tin, mỗi ngày không quá mức", () => {
  // Bắt đầu từ thực tế 01/12/2026: tuần đã có 1 tin (Clip 8 chia sẻ tối 30/11).
  const tin_da_dang = [{ ma: "2612-06", ngay: "2026-11-30" }];
  // Mỗi ngày kênh có một clip mới lên Reels, cộng kho Reel cũ để bù.
  const cu = [1, 2, 3, 4, 5, 6].map((i) => reel({ ma: `cu${i}`, ngay_dang: "2026-11-10" }));
  let ngay = HOM_NAY;
  for (let i = 0; i < 5; i++) {
    const moi = reel({ ma: `moi${i}`, ngay_dang: ngay });
    const r = chonTin({ hom_nay: ngay, reel: [moi, ...cu], tin_da_dang });
    assert.ok(r.dat.length <= TOI_DA_TIN_MOI_NGAY, `${ngay} đăng ${r.dat.length} tin`);
    // Clip mới của ngày hôm đó luôn được ưu tiên lên Tin trước Reel cũ.
    if (r.dat.length) assert.equal(r.dat[0].ma, `moi${i}`);
    for (const d of r.dat) tin_da_dang.push({ ma: d.ma, ngay });
    ngay = new Date(Date.parse(`${ngay}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  }
  assert.equal(tin_da_dang.length, SO_TIN_MOI_TUAN, JSON.stringify(tin_da_dang));
});

test("tin: mọi lý do loại đều có lời dịch cho chủ kênh đọc", () => {
  for (const ma of ["thieu_ma", "ngay_hong", "thieu_link", "chua_len_song", "vua_len_tin", "du_ngay", "du_tuan"]) {
    assert.equal(typeof LY_DO[ma], "string", `thiếu lời dịch cho ${ma}`);
    assert.ok(LY_DO[ma].length > 0);
  }
});

test("tin-facebook.mjs: đọc JSON, in kết quả, thoát 0; đầu vào hỏng thoát 2", () => {
  const vao = JSON.stringify({ hom_nay: HOM_NAY, reel: [reel()] });
  const kq = JSON.parse(execFileSync("node", [join(REPO, "scripts", "tin-facebook.mjs")], { input: vao, encoding: "utf8" }));
  assert.equal(kq.dat.length, 1);
  assert.deepEqual(kq.tuan, { tu: "2026-11-29", den: "2026-12-05" });

  const bo = JSON.stringify({ hom_nay: HOM_NAY, reel: [reel({ ngay_dang: "2026-12-02" })] });
  const kq2 = JSON.parse(execFileSync("node", [join(REPO, "scripts", "tin-facebook.mjs")], { input: bo, encoding: "utf8" }));
  assert.equal(kq2.bo[0].ly_do_chu, LY_DO.chua_len_song);

  const hong = spawnSync("node", [join(REPO, "scripts", "tin-facebook.mjs")], { input: "{ khong phai json", encoding: "utf8" });
  assert.equal(hong.status, 2, hong.stderr);
  assert.match(hong.stderr, /không phải JSON/);
});
