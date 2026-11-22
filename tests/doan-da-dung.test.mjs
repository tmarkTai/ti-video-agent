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
    { inbox: "03_LaChateau", start: 12, end: 38, code: "2612-01", use: "both" },
    { inbox: "03_LaChateau", start: 60, end: 90, code: "2612-02", use: "both" },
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

const clipU = (code, scenes, extra = {}) => ({ code, scenes: scenes.map(([inbox, start, end, use]) => ({ inbox, start, end, use })), ...extra });

test("Fix I2: chỉ chồng đoạn LỜI (audio/both cả hai phía) bị chặn; dùng lại hình (use video ở một phía) chỉ cảnh báo, không mã 3", () => {
  const { workDir } = makeEnv();
  ghiDoan(workDir, clipU("2612-01", [["01_IMG_4910", 0, 20, "both"], ["03_LaChateau", 10, 40, "video"]]));
  const r = ghiDoan(workDir, clipU("2612-03", [["01_IMG_4910", 5, 15, "video"], ["03_LaChateau", 20, 30, "both"]]));
  assert.equal(r.chong.length, 0, "không chặn");
  assert.equal(r.canh_bao.length, 2, "hai chỗ dùng lại hình được báo");
  assert.ok(r.canh_bao.every((c) => c.loai === "hinh"));
  assert.throws(() => ghiDoan(workDir, clipU("2612-04", [["01_IMG_4910", 10, 12, "audio"]])), (e) => e.exitCode === 3);
  assert.equal(docSo(workDir).find((x) => x.code === "2612-03" && x.inbox === "01_IMG_4910").use, "video");
});

test("Fix I2: --nap đánh dấu chỗ chồng lời có sẵn giữa các clip đã dựng là được phép; --ghi lại chính các mã đó không thoát 3; chồng MỚI vẫn chặn", () => {
  const env = makeEnv();
  project(env.workDir, "2611-01", clipU("2611-01", [["03_LaChateau", 145.5, 160.9, "both"], ["03_LaChateau", 51.5, 54.4, "both"]]));
  project(env.workDir, "2612-02", clipU("2612-02", [["03_LaChateau", 145.5, 166.9, "both"]]));
  project(env.workDir, "2612-01", clipU("2612-01", [["03_LaChateau", 51.65, 59.5, "both"]]));
  const n = napTuDuAn(env.workDir);
  assert.equal(n.chong.length, 2);
  const so = docSo(env.workDir);
  assert.ok(so.filter((x) => x.inbox === "03_LaChateau" && x.start === 145.5).every((x) => x.cho_phep === true && x.cho_phep_voi.length === 1));
  for (const ma of ["2611-01", "2612-02", "2612-01"]) {
    const clip = JSON.parse(readFileSync(join(env.workDir, ma, "clip.json"), "utf8"));
    assert.doesNotThrow(() => ghiDoan(env.workDir, clip), ma);
  }
  // Sửa 2612-02 (đoạn dài ra một chút) vẫn qua vì cặp với 2611-01 đã được phép; 2612-02 dùng thêm đoạn lời của 2612-01 thì bị chặn
  assert.doesNotThrow(() => ghiDoan(env.workDir, clipU("2612-02", [["03_LaChateau", 145, 167, "both"]])));
  assert.throws(() => ghiDoan(env.workDir, clipU("2612-02", [["03_LaChateau", 145, 167, "both"], ["03_LaChateau", 55, 58, "both"]])), (e) => e.exitCode === 3 && e.chong.every((c) => c.voi.code === "2612-01"));
  // nạp lại lần nữa không mất dấu cho phép
  napTuDuAn(env.workDir);
  assert.doesNotThrow(() => ghiDoan(env.workDir, JSON.parse(readFileSync(join(env.workDir, "2611-01", "clip.json"), "utf8"))));
});

test("Fix I2 CLI --kiem: chỉ dùng lại hình → mã 0 kèm canh_bao", () => {
  const env = makeEnv();
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a, "--config", env.configPath], { encoding: "utf8" });
  ghiDoan(env.workDir, clipU("2612-01", [["01_IMG_4910", 0, 20, "both"]]));
  const f = project(env.workDir, "2612-03", clipU("2612-03", [["01_IMG_4910", 5, 15, "video"]]));
  const r = run("--kiem", f);
  assert.equal(r.status, 0, r.stdout);
  assert.equal(JSON.parse(r.stdout).canh_bao.length, 1);
});
