// Báo cáo nhanh (skill ti-bao-cao): kế hoạch tới đâu, lên sóng tới ngày mấy, cần bổ sung gì, đang làm gì.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { baoCao, gioVietNam } from "../scripts/bao-cao.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(REPO, "scripts", "bao-cao.mjs");

const DL = {
  ke_hoach: [
    { Mã: "2612-01", "Ngày đăng": "2026-12-06", Giờ: "20:00", Duyệt: "Duyệt" },
    { Mã: "2612-02", "Ngày đăng": "2026-12-08", Giờ: "20:00", Duyệt: "Duyệt" },
    { Mã: "2612-03", "Ngày đăng": "2026-12-10", Giờ: "20:00", Duyệt: "Duyệt" },
    { Mã: "2612-04", "Ngày đăng": "2026-12-12", Giờ: "20:00", Duyệt: "" },
    { Mã: "2612-05", "Ngày đăng": "2026-12-13", Giờ: "20:00", Duyệt: "Bỏ" },
  ],
  tien_do: [
    { Mã: "2612-01", "Trạng thái": "Đã đăng", "Hẹn TikTok": "2026-12-06 20:00", "Link TikTok": "https://t/1", "Hẹn Facebook": "2026-12-06 12:00", "Link Facebook": "https://f/1" },
    { Mã: "2612-02", "Trạng thái": "Đã hẹn giờ Facebook", "Hẹn TikTok": "2026-12-08 20:00", "Link TikTok": "", "Hẹn Facebook": "2026-12-08 12:00", "Link Facebook": "https://f/2" },
    { Mã: "2612-03", "Trạng thái": "Đang dựng", "Lý do": "Chờ nguyên liệu: 1 mục" },
    { Mã: "2612-09", "Trạng thái": "Chờ anh", "Chờ vì": "tu_dang_tiktok", "Câu hỏi": "Clip 9 · ..." },
  ],
  nguyen_lieu: [
    { Mã: "2612-03", STT: "1", Loại: "Thu âm", "Cần gì": "Lời kể", "Yêu cầu": "Kể lại 30 s", Hạn: "2026-12-09", "Trạng thái": "Thiếu" },
    { Mã: "2612-03", STT: "2", Loại: "Quay", "Cần gì": "Cảnh bàn", "Yêu cầu": "KỊCH BẢN QUAY: (1) bàn 5 s", Hạn: "2026-12-09", "Trạng thái": "Nên làm lại" },
    { Mã: "2612-03", STT: "3", Loại: "Quay", "Cần gì": "Cảnh xe", "Yêu cầu": "x", Hạn: "2026-12-09", "Trạng thái": "Đã có" },
    { Mã: "2612-04", STT: "1", Loại: "Thu âm", "Cần gì": "Lời", "Yêu cầu": "LỜI ĐỌC: (1) …", Hạn: "2026-12-11", "Trạng thái": "Thiếu", "Anh quyết": "Bỏ" },
  ],
  cau_hinh: { khoa_ke_hoach_thang: "2026-12" },
  bay_gio: "2026-12-08 13:00",
};

test("kế hoạch: đếm dòng không Bỏ, khoảng ngày, khoá tháng, mã chưa có tiến độ", () => {
  const r = baoCao(DL);
  assert.equal(r.ok, true);
  assert.equal(r.ke_hoach.so_dong, 4);
  assert.equal(r.ke_hoach.da_duyet, 3);
  assert.equal(r.ke_hoach.chua_duyet, 1);
  assert.equal(r.ke_hoach.tu_ngay, "2026-12-06");
  assert.equal(r.ke_hoach.den_ngay, "2026-12-12");
  assert.equal(r.ke_hoach.khoa_toi_thang, "2026-12");
  assert.equal(r.ke_hoach.con_lai_tu_hom_nay, 3);
  assert.deepEqual(r.ke_hoach.chua_co_tien_do, ["2612-04"]);
});

test("lên sóng: tách đã lên (giờ hẹn ≤ bây giờ) và đã hẹn, theo từng nền tảng", () => {
  const r = baoCao(DL);
  assert.equal(r.len_song.facebook.da_len_toi, "2026-12-08 12:00");
  assert.equal(r.len_song.facebook.so_da_len, 2);
  assert.equal(r.len_song.facebook.da_hen_toi, null);
  assert.equal(r.len_song.tiktok.da_len_toi, "2026-12-06 20:00");
  assert.equal(r.len_song.tiktok.da_hen_toi, "2026-12-08 20:00");
  assert.deepEqual(r.len_song.tiktok.da_len_thieu_link, []);
  const muon = baoCao({ ...DL, bay_gio: "2026-12-08 21:00" });
  assert.deepEqual(muon.len_song.tiktok.da_len_thieu_link, ["2612-02"]);
});

test("cần bổ sung: chỉ dòng mở chưa Bỏ/Dùng luôn; đánh dấu dòng chưa có lời đọc hay kịch bản quay", () => {
  const r = baoCao(DL);
  assert.deepEqual(r.can_bo_sung.map((x) => `${x.ma}#${x.stt}`), ["2612-03#1", "2612-03#2"]);
  assert.equal(r.can_bo_sung[0].thieu_loi_doc, true);
  assert.equal(r.can_bo_sung[1].thieu_loi_doc, false);
  assert.equal(r.can_bo_sung[0].ngay_dang, "2026-12-10");
});

test("đang làm và chờ anh tách riêng; Đã đăng không vào danh sách", () => {
  const r = baoCao(DL);
  assert.deepEqual(r.dang_lam.map((x) => x.ma), ["2612-02", "2612-03"]);
  assert.deepEqual(r.cho_anh.map((x) => x.cho_vi), ["tu_dang_tiktok"]);
});

test("giờ Việt Nam và dữ liệu sai", () => {
  assert.equal(gioVietNam(new Date("2026-12-08T17:30:00Z")), "2026-12-09 00:30");
  assert.equal(baoCao({ ke_hoach: "x", tien_do: [] }).ok, false);
  assert.equal(baoCao({ ...DL, bay_gio: "hôm nay" }).ok, false);
});

test("CLI in một dòng JSON; skill ti-bao-cao có mặt, chỉ đọc, gọi đúng script", () => {
  const d = mkdtempSync(join(tmpdir(), "va-bc-"));
  try {
    const f = join(d, "in.json");
    writeFileSync(f, JSON.stringify(DL));
    const a = spawnSync(process.execPath, [CLI, "--in", f], { encoding: "utf8" });
    assert.equal(a.status, 0, a.stderr);
    assert.equal(JSON.parse(a.stdout).ke_hoach.so_dong, 4);
    assert.equal(spawnSync(process.execPath, [CLI], { encoding: "utf8" }).status, 1);
  } finally { rmSync(d, { recursive: true, force: true }); }
  const sk = join(REPO, "skills", "ti-bao-cao", "SKILL.md");
  assert.ok(existsSync(sk));
  const t = readFileSync(sk, "utf8");
  assert.match(t, /scripts\/bao-cao\.mjs/);
  assert.match(t, /LỜI ĐỌC/);
  assert.match(t, /không ghi/i);
});
