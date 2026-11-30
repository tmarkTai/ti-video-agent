import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chonTrend, diemTrend, diemNong, chuanHoa, ngayDangTrend, ngayCong, NGUONG_DIEM, TOI_DA_MOI_LAN, TOI_DA_30_NGAY } from "../scripts/lib/trend.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
// 2026-11-30 là thứ Hai, nên hôm nay + 2 ngày = thứ Tư 02/12 (vẫn là ngày đăng của lịch 1–5).
const HOM_NAY = "2026-11-30";

/** Một ứng viên qua được mọi ngưỡng; test nào muốn hỏng thì ghi đè một trường. */
const manh = (x = {}) => ({
  nguon: "tiktok",
  hashtag: "#doinghetuoi40",
  chu_de: "U40 đi học lại",
  bang_chung: { clip_7_ngay: 12, xem_trung_binh: 200000 },
  ngach: 3,
  lam_duoc: 2,
  khop_so_lieu: false,
  rui_ro: [],
  ...x,
});

test("trend: ứng viên mạnh được đặt, có ngày đăng và hạn quay trước một ngày", () => {
  const r = chonTrend({ hom_nay: HOM_NAY, ung_vien: [manh()] });
  assert.equal(r.dat.length, 1, JSON.stringify(r));
  assert.equal(r.bo.length, 0);
  assert.equal(r.dat[0].diem, 8); // nong 3 + ngach 3 + lam_duoc 2
  assert.equal(r.dat[0].ngay_dang, "2026-12-02");
  assert.equal(r.dat[0].han_quay, "2026-12-01");
});

test("trend: điểm nóng chỉ từ bằng chứng đếm được", () => {
  assert.equal(diemNong({ clip_7_ngay: 12, xem_trung_binh: 200000 }), 3);
  assert.equal(diemNong({ clip_7_ngay: 6, xem_trung_binh: 60000 }), 2);
  assert.equal(diemNong({ clip_7_ngay: 3, xem_trung_binh: 25000 }), 1);
  assert.equal(diemNong({ clip_7_ngay: 2, xem_trung_binh: 25000 }), 0);
  assert.equal(diemNong({}), 0);
  assert.equal(diemNong({ clip_7_ngay: "nhiều", xem_trung_binh: 99999999 }), 0);
  assert.equal(diemNong({ clip_7_ngay: -5, xem_trung_binh: 200000 }), 0);
});

test("trend: khớp số liệu kênh mình cộng đúng 1 điểm, điểm cao nhất là 9", () => {
  assert.equal(diemTrend(manh({ khop_so_lieu: true })).diem, 9);
  assert.equal(diemTrend(manh({ ngach: 99, lam_duoc: 99, khop_so_lieu: true })).diem, 9);
});

test("trend: một rủi ro là chặn, dù điểm bao nhiêu", () => {
  const r = chonTrend({ hom_nay: HOM_NAY, ung_vien: [manh({ khop_so_lieu: true, rui_ro: ["nhạc có bản quyền"] })] });
  assert.deepEqual(r.dat, []);
  assert.equal(r.bo[0].ly_do, "rui_ro");
});

test("trend: lệch ngách, khó quay, chưa nóng đều bị loại dù tổng điểm cao", () => {
  const ngach = chonTrend({ hom_nay: HOM_NAY, ung_vien: [manh({ ngach: 1, khop_so_lieu: true })] });
  assert.equal(ngach.bo[0].ly_do, "lech_ngach");
  const quay = chonTrend({ hom_nay: HOM_NAY, ung_vien: [manh({ lam_duoc: 1, khop_so_lieu: true })] });
  assert.equal(quay.bo[0].ly_do, "kho_quay");
  const nong = chonTrend({ hom_nay: HOM_NAY, ung_vien: [manh({ bang_chung: { clip_7_ngay: 3, xem_trung_binh: 25000 }, khop_so_lieu: true })] });
  assert.equal(nong.bo[0].ly_do, "chua_nong");
});

test(`trend: tổng điểm dưới ${NGUONG_DIEM} bị loại`, () => {
  // nong 2 + ngach 2 + lam_duoc 2 = 6
  const r = chonTrend({ hom_nay: HOM_NAY, ung_vien: [manh({ bang_chung: { clip_7_ngay: 6, xem_trung_binh: 60000 }, ngach: 2 })] });
  assert.equal(r.bo[0].ly_do, "diem_thap");
  assert.equal(r.bo[0].diem, 6);
});

test("trend: dấu và hoa thường không làm lọt một trend đã quét trong 30 ngày", () => {
  assert.equal(chuanHoa("#Đổi Nghề"), chuanHoa("doi-nghe"));
  const r = chonTrend({
    hom_nay: HOM_NAY,
    ung_vien: [manh({ hashtag: "#ĐỔINGHỀTUỔI40", chu_de: "khác hẳn" })],
    da_quet: [{ ngay: "2026-11-20", hashtag: "#doinghetuoi40", quyet: "Ghi nhận" }],
  });
  assert.equal(r.bo[0].ly_do, "trung_30_ngay");
});

test("trend: trend cũ hơn 30 ngày không còn chặn", () => {
  const r = chonTrend({
    hom_nay: HOM_NAY,
    ung_vien: [manh()],
    da_quet: [{ ngay: "2026-10-01", hashtag: "#doinghetuoi40", quyet: "Đặt clip" }],
  });
  assert.equal(r.dat.length, 1);
  assert.equal(r.da_dat_30_ngay, 0);
});

test("trend: trùng chủ đề trong cùng một lượt chỉ lấy ứng viên điểm cao hơn", () => {
  const r = chonTrend({
    hom_nay: HOM_NAY,
    ung_vien: [manh({ hashtag: "#a", khop_so_lieu: false }), manh({ hashtag: "#b", khop_so_lieu: true })],
  });
  assert.equal(r.dat.length, 1);
  assert.equal(r.dat[0].hashtag, "#b"); // cùng chu_de, điểm 9 thắng 8
  assert.equal(r.bo[0].ly_do, "trung_trong_luot");
});

test(`trend: mỗi lần quét nhiều nhất ${TOI_DA_MOI_LAN} clip`, () => {
  const uv = [1, 2, 3, 4].map((i) => manh({ hashtag: `#t${i}`, chu_de: `chu de ${i}` }));
  const r = chonTrend({ hom_nay: HOM_NAY, ung_vien: uv });
  assert.equal(r.dat.length, TOI_DA_MOI_LAN);
  assert.equal(r.bo.filter((b) => b.ly_do === "du_so_moi_lan").length, 2);
});

test(`trend: 30 ngày đã đặt ${TOI_DA_30_NGAY} clip thì không đặt thêm`, () => {
  const da_quet = [1, 2, 3, 4].map((i) => ({ ngay: ngayCong(HOM_NAY, -i), hashtag: `#cu${i}`, chu_de: `cu ${i}`, quyet: "Đặt clip" }));
  const r = chonTrend({ hom_nay: HOM_NAY, ung_vien: [manh()], da_quet });
  assert.equal(r.da_dat_30_ngay, 4);
  assert.equal(r.con_lai, 0);
  assert.equal(r.bo[0].ly_do, "qua_nhieu_30_ngay");
});

test("trend: hai clip trend cùng lượt nhận hai ngày đăng khác nhau", () => {
  const r = chonTrend({
    hom_nay: HOM_NAY,
    ung_vien: [manh({ hashtag: "#x", chu_de: "x" }), manh({ hashtag: "#y", chu_de: "y" })],
    post_days: [0, 1, 2, 3, 4, 5, 6],
  });
  assert.equal(r.dat.length, 2);
  assert.notEqual(r.dat[0].ngay_dang, r.dat[1].ngay_dang);
});

test("trend: không còn ngày trống trong 7 ngày thì bỏ vì trend nguội", () => {
  const ngay_da_co_clip_le = [];
  for (let i = 0; i <= 10; i++) ngay_da_co_clip_le.push(ngayCong(HOM_NAY, i));
  const r = chonTrend({ hom_nay: HOM_NAY, ung_vien: [manh()], ngay_da_co_clip_le, post_days: [0, 1, 2, 3, 4, 5, 6] });
  assert.deepEqual(r.dat, []);
  assert.equal(r.bo[0].ly_do, "het_nhiet");
});

test("trend: ngày đăng không bao giờ sớm hơn hôm nay + 2 (chủ kênh còn kịp quay)", () => {
  const ngay = ngayDangTrend({ hom_nay: HOM_NAY, post_days: [0, 1, 2, 3, 4, 5, 6] });
  assert.equal(ngay, ngayCong(HOM_NAY, 2));
});

test("trend: tránh ngày nghỉ và thứ không đăng", () => {
  const ngay = ngayDangTrend({ hom_nay: HOM_NAY, post_days: [1, 2, 3, 4, 5], holidays: ["2026-12-02"] });
  assert.equal(ngay, "2026-12-03");
});

test("trend: mỗi 7 ngày nhiều nhất 2 clip lẻ", () => {
  // Đã có clip lẻ 02/12 và 03/12 → ngày tiếp theo phải ra ngoài cửa sổ 7 ngày chứa cả hai.
  const ngay = ngayDangTrend({ hom_nay: HOM_NAY, post_days: [0, 1, 2, 3, 4, 5, 6], da_co_clip_le: ["2026-12-02", "2026-12-03"] });
  assert.equal(ngay, null);
});

test("trend: hom_nay sai dạng thì ném, không đoán ngày", () => {
  assert.throws(() => chonTrend({ hom_nay: "30/11/2026", ung_vien: [manh()] }), /hom_nay/);
});

test("trend: ứng viên không có tên bị loại, không làm hỏng cả lượt", () => {
  const r = chonTrend({ hom_nay: HOM_NAY, ung_vien: [{ nguon: "tiktok" }, manh()] });
  assert.equal(r.dat.length, 1);
  assert.equal(r.bo[0].ly_do, "thieu_ten");
});

test("trend-diem.mjs: đọc JSON, in kết quả, thoát 0; đầu vào hỏng thoát 2", () => {
  const vao = JSON.stringify({ hom_nay: HOM_NAY, ung_vien: [manh()] });
  const out = execFileSync("node", [join(REPO, "scripts", "trend-diem.mjs")], { input: vao, encoding: "utf8" });
  const kq = JSON.parse(out);
  assert.equal(kq.dat.length, 1);
  assert.equal(kq.dat[0].ngay_dang, "2026-12-02");

  const hong = spawnSync("node", [join(REPO, "scripts", "trend-diem.mjs")], { input: "{ khong phai json", encoding: "utf8" });
  assert.equal(hong.status, 2, hong.stderr);
  assert.match(hong.stderr, /không phải JSON/);
});

test("trend-diem.mjs: lý do loại được dịch ra chữ cho chủ kênh đọc", () => {
  const vao = JSON.stringify({ hom_nay: HOM_NAY, ung_vien: [manh({ ngach: 0 })] });
  const kq = JSON.parse(execFileSync("node", [join(REPO, "scripts", "trend-diem.mjs")], { input: vao, encoding: "utf8" }));
  assert.equal(kq.bo[0].ly_do, "lech_ngach");
  assert.equal(kq.bo[0].ly_do_chu, "lệch ngách của kênh");
});
