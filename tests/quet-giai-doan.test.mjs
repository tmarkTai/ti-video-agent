// I-1: ba lệnh quét từ cấm một dòng (Biên kịch, Phân cảnh, Kiểm duyệt) lấy giai đoạn Điều phối giao (Sheet), không lấy
// `phase` của config.json; không giao giai đoạn → mọi nhóm giai đoạn đều áp (đóng khi thiếu).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { withSheetPhase, scanText } from "../scripts/lib/flags.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const NHOM = { tier: "A", category: "an_danh_mau", giai_doan: "an_danh", flag: 1, action: "canh_bao", patterns: ["thu nhập"] };
const CAU = "Thu nhập tháng này ổn.";

/** Lấy chương trình JS của lệnh quét trong SKILL.md (khối có scanText). */
function program(skill) {
  const md = readFileSync(join(REPO, "skills", skill, "SKILL.md"), "utf8");
  const i = md.indexOf("scanText", md.indexOf("node --input-type=module -e '"));
  const start = md.lastIndexOf("node --input-type=module -e '", i) + "node --input-type=module -e '".length;
  const end = md.indexOf("' \"REPO\"", start);
  assert.ok(start > 30 && end > start, `không thấy lệnh quét trong ${skill}`);
  return md.slice(start, end);
}

/** HOME giả: config.json có phase lo_dien (khác Sheet) và danh sách từ có nhóm an_danh. */
function fakeHome() {
  const h = mkdtempSync(join(tmpdir(), "va-i1-"));
  mkdirSync(join(h, "VideoAgent"));
  const list = join(h, "list.json");
  writeFileSync(list, JSON.stringify([NHOM]));
  writeFileSync(join(h, "VideoAgent", "config.json"), JSON.stringify({ phase: "lo_dien", bannedTerms: ["CongTyMau"], sensitiveList: list }));
  return h;
}
const run = (home, js, args) => spawnSync(process.execPath, ["--input-type=module", "-e", js, ...args], { env: { ...process.env, HOME: home }, encoding: "utf8" });

function inputs(skill, h) {
  if (skill === "ti-bien-kich") { const f = join(h, "quet.json"); writeFileSync(f, JSON.stringify({ "x title": CAU })); return [f]; }
  if (skill === "ti-phan-canh") { const f = join(h, "transcript.json"); writeFileSync(f, JSON.stringify({ segments: [{ start: 0, end: 1, text: CAU }] })); return [f]; }
  const p = join(h, "P"); mkdirSync(p); writeFileSync(join(p, "clip.json"), JSON.stringify({ title: CAU }));
  return [p, join(h, "khong-co-caption.txt")];
}

for (const skill of ["ti-bien-kich", "ti-phan-canh", "ti-kiem-duyet"]) {
  test(`I-1 ${skill}: lệnh quét dùng giai_doan Điều phối giao, không dùng config.phase`, () => {
    const h = fakeHome(), js = program(skill), base = inputs(skill, h);
    assert.equal(run(h, js, [REPO, ...base, "an_danh"]).status, 3, "Sheet an_danh, config lo_dien: phải bắt nhóm an_danh");
    assert.equal(run(h, js, [REPO, ...base, ""]).status, 3, "không giao giai đoạn: mọi nhóm áp");
    assert.equal(run(h, js, [REPO, ...base, "lo_dien"]).status, 0, "Sheet lo_dien: nhóm an_danh không áp");
    assert.notEqual(run(h, js, [REPO, ...base, "an-danh"]).status, 0, "giai đoạn sai dạng: không quét (không phải mã 0)");
    assert.match(readFileSync(join(REPO, "skills", skill, "SKILL.md"), "utf8"), /"<giai_doan>"/);
  });
}

test("I-1 withSheetPhase: Sheet thắng config; trống → bỏ phase (mọi nhóm áp); sai dạng → ném lỗi", () => {
  const cfg = { phase: "lo_dien", stageGroups: [NHOM] };
  assert.equal(scanText(CAU, withSheetPhase(cfg, "an_danh")).length, 1);
  assert.equal(scanText(CAU, withSheetPhase(cfg, "")).length, 1);
  assert.equal(scanText(CAU, withSheetPhase(cfg, undefined)).length, 1);
  assert.equal(scanText(CAU, withSheetPhase(cfg, "lo_dien")).length, 0);
  assert.throws(() => withSheetPhase(cfg, "xyz"), /giai_doan/);
  assert.equal(cfg.phase, "lo_dien", "không sửa object gốc");
});
