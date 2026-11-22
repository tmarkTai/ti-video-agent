import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkReviewGate } from "../scripts/lib/review-gate.mjs";
import { projectFingerprint } from "../scripts/lib/project-fingerprint.mjs";
import { sha256File } from "../scripts/lib/result-file.mjs";
import { makeVideo } from "./helpers.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "review-gate.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
const writeJson = (f, o) => writeFileSync(f, JSON.stringify(o));

const state = {};
function base() {
  if (!state.mp4) { // một video thật dùng chung (2 giây)
    state.dir = mkdtempSync(join(tmpdir(), "va-rg-src-"));
    roots.push(state.dir);
    state.mp4 = join(state.dir, "clip.mp4");
    makeVideo(state.mp4, { seconds: 2 });
  }
  return state.mp4;
}
/** Dự án + file cuối F + review.json hợp lệ (đạt, kiểm nhanh). */
async function setup(over = {}) {
  const src = base();
  const P = mkdtempSync(join(tmpdir(), "va-rg-"));
  roots.push(P);
  for (const d of ["data", "compositions", "media", "renders"]) mkdirSync(join(P, d));
  writeFileSync(join(P, "data/cat.json"), "{}");
  writeFileSync(join(P, "index.html"), "<html/>");
  const out = join(P, "Xuat-ra");
  mkdirSync(out);
  const F = join(out, "clip.mp4");
  writeFileSync(F, (await import("node:fs")).readFileSync(src));
  const fp = projectFingerprint(P).fingerprint;
  const sha = sha256File(F);
  const checkedAt = new Date(Date.now() + 1000).toISOString(); // sau lúc tạo file (mtime thật), không ở tương lai xa
  const review = {
    pass: true, checkedAt, file: join(P, "renders/nhap.mp4"), sha256: "ab".repeat(32), inputs: fp, duration: 2.0, flags: [], technical: { ok: true },
    final: { file: F, sha256: sha, inputs: fp, duration: 2.0, mode: "nhanh", pass: true, checkedAt, technical: { ok: true } },
  };
  const o = typeof over === "function" ? over(review, { P, F, fp, sha }) ?? review : { ...review, ...over };
  writeJson(join(P, "review.json"), o);
  return { P, F, fp, sha, review: o };
}
const gate = (P, F, extra = {}) => checkReviewGate({ projectDir: P, file: F, ...extra });

test("đủ điều kiện -> ok:true", async () => {
  const { P, F } = await setup();
  const r = await gate(P, F);
  assert.equal(r.ok, true, JSON.stringify(r));
});

test("thiếu review.json / review.json hỏng", async () => {
  const { P, F } = await setup();
  rmSync(join(P, "review.json"));
  assert.equal((await gate(P, F)).reason, "khong_co_review");
  writeFileSync(join(P, "review.json"), "{hỏng");
  assert.equal((await gate(P, F)).reason, "review_hong");
});

test("pass false: chặn; có bản ghi chủ kênh duyệt đúng sha256 bản nháp và đúng danh sách cờ -> qua", async () => {
  const flags = [{ flag: 4, at: 12, note: "x" }, { flag: 7, at: 3, note: "y" }];
  const { P, F, review } = await setup((r) => { r.pass = false; r.flags = flags; });
  assert.equal((await gate(P, F)).reason, "khong_dat");
  const good = { sha256: review.sha256, flags: [7, 4] };
  assert.equal((await gate(P, F, { accepted: good })).ok, true);
  assert.equal((await gate(P, F, { accepted: { sha256: review.sha256, flags: [4] } })).reason, "chap_nhan_khong_khop");
  assert.equal((await gate(P, F, { accepted: { sha256: "cd".repeat(32), flags: [4, 7] } })).reason, "chap_nhan_khong_khop");
});

test("final thiếu / không đạt / sai file / sai sha256", async () => {
  let r = await setup((x) => { delete x.final; });
  assert.equal((await gate(r.P, r.F)).reason, "thieu_final");
  r = await setup((x) => { x.final.pass = false; });
  assert.equal((await gate(r.P, r.F)).reason, "final_khong_dat");
  r = await setup((x, c) => { x.final.file = join(c.P, "khac.mp4"); });
  assert.equal((await gate(r.P, r.F)).reason, "final_sai_file");
  r = await setup((x) => { x.final.sha256 = "0".repeat(64); });
  assert.equal((await gate(r.P, r.F)).reason, "final_sai_sha256");
});

test("kiểm nhanh: dấu dự án hiện tại khác, inputs final khác review, thời lượng lệch > 0,05 s", async () => {
  let r = await setup();
  writeFileSync(join(r.P, "data/cat.json"), '{"duration":9}');
  assert.equal((await gate(r.P, r.F)).reason, "dau_du_an_lech");
  r = await setup((x) => { x.final.inputs = "khac"; });
  assert.equal((await gate(r.P, r.F)).reason, "dau_du_an_lech");
  r = await setup((x) => { x.final.duration = 2.2; });
  assert.equal((await gate(r.P, r.F)).reason, "thoi_luong_lech");
  r = await setup((x) => { x.final.duration = 2.03; x.duration = 2.0; });
  assert.equal((await gate(r.P, r.F)).ok, true);
});

test("chế độ day_du: không đòi dấu dự án khớp bản nháp, vẫn đòi thời lượng thật của file khớp final.duration", async () => {
  let r = await setup((x) => { x.final.mode = "day_du"; x.final.inputs = "khac"; });
  assert.equal((await gate(r.P, r.F)).ok, true);
  r = await setup((x) => { x.final.mode = "day_du"; x.final.duration = 9; });
  assert.equal((await gate(r.P, r.F)).reason, "thoi_luong_lech");
});

test("review cũ hơn file: mtime thật của file sau checkedAt -> chặn; trước checkedAt -> qua (thử cả hai phía của luật)", async () => {
  const r = await setup();
  const checked = Date.parse(JSON.parse(readFileSync(join(r.P, "review.json"), "utf8")).final.checkedAt);
  utimesSync(r.F, new Date(checked + 10 * 60000), new Date(checked + 10 * 60000));
  assert.equal((await gate(r.P, r.F)).reason, "review_cu_hon_file");
  utimesSync(r.F, new Date(checked - 10000), new Date(checked - 10000));
  assert.equal((await gate(r.P, r.F)).ok, true);
  utimesSync(r.F, new Date(checked + 500), new Date(checked + 500));
  assert.equal((await gate(r.P, r.F)).ok, true, "trong dung sai đồng hồ 1 s");
});

test("checkedAt ở tương lai xa hoặc không phải ngày -> chặn (không để một mốc giả làm mọi file 'cũ hơn')", async () => {
  let r = await setup((x) => { x.final.checkedAt = new Date(Date.now() + 3600000).toISOString(); });
  assert.equal((await gate(r.P, r.F)).reason, "review_hong");
  r = await setup((x) => { x.final.checkedAt = "không phải ngày"; });
  assert.equal((await gate(r.P, r.F)).reason, "review_hong");
});

test("fail closed: review.json thiếu hoặc sai dạng sha256 -> review_hong, kể cả khi --accepted cũng thiếu sha256", async () => {
  for (const bad of [undefined, "", "xyz", "ab".repeat(31), "AB".repeat(32), 123]) {
    const r = await setup((x) => { if (bad === undefined) delete x.sha256; else x.sha256 = bad; x.pass = false; x.flags = []; });
    assert.equal((await gate(r.P, r.F)).reason, "review_hong", String(bad));
    assert.equal((await gate(r.P, r.F, { accepted: {} })).reason, "review_hong", `accepted {} + ${bad}`);
    assert.equal((await gate(r.P, r.F, { accepted: { flags: [] } })).reason, "review_hong");
  }
  const r = await setup();
  const ok = (await import("node:fs")).readFileSync(join(r.P, "review.json"), "utf8");
  assert.equal(JSON.parse(ok).sha256.length, 64);
});

test("cờ phải là số nguyên 1–9: chuỗi, số lẻ, 0, 10, thiếu -> review_hong (không bị bỏ qua thành danh sách rỗng)", async () => {
  for (const flags of [[{ flag: "4" }], ["4"], [{ flag: 0 }], [{ flag: 10 }], [{ flag: 4.5 }], [{}], [null], "4"]) {
    const r = await setup((x) => { x.pass = false; x.flags = flags; });
    const res = await gate(r.P, r.F, { accepted: { sha256: r.review.sha256, flags: [] } });
    assert.equal(res.reason, "review_hong", JSON.stringify(flags));
    assert.equal(res.ok, false);
  }
});

test("--accepted sai dạng: không phải object, sha256 hỏng, cờ không phải số nguyên 1–9, thiếu flags -> chap_nhan_hong", async () => {
  const r = await setup((x) => { x.pass = false; x.flags = [{ flag: 4, at: 1, note: "x" }]; });
  const sha = r.review.sha256;
  for (const acc of ["chuỗi", 5, [], { sha256: sha }, { sha256: sha, flags: "4" }, { sha256: sha, flags: ["4"] }, { sha256: sha, flags: [0] }, { sha256: sha, flags: [10] }, { sha256: sha, flags: [{ flag: "4" }] }, { sha256: "zz", flags: [4] }]) {
    assert.equal((await gate(r.P, r.F, { accepted: acc })).reason, "chap_nhan_hong", JSON.stringify(acc));
  }
  assert.equal((await gate(r.P, r.F, { accepted: { sha256: sha, flags: [4] } })).ok, true);
  assert.equal((await gate(r.P, r.F, { accepted: { sha256: sha, flags: [{ flag: 4 }] } })).ok, true, "chấp nhận dạng {flag}");
});

test("cờ 9 (từ nhạy cảm): review có cờ 9 + accepted đúng sha và cờ [9] -> mở; thiếu 9 trong accepted -> khong_dat/không khớp; cờ 10 -> review_hong", async () => {
  const r = await setup((x) => { x.pass = false; x.flags = [{ flag: 9, at: 3, note: "từ nhạy cảm tier A chưa quyết" }]; });
  const sha = r.review.sha256;
  assert.equal((await gate(r.P, r.F)).reason, "khong_dat", "không có Duyệt của chủ kênh thì đóng");
  const ok = await gate(r.P, r.F, { accepted: { sha256: sha, flags: [9] } });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const miss = await gate(r.P, r.F, { accepted: { sha256: sha, flags: [] } });
  assert.equal(miss.ok, false);
  assert.equal(miss.reason, "chap_nhan_khong_khop", "Duyệt không có cờ 9 không mở cửa");
  const r2 = await setup((x) => { x.pass = false; x.flags = [{ flag: 4 }, { flag: 9 }]; });
  assert.equal((await gate(r2.P, r2.F, { accepted: { sha256: r2.review.sha256, flags: [4] } })).reason, "chap_nhan_khong_khop");
  assert.equal((await gate(r2.P, r2.F, { accepted: { sha256: r2.review.sha256, flags: [9, 4] } })).ok, true);
  const r3 = await setup((x) => { x.pass = false; x.flags = [{ flag: 10 }]; });
  assert.equal((await gate(r3.P, r3.F, { accepted: { sha256: r3.review.sha256, flags: [10] } })).reason, "review_hong");
});

test("--accepted có finalSha256 thì phải đúng mã băm của file đang đăng", async () => {
  const r = await setup((x) => { x.pass = false; x.flags = [{ flag: 4, at: 1, note: "x" }]; });
  assert.equal((await gate(r.P, r.F, { accepted: { sha256: r.review.sha256, flags: [4], finalSha256: r.sha } })).ok, true);
  assert.equal((await gate(r.P, r.F, { accepted: { sha256: r.review.sha256, flags: [4], finalSha256: "ef".repeat(32) } })).reason, "chap_nhan_khong_khop");
});

test("final.mode phải là nhanh hoặc day_du; technical.ok=false chặn; final.file tương đối tính theo thư mục dự án", async () => {
  let r = await setup((x) => { x.final.mode = "nhnah"; });
  assert.equal((await gate(r.P, r.F)).reason, "review_hong");
  r = await setup((x) => { delete x.final.mode; });
  assert.equal((await gate(r.P, r.F)).reason, "review_hong");
  r = await setup((x) => { x.technical = { ok: false, errors: ["x"] }; });
  assert.equal((await gate(r.P, r.F)).reason, "khong_dat");
  r = await setup((x, c) => { x.final.file = "Xuat-ra/clip.mp4"; });
  const other = process.cwd();
  assert.notEqual(other, r.P);
  assert.equal((await gate(r.P, r.F)).ok, true, "đường dẫn tương đối tính theo dự án, không theo thư mục đang đứng");
});

test("dùng cho nền tảng nào cũng được: --platform được ghi lại trong kết quả, luật không đổi", async () => {
  const r = await setup();
  const out = spawnSync(process.execPath, [SCRIPT, r.P, "--file", r.F, "--platform", "facebook"], { encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  assert.equal(JSON.parse(out.stdout).platform, "facebook");
  assert.equal(spawnSync(process.execPath, [SCRIPT, r.P, "--file", r.F, "--platform", "zalo"], { encoding: "utf8" }).status, 1);
});

test("file không có -> lỗi dùng", async () => {
  const { P } = await setup();
  await assert.rejects(gate(P, join(P, "khong-co.mp4")), /Không thấy file/);
});

test("CLI: ok thoát 0; bị chặn thoát 3 kèm reason; --accepted nhận JSON và @file; thiếu --file thoát 1", async () => {
  const { P, F, review } = await setup((r) => { r.pass = false; r.flags = [{ flag: 4, at: 1, note: "x" }]; });
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, P, "--file", F, ...a], { encoding: "utf8" });
  const blocked = run();
  assert.equal(blocked.status, 3);
  assert.equal(JSON.parse(blocked.stdout).reason, "khong_dat");
  const acc = JSON.stringify({ sha256: review.sha256, flags: [4] });
  const okRun = run("--accepted", acc);
  assert.equal(okRun.status, 0, okRun.stderr);
  assert.equal(JSON.parse(okRun.stdout).ok, true);
  const af = join(P, "acc.json");
  writeFileSync(af, acc);
  assert.equal(run("--accepted", `@${af}`).status, 0);
  assert.equal(spawnSync(process.execPath, [SCRIPT, P], { encoding: "utf8" }).status, 1);
});

test("m-5: final.pass chỉ đúng khi mọi cờ của bản cuối đều có trong cờ bản nháp và kỹ thuật đạt; finalPass tính đúng luật đó", async () => {
  const { finalPass } = await import("../scripts/lib/review-gate.mjs");
  assert.equal(finalPass({ draftFlags: [1, 9], finalFlags: [9], technicalOk: true, mode: "nhanh" }), true);
  assert.equal(finalPass({ draftFlags: [1, 9], finalFlags: [9], technicalOk: true }), false, "I-4: không ghi chế độ = so từng lần thấy; số trơn không có chỗ");
  assert.equal(finalPass({ draftFlags: [9], finalFlags: [9, 3], technicalOk: true, mode: "nhanh" }), false, "cờ mới ở bản cuối");
  assert.equal(finalPass({ draftFlags: [9], finalFlags: [], technicalOk: false }), false, "kỹ thuật hỏng");
  assert.equal(finalPass({ draftFlags: [], finalFlags: [], technicalOk: true }), true);
  // Fix (minor): thiếu technicalOk thì không qua (đóng khi thiếu)
  assert.equal(finalPass({ draftFlags: [], finalFlags: [] }), false, "thiếu technicalOk");
  assert.equal(finalPass(), false);
  // review.json ghi final.pass = true mà bản cuối có cờ mới, hay kỹ thuật bản cuối hỏng → cổng chặn
  const a = await setup((r) => { r.pass = false; r.flags = [9]; r.final.flags = [9, 3]; });
  const ra = await gate(a.P, a.F, { accepted: { sha256: a.review.sha256, flags: [9] } });
  assert.equal(ra.ok, false); assert.equal(ra.reason, "final_co_moi");
  const b = await setup((r) => { r.final.technical = { ok: false }; });
  const rb = await gate(b.P, b.F);
  assert.equal(rb.ok, false); assert.equal(rb.reason, "final_khong_dat");
  const c = await setup((r) => { r.pass = false; r.flags = [9]; r.final.flags = [9]; });
  assert.equal((await gate(c.P, c.F, { accepted: { sha256: c.review.sha256, flags: [9] } })).ok, true);
});

// I-4: bản cuối kiểm đầy đủ (day_du): mỗi cờ của bản cuối (số + chỗ/giờ) phải trùng một cờ bản nháp chủ kênh đã xem.
test("I-4 finalPass day_du: cùng số cờ ở chỗ khác (giây lệch > 1 s, khác vật, khác chữ) là cờ mới; số trơn không có chỗ → không đạt", async () => {
  const { finalPass } = await import("../scripts/lib/review-gate.mjs");
  const draft = [{ flag: 4, at: 12, vat: "biển số xe máy" }, { flag: 9, source: "text", pattern: "vay" }];
  const ok = (finalFlags) => finalPass({ draftFlags: draft, finalFlags, technicalOk: true, mode: "day_du" });
  assert.equal(ok([{ flag: 4, at: 12.6, vat: "biển số xe máy" }]), true, "cùng chỗ (lệch ≤ 1 s)");
  assert.equal(ok([{ flag: 4, at: 12.6 }, { flag: 9, source: "text", pattern: "vay" }]), true);
  assert.equal(ok([]), true);
  assert.equal(ok([{ flag: 4, at: 30 }]), false, "cùng số, giây khác: cờ mới");
  assert.equal(ok([{ flag: 4, at: 12, vat: "biển số ô tô" }]), false, "cùng giây, khác vật");
  assert.equal(ok([{ flag: 9, source: "text", pattern: "nợ" }]), false, "cùng số, chữ khác");
  assert.equal(ok([4]), false, "số trơn: không biết chỗ → không đạt");
  assert.equal(finalPass({ draftFlags: [4], finalFlags: [{ flag: 4, at: 12 }], technicalOk: true, mode: "day_du" }), false, "bản nháp không ghi chỗ → không đối chiếu được");
  // kiểm nhanh: bản cuối chép cờ bản nháp, đối chiếu theo số như trước
  assert.equal(finalPass({ draftFlags: draft, finalFlags: [4], technicalOk: true, mode: "nhanh" }), true);
});

test("I-4 cửa đăng: final day_du có cờ cùng số ở chỗ mới → final_co_moi dù final.pass ghi true", async () => {
  const draftFlag = { flag: 4, at: 12, note: "biển số" };
  const a = await setup((r) => { r.pass = false; r.flags = [draftFlag]; r.final.mode = "day_du"; r.final.flags = [{ flag: 4, at: 30, note: "biển số khác" }]; });
  const ra = await gate(a.P, a.F, { accepted: { sha256: a.review.sha256, flags: [4] } });
  assert.equal(ra.ok, false); assert.equal(ra.reason, "final_co_moi");
  const b = await setup((r) => { r.pass = false; r.flags = [draftFlag]; r.final.mode = "day_du"; r.final.flags = [{ flag: 4, at: 12.4 }]; });
  assert.equal((await gate(b.P, b.F, { accepted: { sha256: b.review.sha256, flags: [4] } })).ok, true);
  const c = await setup((r) => { r.pass = false; r.flags = [draftFlag]; r.final.mode = "day_du"; r.final.flags = [4]; });
  assert.equal((await gate(c.P, c.F, { accepted: { sha256: c.review.sha256, flags: [4] } })).reason, "final_co_moi");
});

test("Re-review n-2 sameFlagInstance: at có mà không phải số, không có source/pattern, hay thiếu source → không bao giờ trùng", async () => {
  const { sameFlagInstance } = await import("../scripts/lib/review-gate.mjs");
  assert.equal(sameFlagInstance({ flag: 1, at: "12", pattern: "vay", source: "text" }, { flag: 1, at: 30, pattern: "vay", source: "text" }), false);
  assert.equal(sameFlagInstance({ flag: 1, at: "12", pattern: "vay", source: "text" }, { flag: 1, at: "12", pattern: "vay", source: "text" }), false);
  assert.equal(sameFlagInstance({ flag: 4, at: null }, { flag: 4, at: null }), false);
  assert.equal(sameFlagInstance({ flag: 4 }, { flag: 4 }), false);
  assert.equal(sameFlagInstance({ flag: 9, pattern: "vay" }, { flag: 9, pattern: "vay" }), false, "thiếu source ở cả hai");
  assert.equal(sameFlagInstance({ flag: 9, pattern: "vay", source: "text" }, { flag: 9, pattern: "vay", source: "text" }), true);
});
