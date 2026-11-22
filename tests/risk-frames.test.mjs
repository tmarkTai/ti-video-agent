import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { extractRiskFrames, boundariesFromRanges, isDrivePath, MAX_PER_SHEET, MIN_TILE_WIDTH } from "../scripts/lib/risk-frames.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "risk-frames.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
function tmp() { const d = mkdtempSync(join(tmpdir(), "va-rf-")); roots.push(d); return d; }
let video;
function vid() {
  if (!video) {
    video = join(tmp(), "p.mp4");
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=duration=6:size=360x640:rate=10", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "ultrafast", video]);
  }
  return video;
}
const dims = (f) => execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f], { encoding: "utf8" }).trim().split(",").map(Number);

test("hằng số: tối đa 6 ô một tờ, ô rộng tối thiểu 540 px", () => {
  assert.equal(MAX_PER_SHEET, 6);
  assert.equal(MIN_TILE_WIDTH, 540);
});

test("boundariesFromRanges: lấy hai mép mỗi khoảng, nhận cả số trần, bỏ trùng, sắp xếp", () => {
  assert.deepEqual(boundariesFromRanges([{ start: 2, end: 3.5 }, { start: 3.5, end: 5 }, 9]), [2, 3.5, 5, 9]);
  assert.deepEqual(boundariesFromRanges(undefined), []);
  assert.throws(() => boundariesFromRanges([{ start: "a" }]), /Mép/);
});

test("isDrivePath: chặn CloudStorage, Google Drive, My Drive, Drive của tôi", () => {
  for (const p of ["/Users/x/Library/CloudStorage/GoogleDrive-a@b/Drive của tôi/z", "/Volumes/Google Drive/z", "/x/My Drive/y"]) assert.equal(isDrivePath(p), true, p);
  assert.equal(isDrivePath("/Users/x/VideoAgent/work/_phan-canh/a"), false);
});

test("2 khung/giây: 12 khung -> 2 tờ (6 + 6), ô rộng 540, bảng chỉ mục ánh xạ ô -> giây", async () => {
  const out = join(tmp(), "ra");
  const r = await extractRiskFrames({ video: vid(), out });
  assert.equal(r.frames, 12);
  assert.equal(r.sheets.length, 2);
  const idx = JSON.parse(readFileSync(join(out, "index.json"), "utf8"));
  assert.equal(idx.tile.width, 540);
  assert.equal(idx.fps, 2);
  const [w, h] = dims(join(out, idx.sheets[0].file));
  assert.equal(w, 540 * 3);
  assert.equal(h, idx.tile.height * 2);
  assert.ok(idx.tile.height >= 960 - 2);
  assert.equal(idx.sheets[0].tiles.length, 6);
  assert.deepEqual(idx.sheets[0].tiles.map((t) => t.t), [0, 0.5, 1, 1.5, 2, 2.5]);
  assert.equal(idx.sheets[1].tiles[0].t, 3);
  assert.ok(idx.sheets.every((s) => s.kind === "tong"));
  assert.ok(existsSync(join(out, idx.sheets[0].tiles[0].frame)));
});

test("--ranges: thêm khung 10/giây trong 2 giây quanh mỗi mép (±1 s), tờ riêng kind mep, thời điểm đúng", async () => {
  const out = join(tmp(), "ra");
  const r = await extractRiskFrames({ video: vid(), out, ranges: [{ start: 2, end: 3.5 }] });
  const mep = r.sheets.filter((s) => s.kind === "mep");
  assert.deepEqual([...new Set(mep.map((s) => s.boundary))], [2, 3.5]);
  const b2 = mep.filter((s) => s.boundary === 2);
  const ts = b2.flatMap((s) => s.tiles.map((t) => t.t));
  assert.ok(ts.length >= 20 && ts.length <= 21, `mỗi mép ~20 khung (±1 s ở 10 khung/giây), nhận ${ts.length}`);
  assert.ok(Math.abs(ts[0] - 1) < 1e-9, "bắt đầu 1 s trước mép");
  assert.ok(Math.abs(ts[1] - 1.1) < 1e-9);
  assert.ok(Math.abs(ts.at(-1) - 3) < 0.11, "kết thúc 1 s sau mép");
  assert.equal(b2.length, 4, "20 khung / 6 ô = 4 tờ");
  assert.ok(mep.every((s) => s.tiles.length <= 6));
});

test("mép sát đầu/cuối video: cửa sổ bị kẹp trong [0, độ dài]", async () => {
  const out = join(tmp(), "ra");
  const r = await extractRiskFrames({ video: vid(), out, ranges: [{ start: 0, end: 6 }] });
  const ts = r.sheets.filter((s) => s.kind === "mep").flatMap((s) => s.tiles.map((t) => t.t));
  assert.ok(Math.min(...ts) >= 0 && Math.max(...ts) <= 6.0001);
});

test("chạy lại: dọn đúng các mục của script (có file đánh dấu .risk-frames), không đụng file khác trong --out", async () => {
  const root = tmp();
  const out = join(root, "ra");
  writeFileSync(join(root, "ben-ngoai.txt"), "giữ");
  await extractRiskFrames({ video: vid(), out });
  assert.ok(existsSync(join(out, ".risk-frames")), "có file đánh dấu");
  writeFileSync(join(out, "cua-toi.txt"), "giữ");
  await extractRiskFrames({ video: vid(), out, fps: 1 });
  assert.deepEqual(readdirSync(root).sort(), ["ben-ngoai.txt", "ra"]);
  assert.equal(readFileSync(join(out, "cua-toi.txt"), "utf8"), "giữ");
  assert.equal(JSON.parse(readFileSync(join(out, "index.json"), "utf8")).fps, 1);
});

test("--out là thư mục có sẵn không do script tạo (không có .risk-frames, không rỗng) -> từ chối, không xoá gì", async () => {
  const root = tmp();
  const out = join(root, "tai-lieu");
  mkdirSync(join(out, "khung"), { recursive: true });
  mkdirSync(join(out, "to"), { recursive: true });
  writeFileSync(join(out, "khung", "quan-trong.txt"), "đừng xoá");
  writeFileSync(join(out, "index.json"), "của người dùng");
  await assert.rejects(extractRiskFrames({ video: vid(), out }), /không do risk-frames/);
  assert.equal(readFileSync(join(out, "khung", "quan-trong.txt"), "utf8"), "đừng xoá");
  assert.equal(readFileSync(join(out, "index.json"), "utf8"), "của người dùng");
  assert.ok(!existsSync(join(out, ".risk-frames")));
  const empty = join(root, "rong");
  mkdirSync(empty);
  await extractRiskFrames({ video: vid(), out: empty });
  assert.ok(existsSync(join(empty, "index.json")));
});

test("từ chối --out trong Drive/CloudStorage (kể cả qua symlink), --tile-width < 540, fps xấu, video không có", async () => {
  const root = tmp();
  const drive = join(root, "CloudStorage", "GoogleDrive-x");
  mkdirSync(drive, { recursive: true });
  await assert.rejects(extractRiskFrames({ video: vid(), out: join(drive, "ra") }), /Drive|CloudStorage/);
  assert.ok(!existsSync(join(drive, "ra")));
  symlinkSync(drive, join(root, "lien-ket"));
  await assert.rejects(extractRiskFrames({ video: vid(), out: join(root, "lien-ket", "ra") }), /Drive|CloudStorage/);
  await assert.rejects(extractRiskFrames({ video: vid(), out: join(root, "ra"), tileWidth: 360 }), /540/);
  await assert.rejects(extractRiskFrames({ video: vid(), out: join(root, "ra"), fps: 0 }), /fps/);
  await assert.rejects(extractRiskFrames({ video: join(root, "khong-co.mp4"), out: join(root, "ra") }), /Không thấy/);
});

test("CLI: in JSON, thoát 0; --out trong CloudStorage thoát 1; thiếu --out thoát 1", () => {
  const root = tmp();
  const out = join(root, "ra");
  const r = spawnSync(process.execPath, [SCRIPT, vid(), "--out", out, "--fps", "1", "--ranges", JSON.stringify([{ start: 2, end: 3 }])], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.out, out);
  assert.ok(existsSync(j.index));
  const bad = spawnSync(process.execPath, [SCRIPT, vid(), "--out", join(root, "CloudStorage", "x")], { encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.equal(spawnSync(process.execPath, [SCRIPT, vid()], { encoding: "utf8" }).status, 1);
});

// ---- Task 19 (A16, B15): gộp mép gần nhau, bỏ khung trùng, --grid cho tờ tổng ----
test("A16: hai mép cách nhau < 1 s gộp thành một nhóm tờ (một cửa sổ từ mép đầu − 1 s tới mép cuối + 1 s), không khung trùng", async () => {
  const out = join(tmp(), "ra");
  const r = await extractRiskFrames({ video: vid(), out, ranges: [{ start: 2, end: 2.6 }] });
  const mep = r.sheets.filter((s) => s.kind === "mep");
  assert.deepEqual([...new Set(mep.map((s) => s.boundary))], [2], "một nhóm, gắn mép đầu");
  assert.ok(mep.every((s) => JSON.stringify(s.boundaries) === "[2,2.6]"));
  const ts = mep.flatMap((s) => s.tiles.map((t) => t.t));
  assert.equal(new Set(ts).size, ts.length, "không khung trùng");
  assert.ok(Math.abs(ts[0] - 1) < 1e-9 && Math.abs(ts.at(-1) - 3.5) < 0.11, `${ts[0]}…${ts.at(-1)}`);
  assert.ok(ts.length <= 27, `nhận ${ts.length} khung (hai cửa sổ riêng sẽ là 40)`);
});

test("A16: hai mép cách nhau 1–2 s vẫn hai nhóm, nhưng phần cửa sổ chồng nhau chỉ lấy một lần", async () => {
  const out = join(tmp(), "ra");
  const r = await extractRiskFrames({ video: vid(), out, ranges: [{ start: 2, end: 3.5 }] });
  const ts = r.sheets.filter((s) => s.kind === "mep").flatMap((s) => s.tiles.map((t) => Math.round(t.t * 10)));
  assert.equal(new Set(ts).size, ts.length, "không khung trùng giữa hai nhóm");
  assert.ok(ts.length <= 36, `nhận ${ts.length}`);
});

test("B15 --grid 4x3: tờ tổng 12 ô (4 cột × 3 hàng); tờ quanh mép vẫn 3×2; mặc định giữ 3×2", async () => {
  const out = join(tmp(), "ra");
  const r = await extractRiskFrames({ video: vid(), out, grid: "4x3", ranges: [3] });
  const tong = r.sheets.filter((s) => s.kind === "tong");
  assert.equal(tong.length, 1);
  assert.equal(tong[0].tiles.length, 12);
  const idx = JSON.parse(readFileSync(join(out, "index.json"), "utf8"));
  const [w, h] = dims(join(out, tong[0].file));
  assert.equal(w, 540 * 4);
  assert.equal(h, idx.tile.height * 3);
  assert.deepEqual([idx.tile.cols, idx.tile.rows], [4, 3]);
  assert.deepEqual([idx.mepTile.cols, idx.mepTile.rows], [3, 2]);
  assert.ok(r.sheets.filter((s) => s.kind === "mep").every((s) => s.tiles.length <= 6));
  await assert.rejects(extractRiskFrames({ video: vid(), out: join(tmp(), "x"), grid: "5x5" }), /grid/);
  const c = spawnSync(process.execPath, [SCRIPT, vid(), "--out", join(tmp(), "c"), "--grid", "4x3"], { encoding: "utf8" });
  assert.equal(c.status, 0, c.stderr);
  assert.equal(JSON.parse(c.stdout).sheets.length, 1);
});
