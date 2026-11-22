import test from "node:test";
import assert from "node:assert/strict";
import { postingSlots } from "../scripts/lib/schedule.mjs";

const cfg = { postTime: "19:30", postDays: [1, 2, 3, 4, 5], fbDelayDays: 1, holidays: [] };

test("tháng 12/2026 có 23 slot", () => {
  const s = postingSlots(2026, 12, cfg);
  assert.equal(s.length, 23);
  assert.equal(s[0].date, "2026-12-01");
  assert.equal(s[0].tiktokAt, "2026-12-01T19:30:00+07:00");
  assert.equal(s[0].facebookAt, "2026-12-02T19:30:00+07:00");
});

test("bỏ ngày lễ", () => {
  const s = postingSlots(2026, 12, { ...cfg, holidays: ["2026-12-01", "2026-12-25"] });
  assert.equal(s.length, 21);
  assert.equal(s[0].date, "2026-12-02");
});

test("facebookAt vượt tháng/năm", () => {
  const s = postingSlots(2026, 12, cfg);
  assert.equal(s.at(-1).date, "2026-12-31");
  assert.equal(s.at(-1).facebookAt, "2027-01-01T19:30:00+07:00");
});

test("postDays chỉ định và fbDelayDays", () => {
  const s = postingSlots(2026, 2, { ...cfg, postDays: [0, 6], fbDelayDays: 2, postTime: "08:05" });
  assert.deepEqual(s.map((x) => x.date), ["2026-02-01","2026-02-07","2026-02-08","2026-02-14","2026-02-15","2026-02-21","2026-02-22","2026-02-28"]);
  assert.equal(s[0].tiktokAt, "2026-02-01T08:05:00+07:00");
  assert.equal(s[0].facebookAt, "2026-02-03T08:05:00+07:00");
});

test("postTime sai định dạng báo lỗi", () => {
  assert.throws(() => postingSlots(2026, 12, { ...cfg, postTime: "7:30" }), /postTime/);
  assert.throws(() => postingSlots(2026, 12, { ...cfg, postTime: "abc" }), /postTime/);
});

test("chỉ có postTime thì cả hai nền tảng dùng chung", () => {
  const s = postingSlots(2026, 12, { ...cfg, postTime: "10:15" });
  assert.equal(s[0].tiktokAt, "2026-12-01T10:15:00+07:00");
  assert.equal(s[0].facebookAt, "2026-12-02T10:15:00+07:00");
});

test("giờ TikTok và Facebook khác nhau", () => {
  const c = { postDays: [1, 2, 3, 4, 5], fbDelayDays: 1, holidays: [], postTimeTiktok: "20:00", postTimeFacebook: "12:00" };
  const s = postingSlots(2026, 12, c);
  assert.equal(s[0].tiktokAt, "2026-12-01T20:00:00+07:00");
  assert.equal(s[0].facebookAt, "2026-12-02T12:00:00+07:00");
});

test("giờ riêng sai định dạng báo lỗi nêu đúng khoá", () => {
  assert.throws(() => postingSlots(2026, 12, { ...cfg, postTimeFacebook: "9h" }), /postTimeFacebook/);
  assert.throws(() => postingSlots(2026, 12, { ...cfg, postTimeTiktok: "9h" }), /postTimeTiktok/);
});

test("giờ không thể có như 25:99 báo lỗi", () => {
  assert.throws(() => postingSlots(2026, 12, { ...cfg, postTimeTiktok: "25:99" }), /postTimeTiktok/);
  assert.throws(() => postingSlots(2026, 12, { ...cfg, postTimeFacebook: "12:60" }), /postTimeFacebook/);
});

// E6, E9: số Clip theo thứ tự lên sóng (Ngày đăng, Giờ) của Kế hoạch tháng; nhãn "Ngày N/90" tính từ số Clip.
import { clipNumbers, tapTheoSoClip } from "../scripts/lib/schedule.mjs";
import { spawnSync as spawnE6 } from "node:child_process";
import { mkdtempSync as mkdtE6, writeFileSync as wfE6 } from "node:fs";
import { tmpdir as tmpE6 } from "node:os";
import { join as joinE6 } from "node:path";
const KH = [
  { "Mã": "2611-01", "Ngày đăng": "2026-11-25", "Giờ": "20:00", "Duyệt": "Duyệt" },
  { "Mã": "2612-01", "Ngày đăng": "2026-11-24", "Giờ": "20:00", "Duyệt": "Duyệt" },
  { "Mã": "2611-02", "Ngày đăng": "2026-11-27", "Giờ": "20:00", "Duyệt": "Duyệt" },
  { "Mã": "2612-02", "Ngày đăng": "2026-11-28", "Giờ": "20:00", "Duyệt": "" },
  { "Mã": "2612-09", "Ngày đăng": "2026-11-29", "Giờ": "20:00", "Duyệt": "Bỏ" },
  { "Mã": "2612-04", "Ngày đăng": "2026-12-02", "Giờ": "20:00", "Duyệt": "Duyệt" },
  { "Mã": "2612-03", "Ngày đăng": "2026-12-01", "Giờ": "20:00", "Duyệt": "Duyệt" },
  { "Mã": "2612-05", "Ngày đăng": "2026-12-02", "Giờ": "21:00", "Duyệt": "Duyệt" },
  { "Mã": "", "Ngày đăng": "2026-12-03", "Giờ": "20:00" },
];

test("E6/E9 clipNumbers: số Clip = thứ tự Ngày đăng rồi Giờ (không theo mã); bỏ dòng Bỏ, dòng không mã; mã trùng → lỗi", () => {
  assert.deepEqual(clipNumbers(KH), { "2612-01": 1, "2611-01": 2, "2611-02": 3, "2612-02": 4, "2612-03": 5, "2612-04": 6, "2612-05": 7 });
  assert.throws(() => clipNumbers([...KH, { "Mã": "2612-03", "Ngày đăng": "2026-12-09", "Giờ": "20:00" }]), /trùng/);
  assert.throws(() => clipNumbers([{ "Mã": "2612-07", "Ngày đăng": "12/2026", "Giờ": "20:00" }]), /Ngày đăng/);
});

test("E6 tapTheoSoClip: moc_ngay {theo_so_clip, lech, tu_clip} → tap = số Clip + lech từ Clip tu_clip; trước đó không có nhãn", () => {
  const moc = { theo_so_clip: true, lech: -1, tu_clip: 5 };
  assert.equal(tapTheoSoClip(5, moc), 4);
  assert.equal(tapTheoSoClip(7, moc), 6);
  assert.equal(tapTheoSoClip(4, moc), null);
  assert.equal(tapTheoSoClip(5, { ngay_0: "2026-11-01", ngay_that: true }), null, "kiểu mốc khác: hàm này không tính");
});

test("E6 CLI so-clip: in {so_clip, tap?} của một mã từ file dòng Kế hoạch tháng; mã không có → mã 3", () => {
  const d = mkdtE6(joinE6(tmpE6(), "va-e6-"));
  const f = joinE6(d, "kh.json"), k = joinE6(d, "kenh.json");
  wfE6(f, JSON.stringify(KH)); wfE6(k, JSON.stringify({ nhan_tap: "Ngày {n}/90", moc_ngay: { theo_so_clip: true, lech: -1, tu_clip: 5 } }));
  const run = (...a) => spawnE6(process.execPath, [joinE6(import.meta.dirname, "..", "scripts", "so-clip.mjs"), ...a], { encoding: "utf8" });
  const r = run(f, "--code", "2612-03", "--kenh", k);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { code: "2612-03", so_clip: 5, NN: "05", tap: 4, nhan: "Ngày 4/90" });
  assert.deepEqual(JSON.parse(run(f, "--code", "2611-02", "--kenh", k).stdout), { code: "2611-02", so_clip: 3, NN: "03", tap: null, nhan: null });
  assert.equal(run(f, "--code", "2612-09").status, 3);
  assert.equal(JSON.parse(run(f).stdout)["2612-05"], 7);
});
