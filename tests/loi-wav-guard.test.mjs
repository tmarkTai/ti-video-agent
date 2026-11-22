// m-5: Dựng không bao giờ lặng lẽ ghi đè `media/loi.wav` đã sửa tay: sha256 khác bản công cụ ghi lần trước → dừng và hỏi
// (hay đối số cat_lai khi ghi chú Sửa cho cắt lại lời).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loiWavGuard, sha256File } from "../scripts/lib/loi.mjs";

function proj(existing, { rec, che } = {}) {
  const P = mkdtempSync(join(tmpdir(), "va-m5-"));
  mkdirSync(join(P, "media")); mkdirSync(join(P, "data")); mkdirSync(join(P, "_loi-moi"));
  if (existing !== undefined) writeFileSync(join(P, "media/loi.wav"), existing);
  if (rec !== undefined) writeFileSync(join(P, "data/loi-cat.json"), JSON.stringify({ voiceDuration: 1, ranges: [], loiSha256: rec }));
  if (che !== undefined) writeFileSync(join(P, "data/loi-che.json"), JSON.stringify({ sha256: che, khoang: [], hits: [] }));
  writeFileSync(join(P, "_loi-moi/loi.wav"), "MOI");
  return { P, moi: join(P, "_loi-moi/loi.wav") };
}
const sha = (s) => { const d = mkdtempSync(join(tmpdir(), "va-m5s-")); writeFileSync(join(d, "f"), s); return sha256File(join(d, "f")); };

test("m-5 chưa có loi.wav, hay loi.wav trùng bản mới → thay (không có gì mất)", () => {
  assert.equal(loiWavGuard(proj(undefined).P, proj(undefined).moi).hanh_dong, "thay");
  const a = proj("MOI");
  assert.equal(loiWavGuard(a.P, a.moi).hanh_dong, "thay");
});

test("m-5 loi.wav đúng sha công cụ ghi lần trước (loi-cat.loiSha256, hay sha sau khi che) → thay", () => {
  const a = proj("CU", { rec: sha("CU") });
  assert.equal(loiWavGuard(a.P, a.moi).hanh_dong, "thay");
  const b = proj("CU-DA-CHE", { rec: sha("CU"), che: sha("CU-DA-CHE") });
  assert.equal(loiWavGuard(b.P, b.moi).hanh_dong, "thay");
});

test("m-5 loi.wav khác sha đã ghi (sửa tay), hay dự án cũ không có sha mà bản mới khác → dung; cat_lai → thay kèm cảnh báo", () => {
  const a = proj("SUA-TAY", { rec: sha("CU") });
  const r = loiWavGuard(a.P, a.moi);
  assert.equal(r.hanh_dong, "dung"); assert.equal(r.ly_do, "sua_tay");
  const b = proj("CU-KHONG-DAU");
  assert.equal(loiWavGuard(b.P, b.moi).ly_do, "khong_co_dau");
  const c = loiWavGuard(b.P, b.moi, { catLai: true });
  assert.equal(c.hanh_dong, "thay"); assert.match(c.canh_bao, /sửa tay/);
  assert.equal(readFileSync(join(b.P, "media/loi.wav"), "utf8"), "CU-KHONG-DAU", "guard không tự ghi file");
});
