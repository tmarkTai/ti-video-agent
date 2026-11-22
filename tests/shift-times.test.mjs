import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { shiftCut, shiftCaptions, shiftProject } from "../scripts/lib/shift-times.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, "..", "scripts", "shift-times.mjs");
const TEMPLATE_TOOLS = join(here, "..", "template", "tools");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

const cut = () => ({
  duration: 20,
  video: [{ src: "media/a.mp4", in: 0, out: 20, at: 0 }],
  voice: { src: "media/loi.wav" }, music: null,
  punchIn: [{ start: 2, end: 3, scale: 1.2, x: 540, y: 900 }, { start: 11, end: 12, scale: 1.2, x: 540, y: 900 }],
  covers: [{ start: 3, end: 6, box: null, kind: "hinh", label: "" }, { start: 9, end: 11, box: [0, 0, 10, 10], kind: "hinh", label: "" }, { start: 7, end: 8, box: null, kind: "hinh", label: "" }, { start: 14, end: 16, box: null, kind: "hinh", label: "" }],
  stickman: [{ start: 1, end: 2, pose: "vay", side: "left" }, { start: 12, end: 14, pose: "dung_ke", side: "left" }],
  scenes: [{ start: 8, end: 9.5, bg: "nen", props: [{ name: "x", at: 0.5 }] }, { start: 15, end: 17, bg: "nen" }],
  title: { text: "t", highlight: "t", start: 0, end: 4 },
  stat: { value: 1, source: "s", start: 12.5, end: 15 },
  endcard: { start: 17 },
  captions: { day_phu_de: 692, co_chu: 76 },
});

test("xoá khoảng [8,10) (from 8, by -2): mốc sau dời -2; vắt qua mép thì co/cắt; nằm trong thì bỏ", () => {
  const { cut: c, report, dropped } = shiftCut(cut(), 8, -2);
  assert.equal(c.duration, 18);
  assert.deepEqual(c.punchIn.map((x) => [x.start, x.end]), [[2, 3], [9, 10]]);
  // covers: [3,6] giữ; [9,11] bắt đầu trong khoảng xoá -> [8,9]; [7,8] giữ (kết thúc đúng tại from); [14,16] -> [12,14]
  assert.deepEqual(c.covers.map((x) => [x.start, x.end]), [[3, 6], [8, 9], [7, 8], [12, 14]]);
  assert.deepEqual(c.stickman.map((x) => [x.start, x.end]), [[1, 2], [10, 12]]);
  // scene [8,9.5] nằm gọn trong khoảng xoá -> bỏ; [15,17] -> [13,15]
  assert.deepEqual(c.scenes.map((x) => [x.start, x.end]), [[13, 15]]);
  assert.equal(dropped.some((d) => d.field === "scenes"), true);
  assert.deepEqual([c.title.start, c.title.end], [0, 4]);
  assert.deepEqual([c.stat.start, c.stat.end], [10.5, 13]);
  assert.equal(c.endcard.start, 15);
  assert.equal(report.covers.moved >= 1, true);
});

test("video[]: đoạn vắt qua khoảng xoá được tách đôi, in/out của đoạn sau được tiến lên đúng", () => {
  const { cut: c, report } = shiftCut(cut(), 8, -2);
  assert.deepEqual(c.video, [{ src: "media/a.mp4", in: 0, out: 8, at: 0 }, { src: "media/a.mp4", in: 10, out: 20, at: 8 }]);
  assert.equal(report.video.split, 1);
  const two = { ...cut(), video: [{ src: "a", in: 0, out: 6, at: 0 }, { src: "b", in: 1, out: 7, at: 6 }, { src: "a", in: 6, out: 14, at: 12 }] };
  const r = shiftCut(two, 5, -3).cut.video;
  assert.deepEqual(r, [{ src: "a", in: 0, out: 5, at: 0 }, { src: "b", in: 3, out: 7, at: 5 }, { src: "a", in: 6, out: 14, at: 9 }]);
});

test("video[]: khoảng xoá trùm cả một đoạn thì đoạn đó bị bỏ; đoạn chỉ chạm đầu khoảng thì bị cắt đuôi", () => {
  const v = { ...cut(), duration: 12, video: [{ src: "a", in: 0, out: 4, at: 0 }, { src: "b", in: 0, out: 4, at: 4 }, { src: "c", in: 0, out: 4, at: 8 }] };
  const r = shiftCut(v, 3, -6);
  assert.deepEqual(r.cut.video, [{ src: "a", in: 0, out: 3, at: 0 }, { src: "c", in: 1, out: 4, at: 3 }]);
  assert.equal(r.cut.duration, 6);
});

test("chèn khoảng trống (by dương) tại 9: mốc từ 9 trở đi dời +1,5; mục vắt qua thì kéo dài", () => {
  const { cut: c } = shiftCut(cut(), 9, 1.5);
  assert.equal(c.duration, 21.5);
  assert.deepEqual(c.covers.map((x) => [x.start, x.end]), [[3, 6], [10.5, 12.5], [7, 8], [15.5, 17.5]]);
  assert.deepEqual(c.scenes.map((x) => [x.start, x.end]), [[8, 11], [16.5, 18.5]]);
  assert.deepEqual(c.video.map((x) => [x.at, x.in, x.out]), [[0, 0, 9], [10.5, 9, 20]]);
});

test("không đổi gì khi `from` sau mọi mốc; không động tới trường không có giờ; by = 0 hoặc from âm -> lỗi", () => {
  const c0 = cut();
  const r = shiftCut(c0, 19.9, -0.05);
  assert.deepEqual(r.cut.punchIn, c0.punchIn);
  assert.deepEqual(r.cut.voice, c0.voice);
  assert.deepEqual(r.cut.captions, c0.captions);
  assert.throws(() => shiftCut(cut(), 5, 0), /by/);
  assert.throws(() => shiftCut(cut(), -1, 1), /from/);
  assert.throws(() => shiftCut(cut(), 5, -50), /duration|dài/);
});

test("không sửa đối tượng đầu vào", () => {
  const c0 = cut();
  const snapshot = JSON.stringify(c0);
  shiftCut(c0, 8, -2);
  assert.equal(JSON.stringify(c0), snapshot);
});

test("phụ đề: từ trong khoảng xoá bị bỏ, từ sau dời; câu mất hết từ thì bỏ; chữ và mốc câu tính lại", () => {
  const w = (t, s, e) => ({ start: s, end: e, text: t, p: 0.9 });
  const data = { tu_khoa: [], segments: [
    { start: 1, end: 2, text: "a b", words: [w("a", 1, 1.4), w("b", 1.5, 2)] },
    { start: 7.5, end: 10.5, text: "c d e", words: [w("c", 7.5, 8), w("d", 8.5, 9.5), w("e", 10, 10.5)] },
    { start: 8.2, end: 9.8, text: "x y", words: [w("x", 8.2, 9), w("y", 9, 9.8)] },
    { start: 12, end: 13, text: "f", words: [w("f", 12, 13)] },
  ] };
  const { data: d } = shiftCaptions(data, 8, -2);
  assert.deepEqual(d.segments.map((s) => [s.start, s.end, s.text]), [[1, 2, "a b"], [7.5, 8.5, "c e"], [10, 11, "f"]]);
  assert.deepEqual(d.segments[1].words.map((x) => [x.text, x.start, x.end]), [["c", 7.5, 8], ["e", 8, 8.5]]);
  assert.equal(d.segments[1].words[0].p, 0.9);
});

// ---------- dự án trên đĩa ----------
function project({ stubTool } = {}) {
  const P = mkdtempSync(join(tmpdir(), "va-st-"));
  roots.push(P);
  for (const d of ["data", "media", "tools"]) mkdirSync(join(P, d));
  writeFileSync(join(P, "media/a.mp4"), "x");
  writeFileSync(join(P, "data/cat.json"), JSON.stringify({ duration: 10, video: [{ src: "media/a.mp4", in: 0, out: 10, at: 0 }], captions: { day_phu_de: 692, co_chu: 76 } }, null, 2));
  writeFileSync(join(P, "data/phu-de.json"), JSON.stringify({ tu_khoa: [], segments: [{ start: 6, end: 7, text: "z", words: [{ start: 6, end: 7, text: "z" }] }] }, null, 1));
  if (stubTool) writeFileSync(join(P, "tools/nap-cat.mjs"), stubTool);
  return P;
}
const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));

test("shiftProject: ghi cat.json + phu-de.json giữ kiểu thụt dòng, chạy kiểm bằng tools/nap-cat.mjs --kiem", async () => {
  const P = project({ stubTool: 'import {readFileSync} from "node:fs"; const c=JSON.parse(readFileSync(new URL("../data/cat.json", import.meta.url))); if(process.argv[2]!=="--kiem"||c.duration!==8) process.exit(2); console.log("Dữ liệu cắt hợp lệ.");' });
  const r = await shiftProject(P, { from: 4, by: -2 });
  assert.equal(r.validated, true);
  assert.equal(r.written, true);
  assert.equal(readJson(join(P, "data/cat.json")).duration, 8);
  assert.deepEqual(readJson(join(P, "data/phu-de.json")).segments[0].start, 4);
  assert.match(readFileSync(join(P, "data/cat.json"), "utf8"), /\n  "duration"/, "thụt 2 dấu cách như bản gốc");
  assert.match(readFileSync(join(P, "data/phu-de.json"), "utf8"), /\n "segments"/, "thụt 1 dấu cách như bản gốc");
  assert.ok(!existsSync(join(P, "data/cat.json.part")));
});

test("shiftProject: kiểm thất bại -> khôi phục nguyên trạng cả hai file, báo lỗi (exitCode 3)", async () => {
  const P = project({ stubTool: 'console.error("  - hở chỗ 5–6"); process.exit(2);' });
  const before = [readFileSync(join(P, "data/cat.json"), "utf8"), readFileSync(join(P, "data/phu-de.json"), "utf8")];
  await assert.rejects(shiftProject(P, { from: 4, by: -2 }), (e) => e.exitCode === 3 && /hở chỗ/.test(e.message));
  assert.deepEqual([readFileSync(join(P, "data/cat.json"), "utf8"), readFileSync(join(P, "data/phu-de.json"), "utf8")], before);
});

test("shiftProject: --dry-run không ghi; không có tools/nap-cat.mjs -> lỗi trước khi ghi (trừ khi validate:false)", async () => {
  const P = project({ stubTool: "process.exit(0)" });
  const before = readFileSync(join(P, "data/cat.json"), "utf8");
  const r = await shiftProject(P, { from: 4, by: -2, dryRun: true });
  assert.equal(r.written, false);
  assert.equal(readFileSync(join(P, "data/cat.json"), "utf8"), before);
  const Q = project();
  await assert.rejects(shiftProject(Q, { from: 4, by: -2 }), /nap-cat/);
  assert.equal(readJson(join(Q, "data/cat.json")).duration, 10);
  const ok = await shiftProject(Q, { from: 4, by: -2, validate: false });
  assert.equal(ok.validated, false);
  assert.equal(readJson(join(Q, "data/cat.json")).duration, 8);
});

test("CLI với công cụ nap-cat THẬT của khuôn: xoá 2 giây giữa clip, kiểm đạt", (t) => {
  const P = project();
  rmSync(join(P, "tools"), { recursive: true });
  cpSync(TEMPLATE_TOOLS, join(P, "tools"), { recursive: true });
  const sane = spawnSync(process.execPath, [join(P, "tools/nap-cat.mjs"), "--kiem"], { encoding: "utf8" });
  if (sane.status !== 0) return t.skip(`công cụ khuôn không chạy được ở đây: ${sane.stderr.split("\n")[0]}`);
  const r = spawnSync(process.execPath, [SCRIPT, P, "--from", "4", "--by", "-2"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.validated, true);
  assert.equal(j.duration.new, 8);
  assert.deepEqual(readJson(join(P, "data/cat.json")).video.map((v) => [v.in, v.out, v.at]), [[0, 4, 0], [6, 10, 4]]);
  const bad = spawnSync(process.execPath, [SCRIPT, P, "--from", "4"], { encoding: "utf8" });
  assert.equal(bad.status, 1);
});

// ---------- review vòng 3 ----------
test("from hoặc khoảng xoá vượt quá độ dài clip -> lỗi (không lặng lẽ rút ngắn duration mà không dời gì)", () => {
  assert.throws(() => shiftCut(cut(), 20, -1), /vượt|duration|dài/);
  assert.throws(() => shiftCut(cut(), 25, 2), /vượt|duration|dài/);
  assert.throws(() => shiftCut(cut(), 18, -4), /vượt|duration|dài/);
  assert.equal(shiftCut(cut(), 18, -2).cut.duration, 18);
});

test("cảnh người que bị cắt đầu: props.at tính từ đầu cảnh phải bám theo nội dung (không trôi)", () => {
  const c = cut();
  c.scenes = [{ start: 6, end: 12, bg: "nen", props: [{ name: "x", at: 1 }, { name: "y", at: 4 }, { name: "z", at: 5.5, leave: { at: 5.8 } }], figure: { pose: "vay" } }];
  // xoá [4,8): cảnh [6,12] -> [4,8]; nội dung từ 8 trở đi. y (6+4=10) -> 6 -> at 2; z (6+5.5=11.5) -> 7.5 -> at 3.5, leave 11.8 -> 7.8 -> 3.8; x (6+1=7, trong khoảng xoá) -> dính vào 4 -> at 0
  const { cut: r } = shiftCut(c, 4, -4);
  assert.deepEqual([r.scenes[0].start, r.scenes[0].end], [4, 8]);
  assert.deepEqual(r.scenes[0].props.map((p) => [p.name, p.at]), [["x", 0], ["y", 2], ["z", 3.5]]);
  assert.equal(r.scenes[0].props[2].leave.at, 3.8);
});

test("cảnh bị cắt đuôi: props nằm sau chỗ cắt bị bỏ (at phải < độ dài cảnh)", () => {
  const c = cut();
  c.scenes = [{ start: 6, end: 12, bg: "nen", props: [{ name: "a", at: 1 }, { name: "b", at: 5 }] }];
  const { cut: r } = shiftCut(c, 9, -6);
  assert.deepEqual([r.scenes[0].start, r.scenes[0].end], [6, 9]);
  assert.deepEqual(r.scenes[0].props.map((p) => p.name), ["a"]);
});

test("cảnh vắt qua điểm chèn: props sau điểm chèn dời theo, props trước giữ nguyên", () => {
  const c = cut();
  c.scenes = [{ start: 6, end: 12, bg: "nen", props: [{ name: "a", at: 1 }, { name: "b", at: 4 }] }];
  const { cut: r } = shiftCut(c, 9, 2);
  assert.deepEqual([r.scenes[0].start, r.scenes[0].end], [6, 14]);
  assert.deepEqual(r.scenes[0].props.map((p) => [p.name, p.at]), [["a", 1], ["b", 6]]);
});

// ---------- dọn dẹp: --repo cho nap-cat khi dự án là bản sao ngoài gói ----------
const REPO_ROOT = join(here, "..");

test("validator nhận repo: mặc định là thư mục gốc của gói, hoặc repo truyền vào (repoPath)", async () => {
  const P = project({ stubTool: "process.exit(0)" });
  const seen = [];
  await shiftProject(P, { from: 4, by: -2, validator: async (dir, o) => { seen.push(o.repo); return { ok: true, output: "" }; } });
  await shiftProject(P, { from: 1, by: -1, repo: "/duong/dan/repo", validator: async (dir, o) => { seen.push(o.repo); return { ok: true, output: "" }; } });
  assert.equal(seen[0], resolve(REPO_ROOT));
  assert.equal(seen[1], "/duong/dan/repo");
});

test("dự án là bản sao NGOÀI gói có cover: nap-cat --kiem của khuôn cần --repo; shift-times tự truyền --repo nên vẫn qua", (t) => {
  const P = project();
  rmSync(join(P, "tools"), { recursive: true });
  cpSync(TEMPLATE_TOOLS, join(P, "tools"), { recursive: true });
  const cat = JSON.parse(readFileSync(join(P, "data/cat.json"), "utf8"));
  cat.cover = { title: "Nồi canh|này [ngon]?", kieu: "toi", still: { src: "media/a.mp4", at: 1 } };
  writeFileSync(join(P, "data/cat.json"), JSON.stringify(cat, null, 2));
  const direct = spawnSync(process.execPath, [join(P, "tools/nap-cat.mjs"), "--kiem"], { encoding: "utf8", env: { ...process.env, VIDEO_AGENT_REPO: "" } });
  if (direct.status === 0) return t.skip("khuôn hiện tại không đòi --repo ở đây");
  assert.match(direct.stderr, /repo|từ cấm/i, "xác nhận: không có --repo thì khuôn từ chối");
  const r = spawnSync(process.execPath, [SCRIPT, P, "--from", "4", "--by", "-2"], { encoding: "utf8", env: { ...process.env, VIDEO_AGENT_REPO: "" } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).validated, true);
});

// ---- Task 19 (C1): không để lại mẩu hình < 0,1 s ở chỗ cắt ----
import { MIN_SLIVER } from "../scripts/lib/shift-times.mjs";

const base = (over) => ({ duration: 20, voice: { src: "media/loi.wav" }, music: null, endcard: { start: 18 }, ...over });
const span = (c) => [...(c.video ?? []).map((v) => [v.at, v.at + v.out - v.in]), ...(c.scenes ?? []).filter((s) => (s.bg ?? "nen") === "nen").map((s) => [s.start, s.end])].sort((a, b) => a[0] - b[0]);

test("C1: mẩu hình 0,03 s sau chỗ cắt được gộp vào cảnh liền trước (không chớp một khung), timeline vẫn liền", () => {
  assert.equal(MIN_SLIVER, 0.1);
  const c0 = base({ video: [{ src: "a", in: 0, out: 5, at: 0 }, { src: "b", in: 0, out: 15, at: 5 }] });
  const { cut: c, report } = shiftCut(c0, 5.03, -3);
  assert.deepEqual(c.video, [{ src: "a", in: 0, out: 5.03, at: 0 }, { src: "b", in: 3.03, out: 15, at: 5.03 }]);
  assert.equal(report.video.merged, 1);
  assert.ok(c.video.every((v) => v.out - v.in >= MIN_SLIVER));
});

test("C1: mẩu ở đầu timeline (không có cảnh trước) gộp vào cảnh sau; mẩu cùng nguồn liền mạch thì nối thẳng", () => {
  const c0 = base({ video: [{ src: "a", in: 0, out: 10, at: 0 }, { src: "b", in: 2, out: 12, at: 10 }] });
  const r = shiftCut(c0, 0.04, -2).cut;
  assert.deepEqual(r.video, [{ src: "a", in: 2, out: 10, at: 0 }, { src: "b", in: 2, out: 12, at: 8 }]);
  // mẩu b(0..0.05) đứng sau a; phần còn lại của b liền nguồn thì giữ nguyên nguồn, không kéo a
  const c1 = base({ video: [{ src: "a", in: 0, out: 5, at: 0 }, { src: "b", in: 0, out: 15, at: 5 }] });
  const r1 = shiftCut(c1, 10, -2).cut; // không có mẩu
  assert.deepEqual(r1.video, [{ src: "a", in: 0, out: 5, at: 0 }, { src: "b", in: 0, out: 5, at: 5 }, { src: "b", in: 7, out: 15, at: 10 }]);
});

test("C1: cảnh người que (nền nen) còn mẩu 0,03 s thì gộp vào cảnh kề; props của cảnh sau dời theo đầu cảnh mới", () => {
  const c0 = base({ video: [{ src: "a", in: 0, out: 8, at: 0 }, { src: "a", in: 12, out: 20, at: 12 }],
    scenes: [{ start: 8, end: 9.5, bg: "nen" }, { start: 9.5, end: 12, bg: "nen", props: [{ name: "vi", at: 1 }] }] });
  const { cut: c, report } = shiftCut(c0, 8.03, -1.47);
  assert.ok(span(c).every(([a, b]) => b - a >= MIN_SLIVER), JSON.stringify(span(c)));
  assert.deepEqual(c.scenes.map((s) => [s.start, s.end]), [[8, 10.53]]);
  assert.deepEqual(c.video[0], { src: "a", in: 0, out: 8, at: 0 });
  assert.equal(c.scenes[0].props[0].at, 1.03, "đồ vật vẫn hiện đúng giây tuyệt đối 9,03");
  assert.equal(report.scenes.merged, 1);
  // timeline liền: không hở, không chồng
  const s = span(c);
  for (let i = 1; i < s.length; i++) assert.ok(Math.abs(s[i][0] - s[i - 1][1]) < 1e-6, JSON.stringify(s));
});

test("C1: mẩu không có cảnh kề liền để gộp thì bị bỏ (báo dropped), mẩu cảnh bg video cũng bỏ", () => {
  const c0 = base({ video: [{ src: "a", in: 0, out: 20, at: 0 }], scenes: [{ start: 4, end: 6, bg: "video" }] });
  const { cut: c, dropped } = shiftCut(c0, 4.05, -1.93);
  assert.deepEqual(c.scenes, []);
  assert.ok(dropped.some((d) => d.field === "scenes"));
});
