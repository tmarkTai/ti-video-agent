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
function project(work, name, c, { dung = false } = {}) {
  mkdirSync(join(work, name), { recursive: true });
  writeFileSync(join(work, name, "clip.json"), JSON.stringify(c));
  if (dung) { mkdirSync(join(work, name, "renders"), { recursive: true }); writeFileSync(join(work, name, "renders", "nhap.json"), "{}"); }
  return join(work, name, "clip.json");
}
const built = (work, name, c) => project(work, name, c, { dung: true });

test("A10 ghiDoan: ghi [{inbox,start,end,code}] vào <workDir>/_doan-da-dung.json; ghi lại thay mục cũ của mã đó, giữ mã khác", () => {
  const { workDir } = makeEnv();
  ghiDoan(workDir, clip("0912-01", [["03_LaChateau", 10, 40], ["01_IMG_4910", 0, 12]]));
  ghiDoan(workDir, clip("0912-02", [["03_LaChateau", 60, 90]]));
  ghiDoan(workDir, clip("0912-01", [["03_LaChateau", 12, 38]]));
  assert.deepEqual(docSo(workDir), [
    { inbox: "03_LaChateau", start: 12, end: 38, code: "0912-01", use: "both" },
    { inbox: "03_LaChateau", start: 60, end: 90, code: "0912-02", use: "both" },
  ]);
  assert.ok(existsSync(join(workDir, SO_FILE)) && !existsSync(join(workDir, `${SO_FILE}.lock`)));
});

test("A10 đoạn chồng lên đoạn của mã khác: từ chối (mã 3), không ghi; có ghi chú cho phép của chủ kênh thì ghi kèm cho_phep; -fb cùng mã", () => {
  const { workDir } = makeEnv();
  ghiDoan(workDir, clip("0912-01", [["03_LaChateau", 10, 40]]));
  assert.doesNotThrow(() => ghiDoan(workDir, clip("0912-01-fb", [["03_LaChateau", 10, 40]], { goc: "0912-01" }), { code: "0912-01-fb" }), "bản cắt Facebook là cùng mã");
  assert.throws(() => ghiDoan(workDir, clip("0912-03", [["03_LaChateau", 35, 50]])), (e) => e.exitCode === 3 && e.chong.length === 1 && e.chong[0].voi.code === "0912-01");
  assert.equal(docSo(workDir).length, 1, "không ghi gì");
  assert.deepEqual(chongLan(docSo(workDir), "0912-03", [{ inbox: "03_LaChateau", start: 40.02, end: 50 }]), [], "chạm mép ≤ 0,05 s không tính");
  const r = ghiDoan(workDir, clip("0912-03", [["03_LaChateau", 35, 50]]), { choPhep: "anh cho dùng lại cảnh lâu đài" });
  assert.equal(r.chong.length, 1);
  assert.equal(docSo(workDir).find((x) => x.code === "0912-03").cho_phep, "anh cho dùng lại cảnh lâu đài");
});

test("A10 napTuDuAn: nạp từ clip.json của mọi dự án (bỏ _*, gộp -fb vào mã gốc, đoạn trùng giữ một); giữ mục cũ đã có; báo chỗ chồng có sẵn", () => {
  const { workDir } = makeEnv();
  built(workDir, "0912-01", clip("0912-01", [["03_LaChateau", 10, 40]]));
  built(workDir, "0912-01-fb", clip("0912-01-fb", [["03_LaChateau", 10, 40]], { goc: "0912-01" }));
  built(workDir, "0912-01.cu", clip("0912-01", [["03_LaChateau", 10, 40]]));
  built(workDir, "0912-02", clip("0912-02", [["03_LaChateau", 30, 60]]));
  project(workDir, "_bien-kich", clip("x", [["z", 0, 1]]));
  writeFileSync(join(workDir, SO_FILE), JSON.stringify([{ inbox: "cu", start: 0, end: 5, code: "0911-09" }]));
  const r = napTuDuAn(workDir);
  assert.deepEqual(r.so.map((x) => [x.inbox, x.start, x.end, x.code]), [["03_LaChateau", 10, 40, "0912-01"], ["03_LaChateau", 30, 60, "0912-02"], ["cu", 0, 5, "0911-09"]]);
  assert.deepEqual(r.du_an, ["0912-01", "0912-01-fb", "0912-01.cu", "0912-02"]);
  assert.equal(r.chong.length, 1, "0912-01 và 0912-02 đã chồng nhau từ trước: báo một lần");
});

test("A10 CLI: --nap, --kiem (mã 3 khi chồng), --ghi, --cho-phep", () => {
  const env = makeEnv();
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a, "--config", env.configPath], { encoding: "utf8" });
  built(env.workDir, "0912-01", clip("0912-01", [["03_LaChateau", 10, 40]]));
  const n = run("--nap");
  assert.equal(n.status, 0, n.stderr);
  assert.equal(JSON.parse(n.stdout).muc, 1);
  const f = project(env.workDir, "0912-03", clip("0912-03", [["03_LaChateau", 20, 30]]));
  assert.equal(run("--kiem", f).status, 3);
  assert.equal(run("--ghi", f).status, 3);
  assert.equal(run("--ghi", f, "--cho-phep", "anh cho").status, 0);
  const g = project(env.workDir, "0912-04", clip("0912-04", [["03_LaChateau", 50, 55]]));
  assert.equal(run("--kiem", g).status, 0);
  assert.equal(run().status, 1);
  assert.equal(JSON.parse(readFileSync(join(env.workDir, SO_FILE), "utf8")).length, 2);
});

const clipU = (code, scenes, extra = {}) => ({ code, scenes: scenes.map(([inbox, start, end, use]) => ({ inbox, start, end, use })), ...extra });

test("Fix I2: chỉ chồng đoạn LỜI (audio/both cả hai phía) bị chặn; dùng lại hình (use video ở một phía) chỉ cảnh báo, không mã 3", () => {
  const { workDir } = makeEnv();
  ghiDoan(workDir, clipU("0912-01", [["01_IMG_4910", 0, 20, "both"], ["03_LaChateau", 10, 40, "video"]]));
  const r = ghiDoan(workDir, clipU("0912-03", [["01_IMG_4910", 5, 15, "video"], ["03_LaChateau", 20, 30, "both"]]));
  assert.equal(r.chong.length, 0, "không chặn");
  assert.equal(r.canh_bao.length, 2, "hai chỗ dùng lại hình được báo");
  assert.ok(r.canh_bao.every((c) => c.loai === "hinh"));
  assert.throws(() => ghiDoan(workDir, clipU("0912-04", [["01_IMG_4910", 10, 12, "audio"]])), (e) => e.exitCode === 3);
  assert.equal(docSo(workDir).find((x) => x.code === "0912-03" && x.inbox === "01_IMG_4910").use, "video");
});

test("Fix I2: --nap đánh dấu chỗ chồng lời có sẵn giữa các clip đã dựng là được phép; --ghi lại chính các mã đó không thoát 3; chồng MỚI vẫn chặn", () => {
  const env = makeEnv();
  built(env.workDir, "0911-01", clipU("0911-01", [["03_LaChateau", 145.5, 160.9, "both"], ["03_LaChateau", 51.5, 54.4, "both"]]));
  built(env.workDir, "0912-02", clipU("0912-02", [["03_LaChateau", 145.5, 166.9, "both"]]));
  built(env.workDir, "0912-01", clipU("0912-01", [["03_LaChateau", 51.65, 59.5, "both"]]));
  const n = napTuDuAn(env.workDir);
  assert.equal(n.chong.length, 2);
  const so = docSo(env.workDir);
  assert.ok(so.filter((x) => x.inbox === "03_LaChateau" && x.start === 145.5).every((x) => x.cho_phep === true && x.cho_phep_doan.length === 1));
  for (const ma of ["0911-01", "0912-02", "0912-01"]) {
    const clip = JSON.parse(readFileSync(join(env.workDir, ma, "clip.json"), "utf8"));
    assert.doesNotThrow(() => ghiDoan(env.workDir, clip), ma);
  }
  // Sửa 0912-02 (đoạn dài ra mà phần chồng vẫn trong chỗ chồng đã được phép) vẫn qua; 0912-02 dùng thêm đoạn lời của 0912-01 thì bị chặn
  assert.doesNotThrow(() => ghiDoan(env.workDir, clipU("0912-02", [["03_LaChateau", 145, 167, "both"]])));
  assert.throws(() => ghiDoan(env.workDir, clipU("0912-02", [["03_LaChateau", 145, 167, "both"], ["03_LaChateau", 55, 58, "both"]])), (e) => e.exitCode === 3 && e.chong.every((c) => c.voi.code === "0912-01"));
  // nạp lại lần nữa không mất dấu cho phép
  napTuDuAn(env.workDir);
  assert.doesNotThrow(() => ghiDoan(env.workDir, JSON.parse(readFileSync(join(env.workDir, "0911-01", "clip.json"), "utf8"))));
});

test("Fix I2 CLI --kiem: chỉ dùng lại hình → mã 0 kèm canh_bao", () => {
  const env = makeEnv();
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a, "--config", env.configPath], { encoding: "utf8" });
  ghiDoan(env.workDir, clipU("0912-01", [["01_IMG_4910", 0, 20, "both"]]));
  const f = project(env.workDir, "0912-03", clipU("0912-03", [["01_IMG_4910", 5, 15, "video"]]));
  const r = run("--kiem", f);
  assert.equal(r.status, 0, r.stdout);
  assert.equal(JSON.parse(r.stdout).canh_bao.length, 1);
});

test("Fix round 2 I2: cho phép theo ĐOẠN, không theo cặp mã — chồng A↔B đã được phép không cho A dùng đoạn lời KHÁC của B; --cho-phep chỉ phủ đúng đoạn nó nêu", () => {
  const env = makeEnv();
  built(env.workDir, "0912-01", clipU("0912-01", [["03_LaChateau", 0, 10, "both"]]));
  built(env.workDir, "0912-02", clipU("0912-02", [["03_LaChateau", 5, 15, "both"], ["03_LaChateau", 50, 60, "both"], ["03_LaChateau", 70, 80, "both"]]));
  assert.equal(napTuDuAn(env.workDir).chong.length, 1);
  const A = (...extra) => clipU("0912-01", [["03_LaChateau", 0, 10, "both"], ...extra]);
  assert.doesNotThrow(() => ghiDoan(env.workDir, A()), "chồng có sẵn vẫn qua");
  assert.throws(() => ghiDoan(env.workDir, A(["03_LaChateau", 52, 58, "both"])), (e) => e.exitCode === 3 && e.chong.length === 1 && e.chong[0].voi.start === 50, "repro: đoạn lời khác của B bị chặn");
  assert.throws(() => ghiDoan(env.workDir, clipU("0912-01", [["03_LaChateau", 0, 12, "both"]])), (e) => e.exitCode === 3, "phần chồng vượt chỗ đã được phép (5–10 → 5–12): chặn");
  ghiDoan(env.workDir, A(["03_LaChateau", 52, 58, "both"]), { choPhep: "anh cho dùng 52–58" });
  assert.doesNotThrow(() => ghiDoan(env.workDir, A(["03_LaChateau", 52, 58, "both"])), "đúng đoạn đã cho phép: ghi lại qua");
  assert.throws(() => ghiDoan(env.workDir, A(["03_LaChateau", 52, 58, "both"], ["03_LaChateau", 72, 78, "both"])), (e) => e.exitCode === 3 && e.chong.length === 1 && e.chong[0].voi.start === 70, "ghi chú cho 52–58 không phủ 72–78");
  const B = JSON.parse(readFileSync(join(env.workDir, "0912-02", "clip.json"), "utf8"));
  assert.doesNotThrow(() => ghiDoan(env.workDir, B), "B ghi lại: các chỗ chồng đã được phép ở phía B cũng có");
});

test("Fix round 2 I2: --nap chỉ đánh dấu clip ĐÃ DỰNG (renders/nhap.json hay cuoi.json); clip đang viết không được nạp; --tru <mã> loại mã đó; lượt đầu sau triển khai vẫn chặn chồng mới", () => {
  const env = makeEnv();
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a, "--config", env.configPath], { encoding: "utf8" });
  built(env.workDir, "0912-01", clipU("0912-01", [["03_LaChateau", 0, 10, "both"]]));
  const x = project(env.workDir, "0912-06", clipU("0912-06", [["03_LaChateau", 2, 8, "both"]]));   // đang viết, chưa dựng
  const n = JSON.parse(run("--nap").stdout);
  assert.deepEqual(n.du_an, ["0912-01"]);
  assert.deepEqual(n.chua_dung, ["0912-06"]);
  assert.equal(n.chong.length, 0);
  assert.equal(run("--ghi", x).status, 3, "repro: chồng mới với clip đã duyệt bị chặn");
  // clip đang viết lại (đã có renders từ lần trước): --tru loại nó khỏi lần nạp
  mkdirSync(join(env.workDir, "0912-06", "renders"), { recursive: true });
  writeFileSync(join(env.workDir, "0912-06", "renders", "cuoi.json"), "{}");
  writeFileSync(join(env.workDir, SO_FILE), "[]");
  const t = JSON.parse(run("--nap", "--tru", "0912-06").stdout);
  assert.deepEqual(t.du_an, ["0912-01"]);
  assert.equal(run("--ghi", x).status, 3);
  assert.equal(run("--nap", "--tru").status, 1, "--tru thiếu mã: sai cách dùng");
});
