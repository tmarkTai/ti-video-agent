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
