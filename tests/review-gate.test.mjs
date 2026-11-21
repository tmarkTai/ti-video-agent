import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync } from "node:fs";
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
  const checkedAt = new Date(Date.now() + 60000).toISOString();
  const review = {
    pass: true, checkedAt, file: join(P, "renders/nhap.mp4"), sha256: "n".repeat(64), inputs: fp, duration: 2.0, flags: [], technical: { ok: true },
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
  assert.equal((await gate(P, F, { accepted: { sha256: "z".repeat(64), flags: [4, 7] } })).reason, "chap_nhan_khong_khop");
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

test("review cũ hơn file (file sửa sau lúc kiểm) -> chặn", async () => {
  const r = await setup((x) => { x.final.checkedAt = "2020-01-01T00:00:00Z"; });
  const old = new Date("2020-01-01T00:00:00Z");
  assert.equal((await gate(r.P, r.F)).reason, "review_cu_hon_file");
  utimesSync(r.F, old, old);
  assert.equal((await gate(r.P, r.F)).ok, true);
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
