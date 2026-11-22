import test from "node:test";
import assert from "node:assert/strict";
import { STATUSES, TRANSITIONS, canTransition, nextAction, reachesPostingWithoutReview } from "../scripts/lib/state.mjs";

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

test("canTransition: Đang dựng đi tới Chờ anh hoặc Sẵn sàng", () => {
  assert.equal(canTransition("Đang dựng", "Chờ anh"), true);
  assert.equal(canTransition("Đang dựng", "Sẵn sàng"), true);
  assert.equal(canTransition("Có clip thô", "Sẵn sàng"), false);
});

test("canTransition: Chờ anh và Lỗi bắt buộc có prev hợp lệ", () => {
  for (const from of ["Chờ anh", "Lỗi"]) {
    assert.equal(canTransition(from, "Đang dựng"), false, from);
    assert.equal(canTransition(from, "Sẵn sàng", undefined), false, from);
    assert.equal(canTransition(from, "Đang dựng", "Chờ anh"), false, from);
    assert.equal(canTransition(from, "Đang dựng", "Lỗi"), false, from);
    assert.equal(canTransition(from, "Đang dựng", "Abc"), false, from);
  }
});

test("canTransition: không bỏ qua kiểm duyệt qua Chờ anh", () => {
  for (const prev of ["Ý tưởng", "Chờ duyệt kế hoạch", "Đã duyệt", "Có clip thô"]) {
    for (const to of ["Sẵn sàng", "Đã hẹn giờ TikTok", "Đã hẹn giờ Facebook", "Đã đăng"]) {
      assert.equal(canTransition("Chờ anh", to, prev), false, `${prev} -> Chờ anh -> ${to}`);
      assert.equal(canTransition("Lỗi", to, prev), false, `${prev} -> Lỗi -> ${to}`);
    }
  }
  assert.equal(canTransition("Chờ anh", "Đang dựng", "Có clip thô"), false);
});

test("canTransition: Chờ anh theo prev", () => {
  const ok = (to, prev) => canTransition("Chờ anh", to, prev);
  // quay về prev
  for (const p of ["Chờ duyệt kế hoạch", "Đã duyệt", "Có clip thô", "Đang dựng", "Sẵn sàng", "Đã hẹn giờ TikTok", "Đã hẹn giờ Facebook"]) assert.equal(ok(p, p), true, p);
  assert.equal(ok("Sẵn sàng", "Đang dựng"), true);
  assert.equal(ok("Ý tưởng", "Đang dựng"), true);
  assert.equal(ok("Đã hẹn giờ TikTok", "Sẵn sàng"), true);
  assert.equal(ok("Đã hẹn giờ Facebook", "Sẵn sàng"), true);
  assert.equal(ok("Đã hẹn giờ Facebook", "Đã hẹn giờ TikTok"), true);
  assert.equal(ok("Đã đăng", "Đã hẹn giờ TikTok"), true);
  assert.equal(ok("Đã hẹn giờ TikTok", "Đã hẹn giờ Facebook"), true);
  assert.equal(ok("Đã đăng", "Đã hẹn giờ Facebook"), true);
  assert.equal(ok("Đã duyệt", "Chờ duyệt kế hoạch"), true);
  assert.equal(ok("Ý tưởng", "Chờ duyệt kế hoạch"), true);
  assert.equal(ok("Ý tưởng", "Đã duyệt"), true);
  assert.equal(ok("Ý tưởng", "Có clip thô"), true);
  assert.equal(ok("Lỗi", "Đang dựng"), true);
  // không được
  assert.equal(ok("Đã đăng", "Sẵn sàng"), false);
  assert.equal(ok("Đã đăng", "Đang dựng"), false);
  assert.equal(ok("Sẵn sàng", "Sẵn sàng"), true);
  assert.equal(ok("Đang dựng", "Sẵn sàng"), false);
  assert.equal(ok("Có clip thô", "Đã duyệt"), false);
  assert.equal(ok("Đang dựng", "Chờ duyệt kế hoạch"), false);
  assert.equal(ok("Đã duyệt", "Ý tưởng"), false);
  assert.equal(ok("Ý tưởng", "Đã đăng"), false);
});

test("canTransition: Lỗi chỉ quay về prev", () => {
  assert.equal(canTransition("Lỗi", "Đang dựng", "Đang dựng"), true);
  assert.equal(canTransition("Lỗi", "Sẵn sàng", "Sẵn sàng"), true);
  assert.equal(canTransition("Lỗi", "Ý tưởng", "Đang dựng"), false);
  assert.equal(canTransition("Lỗi", "Sẵn sàng", "Đang dựng"), false);
  assert.equal(canTransition("Lỗi", "Lỗi", "Đang dựng"), false);
});

test("canTransition: mọi trạng thái đi được tới Lỗi", () => {
  for (const s of STATUSES.filter((x) => x !== "Lỗi" && x !== "Chờ anh")) assert.equal(canTransition(s, "Lỗi"), true, s);
  assert.equal(canTransition("Chờ anh", "Lỗi", "Đang dựng"), true);
  assert.equal(canTransition("Chờ anh", "Lỗi"), false);
});

test("canTransition: đường vào Chờ anh", () => {
  for (const s of ["Chờ duyệt kế hoạch", "Đã duyệt", "Có clip thô", "Đang dựng", "Sẵn sàng", "Đã hẹn giờ TikTok", "Đã hẹn giờ Facebook"]) assert.equal(canTransition(s, "Chờ anh"), true, s);
  assert.equal(canTransition("Ý tưởng", "Chờ anh"), false);
  assert.equal(canTransition("Đã đăng", "Chờ anh"), false);
});

test("canTransition: Chờ duyệt kế hoạch -> Chờ anh (bỏ nguyên liệu, cờ 9 lúc sửa kế hoạch) rồi về lại", () => {
  assert.equal(canTransition("Chờ duyệt kế hoạch", "Chờ anh"), true);
  assert.equal(canTransition("Chờ anh", "Chờ duyệt kế hoạch", "Chờ duyệt kế hoạch"), true);
  assert.equal(canTransition("Chờ anh", "Sẵn sàng", "Chờ duyệt kế hoạch"), false);
  assert.equal(reachesPostingWithoutReview(), false);
});

test("TRANSITIONS là dữ liệu đầy đủ và khớp canTransition", () => {
  assert.deepEqual(Object.keys(TRANSITIONS).sort(), [...STATUSES].sort());
  for (const from of STATUSES) {
    const t = TRANSITIONS[from];
    if (Array.isArray(t)) {
      for (const to of STATUSES) assert.equal(canTransition(from, to), t.includes(to), `${from} -> ${to}`);
    } else {
      for (const [prev, targets] of Object.entries(t)) {
        for (const to of STATUSES) assert.equal(canTransition(from, to, prev), targets.includes(to), `${from}[${prev}] -> ${to}`);
      }
    }
  }
});

test("mọi đường vào Sẵn sàng đều đi qua Đang dựng", () => {
  assert.equal(reachesPostingWithoutReview(), false);
});

test("reachesPostingWithoutReview phát hiện lỗ hổng", () => {
  const bad = structuredClone(TRANSITIONS);
  bad["Chờ anh"]["Có clip thô"].push("Sẵn sàng");
  assert.equal(reachesPostingWithoutReview(bad), true);
});
