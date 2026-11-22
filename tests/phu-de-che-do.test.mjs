// I-2: dự án đã dựng giữ công cụ và giờ phụ đề khi dựng lại, trừ khi (a) lời vừa cắt lại, (b) ghi chú Sửa chạm phụ đề,
// (c) dự án chưa có phụ đề. Dấu `data/phu-de-nguon.json` ghi cái gì đã làm ra phụ đề; dự án cũ không có dấu = cũ, giữ.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { captionMode, writeCaptionMark, writeLegacyCaptionMark } from "../scripts/lib/phu-de-che-do.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "phu-de-che-do.mjs");
const RANGES = [{ scene: 0, inbox: "a", use: "both", in: 0, out: 10, at: 0 }];
function proj({ built = true, captions = true, ranges = RANGES } = {}) {
  const P = mkdtempSync(join(tmpdir(), "va-i2-"));
  for (const d of ["data", "compositions", "renders"]) mkdirSync(join(P, d));
  writeFileSync(join(P, "data/loi-cat.json"), JSON.stringify({ voiceDuration: 10, ranges }));
  writeFileSync(join(P, "data/phu-de.json"), JSON.stringify({ tu_khoa: [], segments: [{ start: 0, end: 1, text: "a b" }] }));
  writeFileSync(join(P, "compositions/captions.html"), captions ? '<!-- PHU-DE:BAT-DAU --><p class="cg" data-s="0.19">a b</p><!-- PHU-DE:KET-THUC -->' : "<!-- PHU-DE:BAT-DAU --><!-- PHU-DE:KET-THUC -->");
  if (built) writeFileSync(join(P, "renders/nhap.json"), "{}");
  return P;
}
const setRanges = (P, r) => writeFileSync(join(P, "data/loi-cat.json"), JSON.stringify({ voiceDuration: 10, ranges: r }));

test("I-2 dự án cũ đã dựng, không dấu: dựng lại không đổi gì → giu (không chép công cụ mới, không đặt lại giờ)", () => {
  const P = proj();
  writeLegacyCaptionMark(P);
  const m = captionMode(P);
  assert.equal(m.che_do, "giu"); assert.equal(m.cong_cu, "cu");
});

test("I-2 không có dấu nào (chưa qua lệnh lời mới) → coi là cũ, giữ", () => {
  assert.equal(captionMode(proj()).che_do, "giu");
});

test("I-2 (a) lời cắt lại sau lúc làm phụ đề → moi; (b) Sửa chạm phụ đề → moi; (c) chưa có phụ đề hay chưa dựng → moi", () => {
  const P = proj(); writeLegacyCaptionMark(P);
  setRanges(P, [{ ...RANGES[0], out: 9 }]);
  assert.deepEqual([captionMode(P).che_do, captionMode(P).ly_do], ["moi", "loi_cat_lai"]);
  const Q = proj(); writeLegacyCaptionMark(Q);
  assert.equal(captionMode(Q, { suaPhuDe: true }).ly_do, "sua_phu_de");
  assert.equal(captionMode(proj({ captions: false })).ly_do, "chua_co_phu_de");
  assert.equal(captionMode(proj({ built: false })).ly_do, "chua_dung");
});

test("I-2 phụ đề (chữ) đổi sau lúc làm ra mà lời không đổi (che chữ, sửa tay) → nap_lai: nạp lại bằng công cụ của dự án, không --gap", () => {
  const P = proj(); writeLegacyCaptionMark(P);
  writeFileSync(join(P, "data/phu-de.json"), JSON.stringify({ tu_khoa: [], segments: [{ start: 0, end: 1, text: "a ***" }] }));
  const m = captionMode(P);
  assert.equal(m.che_do, "nap_lai"); assert.equal(m.cong_cu, "cu"); assert.equal(m.gap, null);
});

test("I-2 dấu mới (công cụ mới đã làm phụ đề) → dựng lại không đổi gì vẫn giu, cong_cu moi", () => {
  const P = proj();
  writeCaptionMark(P, { gap: 0.35 });
  const mark = JSON.parse(readFileSync(join(P, "data/phu-de-nguon.json"), "utf8"));
  assert.equal(mark.congCu, "nap-phu-de"); assert.equal(mark.gap, 0.35); assert.equal(mark.dtw, true);
  assert.deepEqual([captionMode(P).che_do, captionMode(P).cong_cu], ["giu", "moi"]);
});

test("I-2 writeLegacyCaptionMark không ghi đè dấu có sẵn và không ghi khi chưa dựng hay chưa có phụ đề", () => {
  const P = proj(); writeCaptionMark(P, { gap: 0.35 });
  writeLegacyCaptionMark(P);
  assert.equal(JSON.parse(readFileSync(join(P, "data/phu-de-nguon.json"), "utf8")).congCu, "nap-phu-de");
  const Q = proj({ built: false }); writeLegacyCaptionMark(Q);
  assert.equal(existsSync(join(Q, "data/phu-de-nguon.json")), false);
});

test("I-2 CLI: in {che_do, ly_do, cong_cu}; --ghi --gap ghi dấu; --sua-phu-de → moi", () => {
  const P = proj();
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, P, ...a], { encoding: "utf8" });
  assert.equal(JSON.parse(run().stdout).che_do, "giu");
  assert.equal(JSON.parse(run("--sua-phu-de").stdout).che_do, "moi");
  assert.equal(run("--ghi", "--gap", "0.35").status, 0);
  assert.equal(JSON.parse(readFileSync(join(P, "data/phu-de-nguon.json"), "utf8")).gap, 0.35);
});
