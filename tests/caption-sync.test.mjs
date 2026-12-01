import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkCaptionSync, parseCaptionGroups, pickSpots, offsetFor } from "../scripts/lib/caption-sync.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "caption-sync-check.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

/** wav 48 kHz mono: tiếng sine ở các khoảng `bursts` (giây), lặng chỗ còn lại, dài `total` giây. */
function makeWav(out, bursts, total) {
  const gate = bursts.map(([a, b]) => `between(t,${a},${b})`).join("+");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=300:sample_rate=48000:duration=${total}`,
    "-af", `volume=eval=frame:volume='if(${gate},1,0)'`, "-ac", "1", out]);
}
const html = (starts) => `<div>${starts.map((s, i) => `<p class="cg" data-s="${s}" data-e="${s + 0.5}">Nhóm <b>${i}</b></p>`).join("\n")}</div>`;
function project(bursts, starts, total = 12) {
  const P = mkdtempSync(join(tmpdir(), "va-cs-"));
  roots.push(P);
  mkdirSync(join(P, "media")); mkdirSync(join(P, "compositions"));
  makeWav(join(P, "media/loi.wav"), bursts, total);
  writeFileSync(join(P, "compositions/captions.html"), html(starts));
  return P;
}
const BURSTS = [[1, 3], [4, 6], [7, 9], [10, 11.5]];

test("parseCaptionGroups: lấy data-s, bỏ thẻ HTML; pickSpots: 5 điểm đầu/25%/50%/75%/cuối, ít nhóm thì bỏ trùng", () => {
  const g = parseCaptionGroups(html([1.0, 4.0, 7.0]));
  assert.deepEqual(g.map((x) => x.s), [1, 4, 7]);
  assert.equal(g[1].text, "Nhóm 1");
  const nine = Array.from({ length: 9 }, (_, i) => i);
  assert.deepEqual(pickSpots(nine), [0, 2, 4, 6, 8]);
  assert.deepEqual(pickSpots([0, 1]), [0, 1]);
  assert.deepEqual(pickSpots([]), []);
});

test("offsetFor: đo theo ĐIỂM BẮT ĐẦU tiếng (onset): đúng lúc = khớp; sớm = âm; trễ sau onset = dương; giữa tiếng liền = không đo được", () => {
  const sp = [{ start: 1, end: 3 }, { start: 4, end: 6 }, { start: 7, end: 20 }];
  const f = (t) => offsetFor(t, sp);
  assert.deepEqual([f(1.1).state, Math.round(f(1.1).offset * 100) / 100], ["khop", 0.1]);
  assert.equal(f(0.96).state, "khop");
  assert.equal(f(0.96).offset < 0, true);
  assert.deepEqual([f(1.5).state, f(1.5).offset], ["tre", 0.5], "trễ 0,5 s sau onset, dù vẫn trong tiếng");
  assert.equal(f(2.3).state, "khong_do_duoc", "giữa tiếng, xa onset: không có mốc để đo");
  assert.equal(f(2.3).offset, null);
  assert.equal(f(3.4).state, "som");
  assert.ok(Math.abs(f(3.4).offset - -0.6) < 1e-9);
  assert.ok(Math.abs(f(6.5).offset - -0.5) < 1e-9);
  assert.equal(f(21).state, "tre", "sau lời cuối");
  assert.equal(f(15).state, "khong_do_duoc");
  assert.deepEqual(offsetFor(2, []), { offset: null, state: "khong_co_tieng" });
});

test("phụ đề đúng giờ (mỗi nhóm bắt đầu ngay onset) -> ok:true; 4 đầu đoạn tiếng / 5 điểm -> coverage 0,8", async () => {
  const P = project(BURSTS, [1.05, 4.05, 4.2, 7.1, 10.1]);
  const r = await checkCaptionSync(P);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.spots.length, 5);
  assert.equal(r.coverage, 0.8);
  const m = r.spots.filter((x) => x.offset !== null);
  assert.equal(m.length, 4);
  assert.ok(m.every((x) => x.state === "khop" && Math.abs(x.offset) <= 0.25));
  assert.deepEqual(r.spots.filter((x) => x.offset === null).map((x) => [x.index, x.state]), [[2, "khong_do_duoc"]], "nhóm giữa đoạn tiếng: kiểm tay");
  assert.equal(r.maxAbsOffset <= 0.25, true);
});

test("một nhóm hiện sớm 0,6 s trong khoảng lặng trước lời -> ok:false, báo đúng độ lệch âm", async () => {
  const P = project(BURSTS, [0.4, 3.4, 6.4, 9.4]);
  const r = await checkCaptionSync(P);
  assert.equal(r.ok, false);
  const bad = r.spots.filter((x) => x.state === "som");
  assert.ok(bad.length >= 1);
  assert.ok(bad.every((x) => x.offset < -0.25));
  assert.ok(bad.some((x) => Math.abs(x.offset - -0.6) < 0.1), JSON.stringify(r.spots));
});

test("ca của reviewer: tiếng liền một mạch, mọi phụ đề trễ 0,85 s -> KHÔNG được ok", async () => {
  const P = project([[0.5, 11.5]], [1.35, 3.85, 5.85, 7.85, 9.85]); // phụ đề thật ra phải ở 0,5 / 3,0 / 5,0 / 7,0 / 9,0
  const r = await checkCaptionSync(P);
  assert.equal(r.ok, false, JSON.stringify(r.spots));
  assert.equal(r.spots[0].state, "tre", "nhóm đầu trễ 0,85 s sau onset");
  assert.ok(Math.abs(r.spots[0].offset - 0.85) < 0.08);
  assert.ok(r.coverage < 0.5);
  assert.ok(!r.spots.some((x) => x.state === "khop"));
});

test("ít nhất 50% điểm đo được thì mới có thể ok: 1/5 đo được và đúng -> ok:false; 3/5 đo được và đúng -> ok:true", async () => {
  const a = await checkCaptionSync(project([[0.5, 11.5]], [0.55, 4, 6, 8, 10]));
  assert.equal(a.coverage, 0.2);
  assert.equal(a.ok, false);
  assert.equal(a.spots.filter((x) => x.state === "khong_do_duoc").length, 4);
  const b = await checkCaptionSync(project([[0.5, 2], [3, 4.5], [6, 11.5]], [0.55, 3.05, 6.05, 8.5, 10]));
  assert.equal(b.coverage, 0.6);
  assert.equal(b.ok, true, JSON.stringify(b.spots));
  assert.equal(b.maxAbsOffset <= 0.25, true);
});

test("CLI: đúng giờ thoát 0, lệch thoát 3, thiếu file thoát 1, JSON có ok/coverage/spots", () => {
  const good = project(BURSTS, [1.05, 4.1, 7.2, 10.1]);
  const g = spawnSync(process.execPath, [SCRIPT, good], { encoding: "utf8" });
  assert.equal(g.status, 0, g.stderr);
  assert.equal(JSON.parse(g.stdout).ok, true);
  assert.equal(JSON.parse(g.stdout).coverage, 1);
  const bad = project(BURSTS, [0.2, 3.5, 6.5, 9.4]);
  const b = spawnSync(process.execPath, [SCRIPT, bad], { encoding: "utf8" });
  assert.equal(b.status, 3);
  assert.equal(JSON.parse(b.stdout).ok, false);
  assert.equal(spawnSync(process.execPath, [SCRIPT, join(bad, "khong-co")], { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" }).status, 1);
});

test("không có nhóm phụ đề nào -> lỗi (không được coi là khớp)", async () => {
  const P = project(BURSTS, []);
  await assert.rejects(checkCaptionSync(P), /phụ đề/);
});

// ---- Task 19 (A5, B3): chọn điểm theo ĐẦU ĐOẠN TIẾNG, không theo thứ tự nhóm ----
import { pickOnsetSpots } from "../scripts/lib/caption-sync.mjs";

test("A5/B3 lời nói liền (một đoạn tiếng): nhóm giữa đoạn KHÔNG bị báo trễ; chỉ đo ở đầu đoạn tiếng", async () => {
  // ca 0911-02: nhóm thứ hai bắt đầu 0,6 s sau onset nhưng vẫn giữa câu nói liền -> trước đây báo "tre 0,60" sai
  const P = project([[0.5, 6]], [0.52, 1.1, 2.5, 4, 5.5]);
  const r = await checkCaptionSync(P);
  assert.ok(!r.spots.some((x) => x.state === "tre"), JSON.stringify(r.spots));
  const measured = r.spots.filter((x) => x.offset !== null);
  assert.equal(measured.length, 1);
  assert.ok(Math.abs(measured[0].onset - 0.5) < 0.03);
  assert.equal(measured[0].index, 0);
  assert.equal(measured[0].state, "khop");
  assert.equal(r.coverage, 0.2, "chỉ một đầu đoạn tiếng: chưa đủ để coi là khớp, phải kiểm tay");
  assert.equal(r.ok, false);
});

test("A5/B3 lời liền có chỗ ngừng ≥ 0,25 s: mỗi chỗ nói lại là một điểm đo, ghép với nhóm gần nhất", async () => {
  const P = project([[0.5, 3], [3.4, 6], [6.3, 9], [9.4, 11.5]], [0.52, 1.6, 2.4, 3.45, 4.5, 6.32, 7.7, 9.6, 10.5]);
  const r = await checkCaptionSync(P);
  const m = r.spots.filter((x) => x.offset !== null);
  assert.equal(m.length, 4);
  m.forEach((x, i) => assert.ok(Math.abs(x.onset - [0.5, 3.4, 6.3, 9.4][i]) < 0.03, `onset ${x.onset}`));
  assert.deepEqual(m.map((x) => x.index), [0, 3, 5, 7]);
  assert.deepEqual(m.map((x) => x.state), ["khop", "khop", "khop", "khop"]);
  assert.equal(r.coverage, 0.8);
  assert.equal(r.ok, true, JSON.stringify(r.spots));
  assert.equal(r.spots.length, 5, "thiếu điểm đo thì thêm nhóm rải đều, đánh dấu khong_do_duoc để kiểm tay");
  assert.equal(r.spots.filter((x) => x.state === "khong_do_duoc").length, 1);
});

test("A5/B3 trễ thật ở đầu đoạn tiếng vẫn bị bắt; nhóm thuộc đoạn tiếng trước không bị ghép nhầm", () => {
  const sp = [{ start: 1, end: 3 }, { start: 4, end: 6 }, { start: 7, end: 9 }];
  const g = [{ s: 1.0 }, { s: 2.6 }, { s: 4.5 }, { s: 7.05 }].map((x, i) => ({ ...x, text: `n${i}` }));
  const spots = pickOnsetSpots(g, sp);
  assert.deepEqual(spots.map((x) => [x.onset, x.index, x.state]), [[1, 0, "khop"], [4, 2, "tre"], [7, 3, "khop"]]);
  assert.ok(Math.abs(spots[1].offset - 0.5) < 1e-9);
});

test("A5/B3 onset trước khi thẻ tiêu đề tắt không được đo (phụ đề chỉ hiện từ title.end)", async () => {
  const P = project([[1.8, 4], [4.5, 8]], [2.8, 3.5, 4.55, 6]);
  mkdirSync(join(P, "data"));
  writeFileSync(join(P, "data", "cat.json"), JSON.stringify({ title: { text: "x", start: 0 } }));
  const r = await checkCaptionSync(P);
  assert.equal(r.titleEnd, 2.8);
  assert.ok(!r.spots.some((x) => x.state === "tre"), JSON.stringify(r.spots));
  assert.deepEqual(r.spots.filter((x) => x.offset !== null).map((x) => x.index), [2]);
  const noTitle = await checkCaptionSync(P, { titleEnd: null });
  assert.equal(noTitle.spots.find((x) => x.index === 0).state, "tre", "không biết title.end: onset 1,8 so với nhóm 2,8 là trễ");
});

test("A5/B3 nhóm hiện từ trước chỗ ngừng và còn hiện qua onset: onset đó không đo được (không báo trễ nhóm sau)", () => {
  const sp = [{ start: 1, end: 3 }, { start: 3.8, end: 6 }];
  const g = [{ s: 1.0, e: 2.0, text: "a" }, { s: 2.5, e: 4.6, text: "nó sẽ đổ" }, { s: 4.62, e: 5.5, text: "lên đầu" }];
  assert.deepEqual(pickOnsetSpots(g, sp).map((x) => [x.onset, x.index, x.state]), [[1, 0, "khop"]]);
});

test("A5/B3 tiếng hít hơi nhỏ trước câu: onset lấy ở chỗ tiếng nói lên (trong 15 dB của đỉnh), không ở tiếng thở", async () => {
  const P = mkdtempSync(join(tmpdir(), "va-cs-")); roots.push(P);
  mkdirSync(join(P, "media")); mkdirSync(join(P, "compositions"));
  // thở nhỏ (≈ −18 dB so với lời, vẫn trên ngưỡng lặng −38 dBFS) 1,0–1,4 s, lời 1,4–3 s
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=300:sample_rate=48000:duration=4",
    "-af", "volume=eval=frame:volume='if(between(t,1.4,3),1,if(between(t,1.0,1.4),0.13,0))'", "-ac", "1", join(P, "media/loi.wav")]);
  writeFileSync(join(P, "compositions/captions.html"), html([1.42]));
  const r = await checkCaptionSync(P);
  const m = r.spots.filter((x) => x.offset !== null);
  assert.equal(m.length, 1, JSON.stringify(r.spots));
  assert.ok(Math.abs(m[0].onset - 1.4) < 0.04, `onset ${m[0].onset}`);
  assert.equal(m[0].state, "khop");
  assert.equal(r.ok, true);
});

test("m-3 onset bị bỏ vì nằm dưới đuôi nhóm trước được đếm ra (bo_qua), không bỏ im lặng", async () => {
  // nhóm 1 bắt đầu 3,0 (trong chỗ ngừng 3,0–3,4), data-e 3,5 > onset 3,4 -> onset 3,4 không đo được
  const P = project([[1, 3], [3.4, 6], [7, 9]], [1.0, 3.0, 7.02]);
  const r = await checkCaptionSync(P);
  assert.equal(r.bo_qua.n, 1, JSON.stringify(r.bo_qua));
  assert.ok(Math.abs(r.bo_qua.onsets[0] - 3.4) < 0.03);
  assert.deepEqual(r.spots.filter((x) => x.offset !== null).map((x) => x.index), [0, 2]);
  const sp = [{ start: 1, end: 3 }, { start: 3.8, end: 6 }];
  const g = [{ s: 1.0, e: 2.0, text: "a" }, { s: 2.5, e: 4.6, text: "b" }];
  const boQua = [];
  pickOnsetSpots(g, sp, { skipped: boQua });
  assert.deepEqual(boQua, [{ onset: 3.8, under: 1 }]);
});

/** Như makeWav nhưng có ồn nền (gió, xe) ở khoảng −30 dBFS suốt file: không chỗ nào dưới −38 dBFS. */
function makeNoisyWav(out, bursts, total) {
  const gate = bursts.map(([a, b]) => `between(t,${a},${b})`).join("+");
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=300:sample_rate=48000:duration=${total}`,
    "-f", "lavfi", "-i", `anoisesrc=d=${total}:c=pink:a=0.04:r=48000:s=7`,
    "-filter_complex", `[0:a]volume=eval=frame:volume='if(${gate},2,0)'[s];[s][1:a]amix=inputs=2:normalize=0:duration=first`, "-ac", "1", out]);
}

test("Lỗi 11: lời nền ồn (không có chỗ dưới −38 dBFS), phụ đề đúng giờ → vẫn đo được (coverage ≥ 0,5, ok), không phải coverage 0", async () => {
  const P = mkdtempSync(join(tmpdir(), "va-cs-"));
  roots.push(P);
  mkdirSync(join(P, "media")); mkdirSync(join(P, "compositions"));
  makeNoisyWav(join(P, "media/loi.wav"), BURSTS, 12);
  writeFileSync(join(P, "compositions/captions.html"), html(BURSTS.map(([a]) => a)));
  const r = await checkCaptionSync(P, { titleEnd: null });
  assert.ok(r.coverage >= 0.5, JSON.stringify(r));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.nguong_lang_db > -38, `phải ghi ngưỡng lặng đã dùng: ${r.nguong_lang_db}`);
  assert.equal(r.kiem_tay, undefined);
  // nền ồn mà một nhóm trễ 0,6 s: vẫn báo tre (ok false) và liệt kê vào kiem_tay để nghe lại (có thể là tiếng ồn trước lời)
  writeFileSync(join(P, "compositions/captions.html"), html([1, 4.6, 7, 10]));
  const tre = await checkCaptionSync(P, { titleEnd: null });
  assert.equal(tre.ok, false);
  assert.deepEqual(tre.kiem_tay?.map((x) => x.start), [4.6], JSON.stringify(tre));
  // file sạch (có lặng thật) vẫn dùng −38 như cũ
  const sach = project(BURSTS, BURSTS.map(([a]) => a));
  assert.equal((await checkCaptionSync(sach, { titleEnd: null })).nguong_lang_db, -38);
});
