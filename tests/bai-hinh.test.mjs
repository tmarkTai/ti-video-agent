import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  chonTuan, chiTuanSau, giaiDoan, nguonChoPhep, viPhamBai, gopChuoi, kichHoatDuoc,
  chuyenDuoc, TRANG_THAI, CANH, LY_DO,
  SO_BAI_MOI_TUAN, TOI_THIEU_CHUOI, TOI_DA_CHUOI_TUAN, DAI_TOI_DA_CAU, GIO_MAC_DINH,
} from "../scripts/lib/bai-hinh.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOM_NAY = "2026-11-30"; // thứ Hai, nên tuần sau bắt đầu 07/12 (cũng thứ Hai)
const NGAY_0 = "2026-11-22";

/** Một bài sạch ở giai đoạn 1; test nào muốn hỏng thì ghi đè một trường. */
const sach = (x = {}) => ({ cau: "Thi 9 giờ, 8 giờ rưỡi có mặt", nguon: "quote_clip", ma_clip: "2612-11", rui_ro: [], ...x });

/** n bài khác câu nhau, cùng chuỗi nếu truyền `chuoi`. */
const nhieu = (n, x = {}) => Array.from({ length: n }, (_, i) => sach({ cau: `Câu số ${i + 1}`, ...x }));

test("bài hình: tuần sau luôn bắt đầu thứ Hai và có 7 chỗ", () => {
  const t = chiTuanSau({ hom_nay: HOM_NAY });
  assert.equal(t.tu, "2026-12-07");
  assert.equal(t.den, "2026-12-13");
  assert.equal(t.cho.length, SO_BAI_MOI_TUAN);
  assert.equal(t.cho[0].dang_luc, `2026-12-07T${GIO_MAC_DINH}:00+07:00`);
  // giữa tuần cũng ra đúng tuần sau, không ra tuần đang chạy
  assert.equal(chiTuanSau({ hom_nay: "2026-12-03" }).tu, "2026-12-07");
  assert.equal(chiTuanSau({ hom_nay: "2026-12-06" }).tu, "2026-12-07");
});

test("bài hình: ngày nghỉ bị bỏ khỏi tuần, số bài giảm theo", () => {
  const t = chiTuanSau({ hom_nay: HOM_NAY, ngay_nghi: ["2026-12-09"] });
  assert.equal(t.cho.length, 6);
  assert.ok(!t.cho.some((c) => c.ngay === "2026-12-09"));
});

test("bài hình: giờ sai dạng thì về giờ mặc định, không ném", () => {
  assert.equal(chiTuanSau({ hom_nay: HOM_NAY, gio: "8h sáng" }).cho[0].dang_luc, `2026-12-07T${GIO_MAC_DINH}:00+07:00`);
  assert.equal(chiTuanSau({ hom_nay: HOM_NAY, gio: "07:30" }).cho[0].dang_luc, "2026-12-07T07:30:00+07:00");
});

test("bài hình: giai đoạn theo Ngày của kênh, giai đoạn 3 phải chủ kênh bật", () => {
  assert.equal(giaiDoan({ ngay: "2026-12-07", ngay_0: NGAY_0 }), 1); // Ngày 15
  assert.equal(giaiDoan({ ngay: "2026-12-22", ngay_0: NGAY_0 }), 2); // Ngày 30
  assert.equal(giaiDoan({ ngay: "2026-12-07", ngay_0: NGAY_0, giai_doan_3: true }), 3);
  assert.throws(() => giaiDoan({ ngay: "07/12/2026", ngay_0: NGAY_0 }), /giaiDoan/);
});

test("bài hình: giai đoạn 1 chỉ cho quote clip", () => {
  assert.deepEqual(nguonChoPhep(1), ["quote_clip"]);
  assert.ok(nguonChoPhep(2).includes("trend"));
  assert.ok(!nguonChoPhep(2).includes("binh_luan"));
  assert.ok(nguonChoPhep(3).includes("binh_luan"));
});

test("bài hình: nguồn chưa tới giai đoạn thì bị loại", () => {
  const r = chonTuan({ hom_nay: HOM_NAY, ngay_0: NGAY_0, ung_vien: [sach({ nguon: "trend", ma_clip: "" })] });
  assert.deepEqual(r.dat, []);
  assert.equal(r.bo[0].ly_do, "lech_giai_doan");
  // sang giai đoạn 2 thì chính bài đó dùng được (tuần sau bắt đầu 28/12 = Ngày 36)
  const r2 = chonTuan({ hom_nay: "2026-12-21", ngay_0: NGAY_0, ung_vien: [sach({ nguon: "trend", ma_clip: "" })] });
  assert.equal(r2.giai_doan, 2);
  assert.equal(r2.dat.length, 1);
});

test("bài hình: một rủi ro là chặn, trước mọi lỗi khác", () => {
  const r = chonTuan({ hom_nay: HOM_NAY, ngay_0: NGAY_0, ung_vien: [sach({ rui_ro: ["câu nói về thu nhập"], cau: "" })] });
  assert.equal(r.bo[0].ly_do, "rui_ro");
});

test("bài hình: thiếu câu, câu quá dài, thiếu mã clip đều bị loại", () => {
  assert.equal(viPhamBai(sach({ cau: "   " }), 1), "thieu_cau");
  assert.equal(viPhamBai(sach({ cau: "x".repeat(DAI_TOI_DA_CAU + 1) }), 1), "cau_qua_dai");
  assert.equal(viPhamBai(sach({ cau: "x".repeat(DAI_TOI_DA_CAU) }), 1), null);
  assert.equal(viPhamBai(sach({ ma_clip: "" }), 1), "thieu_ma_clip");
  assert.equal(viPhamBai(sach({ nguon: "" }), 1), "thieu_nguon");
  assert.equal(viPhamBai({ cau: "a", nguon: "binh_luan" }, 3), "thieu_binh_luan");
});

test("bài hình: câu đã đăng rồi và câu trùng trong tuần đều bị loại, không phân biệt dấu", () => {
  const r = chonTuan({
    hom_nay: HOM_NAY, ngay_0: NGAY_0,
    ung_vien: [sach({ cau: "Thi 9 giờ, 8 giờ rưỡi có mặt" }), sach({ cau: "THI 9 GIO, 8 GIO RUOI CO MAT" })],
    da_dang: [],
  });
  assert.equal(r.dat.length, 1);
  assert.equal(r.bo[0].ly_do, "trung_trong_tuan");

  const r2 = chonTuan({ hom_nay: HOM_NAY, ngay_0: NGAY_0, ung_vien: [sach()], da_dang: [{ cau: "thi 9 gio 8 gio ruoi co mat" }] });
  assert.deepEqual(r2.dat, []);
  assert.equal(r2.bo[0].ly_do, "trung_bai_cu");
});

test(`bài hình: mỗi tuần nhiều nhất ${SO_BAI_MOI_TUAN} bài, thừa thì để lại`, () => {
  const r = chonTuan({ hom_nay: HOM_NAY, ngay_0: NGAY_0, ung_vien: nhieu(9) });
  assert.equal(r.dat.length, SO_BAI_MOI_TUAN);
  assert.equal(r.thieu, 0);
  assert.equal(r.bo.filter((b) => b.ly_do === "du_bai_tuan").length, 2);
  // mỗi bài một ngày khác nhau, theo đúng thứ tự trong tuần
  assert.deepEqual(r.dat.map((b) => b.ngay), ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
});

test("bài hình: thiếu bài thì báo thiếu bao nhiêu, không tự bịa thêm", () => {
  const r = chonTuan({ hom_nay: HOM_NAY, ngay_0: NGAY_0, ung_vien: nhieu(4) });
  assert.equal(r.dat.length, 4);
  assert.equal(r.thieu, 3);
});

test(`bài hình: chuỗi TikTok cần đủ ${TOI_THIEU_CHUOI} bài liên quan`, () => {
  const it = chonTuan({ hom_nay: HOM_NAY, ngay_0: NGAY_0, ung_vien: nhieu(2, { chuoi: "Ngày thi" }) });
  assert.deepEqual(it.chuoi, []);
  assert.equal(it.chuoi_bo[0].ly_do, "chuoi_qua_it");
  assert.ok(it.dat.every((b) => b.len_tiktok === false));

  const du = chonTuan({ hom_nay: HOM_NAY, ngay_0: NGAY_0, ung_vien: nhieu(3, { chuoi: "Ngày thi" }) });
  assert.equal(du.chuoi.length, 1);
  assert.equal(du.chuoi[0].ngay, "2026-12-09"); // ngày bài cuối của chuỗi
  assert.equal(du.chuoi[0].bai.length, 3);
  assert.ok(du.dat.every((b) => b.len_tiktok === true));
});

test("bài hình: bài không ghi chuỗi thì chỉ lên Facebook", () => {
  const r = chonTuan({ hom_nay: HOM_NAY, ngay_0: NGAY_0, ung_vien: nhieu(3) });
  assert.deepEqual(r.chuoi, []);
  assert.deepEqual(r.chuoi_bo, []);
  assert.ok(r.dat.every((b) => b.len_tiktok === false));
});

test("bài hình: hai chuỗi quá gần nhau thì chuỗi sau chỉ còn Facebook", () => {
  const uv = [...nhieu(3, { chuoi: "A" }), ...nhieu(3, { chuoi: "B" })].map((b, i) => ({ ...b, cau: `Câu ${i}` }));
  const r = chonTuan({ hom_nay: HOM_NAY, ngay_0: NGAY_0, ung_vien: uv });
  // A chiếm 07–09/12 (chốt 09), B chiếm 10–12/12 (chốt 12): cách 3 ngày nên cả hai được
  assert.equal(r.chuoi.length, 2);

  const sat = gopChuoi([
    { chuoi: "A", ngay: "2026-12-07" }, { chuoi: "A", ngay: "2026-12-07" }, { chuoi: "A", ngay: "2026-12-08" },
    { chuoi: "B", ngay: "2026-12-08" }, { chuoi: "B", ngay: "2026-12-09" }, { chuoi: "B", ngay: "2026-12-09" },
  ]);
  assert.equal(sat.chuoi.length, 1);
  assert.equal(sat.bo[0].ly_do, "chuoi_qua_gan");
});

test(`bài hình: mỗi tuần nhiều nhất ${TOI_DA_CHUOI_TUAN} chuỗi TikTok`, () => {
  const g = gopChuoi(["A", "B", "C", "D"].flatMap((t, i) =>
    [0, 1, 2].map((k) => ({ chuoi: t, ngay: `2026-12-${String(1 + i * 3 + k).padStart(2, "0")}` })),
  ));
  assert.equal(g.chuoi.length, TOI_DA_CHUOI_TUAN);
  assert.equal(g.bo.filter((b) => b.ly_do === "du_chuoi_tuan").length, 1);
});

test("bài hình: tuần này chưa xong thì chưa mở tuần sau", () => {
  assert.deepEqual(kichHoatDuoc([{ ma: "H1", trang_thai: "Đã đăng" }, { ma: "H2", trang_thai: "Sẵn sàng" }]), { duoc: true, ly_do: null, con_lai: [] });
  const k = kichHoatDuoc([{ ma: "H1", trang_thai: "Đã đăng" }, { ma: "H2", trang_thai: "Đang làm hình" }]);
  assert.equal(k.duoc, false);
  assert.equal(k.ly_do, "tuan_nay_chua_xong");
  assert.deepEqual(k.con_lai, [{ ma: "H2", trang_thai: "Đang làm hình" }]);
  assert.deepEqual(kichHoatDuoc([]), { duoc: true, ly_do: null, con_lai: [] });
});

test("bài hình: chưa làm hình thì không có đường nào tới bước đăng", () => {
  assert.equal(chuyenDuoc("Đã duyệt", "Sẵn sàng"), false);
  assert.equal(chuyenDuoc("Đã duyệt", "Đã hẹn Facebook"), false);
  assert.equal(chuyenDuoc("Chờ duyệt", "Đang làm hình"), false);
  assert.equal(chuyenDuoc("Đang làm hình", "Sẵn sàng"), true);
  assert.equal(chuyenDuoc("Đã đăng", "Sẵn sàng"), false);
  // "Chờ anh" phải có prev mới biết đi đâu
  assert.equal(chuyenDuoc("Chờ anh", "Sẵn sàng"), false);
  assert.equal(chuyenDuoc("Chờ anh", "Sẵn sàng", "Đang làm hình"), true);
  assert.equal(chuyenDuoc("Chờ anh", "Đã hẹn Facebook", "Đang làm hình"), false);
});

test("bài hình: duyệt cả bảng cạnh, không trạng thái nào tới được bước đăng mà bỏ qua làm hình", () => {
  const DANG = ["Sẵn sàng", "Đã hẹn Facebook", "Đã hẹn TikTok", "Đã đăng"];
  const key = (st, pv) => `${st}|${pv ?? ""}`;
  const queue = [["Ý tưởng", undefined]];
  const seen = new Set(queue.map(([s, p]) => key(s, p)));
  while (queue.length) {
    const [st, pv] = queue.shift();
    assert.ok(!DANG.includes(st), `tới được ${st} mà không qua "Đang làm hình"`);
    const t = CANH[st];
    const dich = Array.isArray(t) ? t : (typeof pv === "string" && Object.hasOwn(t ?? {}, pv) ? t[pv] : []);
    for (const to of dich) {
      if (to === "Đang làm hình") continue; // cửa làm hình: đường qua đây không tính là bỏ qua
      const np = (to === "Chờ anh" || to === "Lỗi") ? ((st === "Chờ anh" || st === "Lỗi") ? pv : st) : undefined;
      const k = key(to, np);
      if (!seen.has(k)) { seen.add(k); queue.push([to, np]); }
    }
  }
});

test("bài hình: mọi lý do loại đều có câu chữ cho chủ kênh đọc", () => {
  const ma = new Set();
  const r = chonTuan({
    hom_nay: HOM_NAY, ngay_0: NGAY_0,
    ung_vien: [sach({ cau: "" }), sach({ ma_clip: "" }), sach({ nguon: "trend", ma_clip: "" }), sach({ rui_ro: ["x"] }), ...nhieu(9)],
  });
  for (const b of r.bo) ma.add(b.ly_do);
  for (const c of r.chuoi_bo) ma.add(c.ly_do);
  for (const m of ma) assert.ok(LY_DO[m], `thiếu câu chữ cho lý do "${m}"`);
  assert.ok(ma.size >= 4, [...ma].join(", "));
});

test("bài hình: trạng thái nào cũng có trong bảng cạnh", () => {
  for (const st of TRANG_THAI) assert.ok(Object.hasOwn(CANH, st), `thiếu cạnh cho "${st}"`);
});

test("bai-hinh-tuan.mjs: đọc JSON, in kết quả, thoát 0; đầu vào hỏng thoát 2", () => {
  const vao = JSON.stringify({ hom_nay: HOM_NAY, ngay_0: NGAY_0, ung_vien: nhieu(3, { chuoi: "Ngày thi" }) });
  const kq = JSON.parse(execFileSync("node", [join(REPO, "scripts", "bai-hinh-tuan.mjs")], { input: vao, encoding: "utf8" }));
  assert.equal(kq.dat.length, 3);
  assert.equal(kq.chuoi.length, 1);
  assert.equal(kq.tuan.tu, "2026-12-07");

  const hong = spawnSync("node", [join(REPO, "scripts", "bai-hinh-tuan.mjs")], { input: "{ khong phai json", encoding: "utf8" });
  assert.equal(hong.status, 2, hong.stderr);
  assert.match(hong.stderr, /không phải JSON/);
});

test("bai-hinh-tuan.mjs: lý do loại được dịch ra chữ", () => {
  const vao = JSON.stringify({ hom_nay: HOM_NAY, ngay_0: NGAY_0, ung_vien: [sach({ nguon: "trend", ma_clip: "" })] });
  const kq = JSON.parse(execFileSync("node", [join(REPO, "scripts", "bai-hinh-tuan.mjs")], { input: vao, encoding: "utf8" }));
  assert.equal(kq.bo[0].ly_do, "lech_giai_doan");
  assert.equal(kq.bo[0].ly_do_chu, LY_DO.lech_giai_doan);
});
