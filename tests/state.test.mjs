import test from "node:test";
import assert from "node:assert/strict";
import { STATUSES, canTransition, nextAction } from "../scripts/lib/state.mjs";

test("STATUSES đúng thứ tự", () => {
  assert.deepEqual(STATUSES, ["Ý tưởng","Chờ duyệt kế hoạch","Đã duyệt","Có clip thô","Đang dựng","Chờ anh","Sẵn sàng","Đã hẹn giờ TikTok","Đã hẹn giờ Facebook","Đã đăng","Lỗi"]);
});

test("canTransition: chỉ đi tới bước kế tiếp", () => {
  assert.equal(canTransition("Ý tưởng", "Chờ duyệt kế hoạch"), true);
  assert.equal(canTransition("Đã duyệt", "Có clip thô"), true);
  assert.equal(canTransition("Đã duyệt", "Đã đăng"), false);
  assert.equal(canTransition("Ý tưởng", "Đã duyệt"), false);
  assert.equal(canTransition("Có clip thô", "Đã duyệt"), false);
  assert.equal(canTransition("Đã hẹn giờ Facebook", "Đã đăng"), true);
});

test("canTransition: ngoại lệ của Đang dựng và Chờ anh", () => {
  assert.equal(canTransition("Đang dựng", "Chờ anh"), true);
  assert.equal(canTransition("Đang dựng", "Sẵn sàng"), true);
  assert.equal(canTransition("Chờ anh", "Sẵn sàng"), true);
  assert.equal(canTransition("Chờ anh", "Đang dựng"), true);
  assert.equal(canTransition("Chờ anh", "Ý tưởng"), true);
  assert.equal(canTransition("Chờ anh", "Đã đăng"), false);
});

test("canTransition: mọi trạng thái đi được tới Lỗi, Lỗi quay về prev", () => {
  for (const s of STATUSES.filter((x) => x !== "Lỗi")) assert.equal(canTransition(s, "Lỗi"), true, s);
  assert.equal(canTransition("Lỗi", "Đang dựng", "Đang dựng"), true);
  assert.equal(canTransition("Lỗi", "Ý tưởng", "Đang dựng"), false);
  assert.equal(canTransition("Lỗi", "Đang dựng"), false);
  assert.equal(canTransition("Lỗi", "Lỗi", "Lỗi"), false);
});

test("canTransition: trạng thái lạ bị từ chối", () => {
  assert.equal(canTransition("Abc", "Lỗi"), false);
  assert.equal(canTransition("Ý tưởng", "Xyz"), false);
});

test("nextAction theo trạng thái", () => {
  const r = (s) => nextAction({ status: s });
  assert.deepEqual(r("Ý tưởng"), { role: "bien-kich", action: "write_plan" });
  assert.deepEqual(r("Đã duyệt"), { role: "phan-canh", action: "collect_footage" });
  assert.deepEqual(r("Có clip thô"), { role: "dung", action: "edit" });
  assert.deepEqual(r("Đang dựng"), { role: "kiem-duyet", action: "review" });
  assert.deepEqual(r("Sẵn sàng"), { role: "dang-bai", action: "schedule_tiktok" });
  assert.deepEqual(r("Đã hẹn giờ TikTok"), { role: "dang-bai", action: "schedule_facebook" });
  for (const s of ["Chờ duyệt kế hoạch", "Chờ anh", "Đã hẹn giờ Facebook", "Đã đăng", "Lỗi"]) assert.equal(r(s), null, s);
});

test("canTransition: bước đăng bài có thể kết thúc ở Chờ anh", () => {
  assert.equal(canTransition("Sẵn sàng", "Chờ anh"), true);
  assert.equal(canTransition("Đã hẹn giờ TikTok", "Chờ anh"), true);
  assert.equal(canTransition("Chờ anh", "Sẵn sàng"), true);
  assert.equal(canTransition("Chờ anh", "Đã hẹn giờ TikTok"), true);
  assert.equal(canTransition("Chờ anh", "Đã hẹn giờ Facebook"), true);
});

test("canTransition: hỏi chủ kênh trước khi có bản nháp, bỏ dòng kế hoạch", () => {
  assert.equal(canTransition("Đã duyệt", "Chờ anh"), true);
  assert.equal(canTransition("Có clip thô", "Chờ anh"), true);
  assert.equal(canTransition("Chờ anh", "Đã duyệt"), true);
  assert.equal(canTransition("Chờ anh", "Có clip thô"), true);
  assert.equal(canTransition("Chờ duyệt kế hoạch", "Ý tưởng"), true);
  assert.equal(canTransition("Ý tưởng", "Chờ anh"), false);
});
