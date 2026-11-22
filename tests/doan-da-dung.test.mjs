import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { makeEnv } from "./helpers.mjs";
import { ghiDoan, chongLan, docSo, napTuDuAn, SO_FILE } from "../scripts/lib/doan-da-dung.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "doan-da-dung.mjs");
const clip = (code, scenes, extra = {}) => ({ code, scenes: scenes.map(([inbox, start, end]) => ({ inbox, start, end, use: "both" })), ...extra });
function project(work, name, c) { mkdirSync(join(work, name), { recursive: true }); writeFileSync(join(work, name, "clip.json"), JSON.stringify(c)); return join(work, name, "clip.json"); }

test("A10 ghiDoan: ghi [{inbox,start,end,code}] vào <workDir>/_doan-da-dung.json; ghi lại thay mục cũ của mã đó, giữ mã khác", () => {
  const { workDir } = makeEnv();
  ghiDoan(workDir, clip("2612-01", [["03_LaChateau", 10, 40], ["01_IMG_4910", 0, 12]]));
  ghiDoan(workDir, clip("2612-02", [["03_LaChateau", 60, 90]]));
  ghiDoan(workDir, clip("2612-01", [["03_LaChateau", 12, 38]]));
  assert.deepEqual(docSo(workDir), [
    { inbox: "03_LaChateau", start: 12, end: 38, code: "2612-01" },
    { inbox: "03_LaChateau", start: 60, end: 90, code: "2612-02" },
  ]);
  assert.ok(existsSync(join(workDir, SO_FILE)) && !existsSync(join(workDir, `${SO_FILE}.lock`)));
});

test("A10 đoạn chồng lên đoạn của mã khác: từ chối (mã 3), không ghi; có ghi chú cho phép của chủ kênh thì ghi kèm cho_phep; -fb cùng mã", () => {
  const { workDir } = makeEnv();
  ghiDoan(workDir, clip("2612-01", [["03_LaChateau", 10, 40]]));
  assert.doesNotThrow(() => ghiDoan(workDir, clip("2612-01-fb", [["03_LaChateau", 10, 40]], { goc: "2612-01" }), { code: "2612-01-fb" }), "bản cắt Facebook là cùng mã");
  assert.throws(() => ghiDoan(workDir, clip("2612-03", [["03_LaChateau", 35, 50]])), (e) => e.exitCode === 3 && e.chong.length === 1 && e.chong[0].voi.code === "2612-01");
  assert.equal(docSo(workDir).length, 1, "không ghi gì");
  assert.deepEqual(chongLan(docSo(workDir), "2612-03", [{ inbox: "03_LaChateau", start: 40.02, end: 50 }]), [], "chạm mép ≤ 0,05 s không tính");
  const r = ghiDoan(workDir, clip("2612-03", [["03_LaChateau", 35, 50]]), { choPhep: "anh cho dùng lại cảnh lâu đài" });
  assert.equal(r.chong.length, 1);
  assert.equal(docSo(workDir).find((x) => x.code === "2612-03").cho_phep, "anh cho dùng lại cảnh lâu đài");
});

test("A10 napTuDuAn: nạp từ clip.json của mọi dự án (bỏ _*, gộp -fb vào mã gốc, đoạn trùng giữ một); giữ mục cũ đã có; báo chỗ chồng có sẵn", () => {
  const { workDir } = makeEnv();
  project(workDir, "2612-01", clip("2612-01", [["03_LaChateau", 10, 40]]));
  project(workDir, "2612-01-fb", clip("2612-01-fb", [["03_LaChateau", 10, 40]], { goc: "2612-01" }));
  project(workDir, "2612-01.cu", clip("2612-01", [["03_LaChateau", 10, 40]]));
  project(workDir, "2612-02", clip("2612-02", [["03_LaChateau", 30, 60]]));
  project(workDir, "_bien-kich", clip("x", [["z", 0, 1]]));
  writeFileSync(join(workDir, SO_FILE), JSON.stringify([{ inbox: "cu", start: 0, end: 5, code: "2611-09" }]));
  const r = napTuDuAn(workDir);
  assert.deepEqual(r.so.map((x) => [x.inbox, x.start, x.end, x.code]), [["03_LaChateau", 10, 40, "2612-01"], ["03_LaChateau", 30, 60, "2612-02"], ["cu", 0, 5, "2611-09"]]);
  assert.deepEqual(r.du_an, ["2612-01", "2612-01-fb", "2612-01.cu", "2612-02"]);
  assert.equal(r.chong.length, 1, "2612-01 và 2612-02 đã chồng nhau từ trước: báo một lần");
});

test("A10 CLI: --nap, --kiem (mã 3 khi chồng), --ghi, --cho-phep", () => {
  const env = makeEnv();
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a, "--config", env.configPath], { encoding: "utf8" });
  project(env.workDir, "2612-01", clip("2612-01", [["03_LaChateau", 10, 40]]));
  const n = run("--nap");
  assert.equal(n.status, 0, n.stderr);
  assert.equal(JSON.parse(n.stdout).muc, 1);
  const f = project(env.workDir, "2612-03", clip("2612-03", [["03_LaChateau", 20, 30]]));
  assert.equal(run("--kiem", f).status, 3);
  assert.equal(run("--ghi", f).status, 3);
  assert.equal(run("--ghi", f, "--cho-phep", "anh cho").status, 0);
  const g = project(env.workDir, "2612-04", clip("2612-04", [["03_LaChateau", 50, 55]]));
  assert.equal(run("--kiem", g).status, 0);
  assert.equal(run().status, 1);
  assert.equal(JSON.parse(readFileSync(join(env.workDir, SO_FILE), "utf8")).length, 2);
});
