import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { docAmThanh, suKien, dinhNangLuong, catFields, sidechainFilter, DEFAULTS, SIDECHAIN } from "../scripts/lib/am-thanh.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(REPO, "scripts", "am-thanh.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), "am-thanh-")); roots.push(d); return d; };
const ff = (args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
const near = (a, b, eps = 0.002) => Math.abs(a - b) <= eps;

/** Mức trung bình (dB) ở dải loa điện thoại 300 Hz–6 kHz, như lib đo. */
function band(file, ss, t) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...(ss != null ? ["-ss", String(ss), "-t", String(t)] : []), "-i", file, "-af", "highpass=f=300,lowpass=f=6000,volumedetect", "-f", "null", "-"], { encoding: "utf8" });
  return Number(/mean_volume: (-?[\d.]+)/.exec(r.stderr)[1]);
}
function probe(file) {
  return JSON.parse(execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", file], { encoding: "utf8" }));
}

// ---------- cấu hình kênh ----------
test("docAmThanh: chưa có am_thanh hay chưa có duyet → null; có thì điền mặc định", () => {
  assert.equal(docAmThanh({}), null);
  assert.equal(docAmThanh(null), null);
  assert.equal(docAmThanh({ am_thanh: { nhac: { khi_nghi_db: 3 } } }), null);
  assert.deepEqual(docAmThanh({ am_thanh: { duyet: "2026-11-24" } }), { duyet: "2026-11-24", nhac: { khi_nghi_db: 2, loc_tram_hz: 120 }, hieu_ung: { muc_db: -5 } });
  assert.deepEqual(DEFAULTS, { nhac: { khi_nghi_db: 2, loc_tram_hz: 120 }, hieu_ung: { muc_db: -5 } });
  assert.deepEqual(docAmThanh({ am_thanh: { duyet: "2026-11-24", nhac: { khi_nghi_db: 4 }, hieu_ung: { muc_db: -8 } } }).nhac, { khi_nghi_db: 4, loc_tram_hz: 120 });
  assert.equal(docAmThanh({ am_thanh: { duyet: "" } }), null);
  assert.equal(sidechainFilter(), "[m][k]sidechaincompress=threshold=0.0636:ratio=2.2:attack=20:release=450:knee=6[o]");
  assert.deepEqual(SIDECHAIN, { threshold: 0.0636, ratio: 2.2, attack: 20, release: 450, knee: 6 });
});

test("docAmThanh: giá trị ngoài khoảng hay duyet sai dạng → lỗi rõ", () => {
  const bad = [
    [{ duyet: "24/11/2026" }, /duyet/],
    [{ duyet: "2026-11-24", nhac: { khi_nghi_db: 13 } }, /khi_nghi_db/],
    [{ duyet: "2026-11-24", nhac: { khi_nghi_db: -1 } }, /khi_nghi_db/],
    [{ duyet: "2026-11-24", nhac: { loc_tram_hz: 50 } }, /loc_tram_hz/],
    [{ duyet: "2026-11-24", nhac: { loc_tram_hz: 301 } }, /loc_tram_hz/],
    [{ duyet: "2026-11-24", hieu_ung: { muc_db: 1 } }, /muc_db/],
    [{ duyet: "2026-11-24", hieu_ung: { muc_db: -21 } }, /muc_db/],
    [{ duyet: "2026-11-24", nhac: "to" }, /nhac/],
  ];
  for (const [a, re] of bad) assert.throws(() => docAmThanh({ am_thanh: a }), re, JSON.stringify(a));
});

// ---------- sự kiện hiệu ứng ----------
// mốc giống một clip mẫu D = 45,9: tiêu đề 0, cảnh người que, một đoạn cảnh quay 28,2–42,9, số liệu 28,4, thẻ kết 42,9
const CUT_MAU = {
  duration: 45.9,
  title: { text: "x", start: 0 },
  scenes: [0, 2.8, 8.62, 12.06, 14.18, 22.44, 42.9].map((start, i, a) => ({ start, end: a[i + 1] ?? 45.9 })),
  video: [{ src: "media/a.mp4", in: 6.665, out: 21.365, at: 28.2 }],
  stat: { value: 7, start: 28.4, end: 31.72 },
  endcard: { start: 42.9 },
};

test("suKien: clip mẫu ra đúng danh sách đã duyệt (lướt 0/28,2/42,9; bụp 5 cái; chuông 28,45; chuông kết 43,0)", () => {
  const ev = suKien(CUT_MAU, { dinh: { luot: 0.287 } });
  const by = (l) => ev.filter((e) => e.loai === l);
  assert.deepEqual(by("luot").map((e) => e.moc), [0, 28.2, 42.9]);
  assert.deepEqual(by("luot").map((e) => e.bat_dau), [0, 27.913, 42.613]);
  assert.deepEqual(by("bup").map((e) => e.moc), [2.8, 8.62, 12.06, 14.18, 22.44]);
  assert.deepEqual(by("bup").map((e) => e.bat_dau), [2.8, 8.62, 12.06, 14.18, 22.44]);
  assert.deepEqual(by("chuong").map((e) => [e.moc, e.bat_dau]), [[28.4, 28.45]]);
  assert.deepEqual(by("chuong_ket").map((e) => [e.moc, e.bat_dau]), [[42.9, 43]]);
  assert.equal(ev.length, 10);
  // sắp theo mốc
  assert.deepEqual(ev.map((e) => e.moc), [...ev.map((e) => e.moc)].sort((a, b) => a - b));
});

test("suKien: mép giữa hai đoạn cảnh quay liền nhau là bụp, không phải lướt; stat dạng mảng; luật thưa", () => {
  const cut = {
    duration: 20,
    video: [{ src: "a", in: 0, out: 5, at: 0 }, { src: "b", in: 0, out: 5, at: 5 }],
    scenes: [{ start: 10, end: 20 }, { start: 10.5, end: 20 }, { start: 15, end: 20 }],
    stat: [{ start: 11 }, { start: 15.5 }],
  };
  const ev = suKien(cut, { dinh: { luot: 0.1 } });
  const show = ev.map((e) => `${e.loai}@${e.moc}`);
  // không có thẻ tiêu đề → không lướt ở 0; mép 0 và 20 (ngoài (0, D)) không tính
  // 5: hai đoạn liền nhau → bụp; 10: cảnh quay → nền → lướt (bụp cùng mốc bị bỏ); 10,5: bụp cách lướt 0,5 s → bỏ
  // 11 chuông; 15: bụp cách chuông 11 → 4 s → giữ; 15,5 chuông (không bao giờ bỏ)
  assert.deepEqual(show, ["bup@5", "luot@10", "chuong@11", "bup@15", "chuong@15.5"]);
  assert.equal(ev.find((e) => e.loai === "luot").bat_dau, 9.9);
  // lướt ở mốc sát 0 không âm
  assert.equal(suKien({ duration: 5, title: { start: 0.05 } }, { dinh: { luot: 0.3 } })[0].bat_dau, 0);
  // bụp dưới 1 s sau một bụp khác (đã giữ) cũng bỏ
  assert.deepEqual(suKien({ duration: 9, scenes: [{ start: 0 }, { start: 2 }, { start: 2.5 }, { start: 3.6 }] }).map((e) => e.moc), [2, 3.6]);
});

test("catFields: chỉ các trường dùng để tính", () => {
  const f = catFields({ ...CUT_MAU, captions: { day_phu_de: 692 }, tap: 9, music: { src: "x" } });
  assert.deepEqual(Object.keys(f).sort(), ["duration", "endcard_start", "scenes_start", "stat_start", "title_start", "video"]);
  assert.deepEqual(f.scenes_start, [0, 2.8, 8.62, 12.06, 14.18, 22.44, 42.9]);
  assert.deepEqual(f.video, [[28.2, 6.665, 21.365]]);
  assert.deepEqual(f.stat_start, [28.4]);
  // đổi chữ thẻ số liệu, tên file cảnh quay, thứ tự khoá: không đổi; đổi mốc: đổi
  const g = catFields({ ...CUT_MAU, stat: { label: "khác", start: 28.4, value: 9 }, video: [{ at: 28.2, src: "media/b.mp4", out: 21.365, in: 6.665 }] });
  assert.deepEqual(g, f);
  assert.deepEqual(catFields({ ...CUT_MAU, stat: [{ start: 28.4 }] }).stat_start, [28.4]);
  assert.notDeepEqual(catFields({ ...CUT_MAU, stat: { start: 28.5 } }), f);
});

test("dinhNangLuong: giây đầu cửa sổ RMS 50 ms lớn nhất", () => {
  const d = tmp();
  const f = join(d, "w.wav");
  ff(["-f", "lavfi", "-i", "anoisesrc=d=0.6:c=white:a=0.05:r=48000", "-f", "lavfi", "-i", "anoisesrc=d=0.05:c=white:a=0.9:r=48000",
    "-filter_complex", "[1:a]adelay=400:all=1[b];[0:a][b]amix=inputs=2:normalize=0:duration=first", "-ac", "2", "-ar", "48000", f]);
  assert.ok(near(dinhNangLuong(f), 0.4, 0.006), String(dinhNangLuong(f)));
});

// ---------- dòng lệnh, chạy thật với ffmpeg ----------
/** Dự án D = 8 s: lời (tiếng ồn hồng 0–4 s rồi lặng tới 6 s), nhạc 3 s (sẽ phải lặp), bốn file hiệu ứng. */
function makeProject({ duyet = "2026-11-24", amThanh, loi, sfx = true, sfxFiles, nhacTone } = {}) {
  const root = tmp();
  const P = join(root, "du-an");
  mkdirSync(join(P, "data"), { recursive: true });
  mkdirSync(join(P, "media"), { recursive: true });
  const cut = {
    duration: 8,
    title: { text: "x", start: 0 },
    scenes: [{ start: 0, end: 3 }, { start: 3, end: 5 }, { start: 5, end: 8 }],
    video: [],
    stat: { value: 1, start: 2 },
    endcard: { start: 6 },
    voice: { src: "media/loi.wav" },
  };
  writeFileSync(join(P, "data", "cat.json"), JSON.stringify(cut, null, 2));
  const kenh = { ten_kenh: "A", ...(amThanh !== undefined ? { am_thanh: amThanh } : duyet ? { am_thanh: { duyet } } : {}) };
  writeFileSync(join(P, "data", "kenh.json"), JSON.stringify(kenh));
  const loiWav = join(P, "media", "loi.wav");
  if (loi) loi(loiWav);
  else ff(["-f", "lavfi", "-i", "anoisesrc=d=4:c=pink:a=0.25:r=48000", "-af", "apad=whole_dur=6", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", loiWav]);
  const nhac = join(root, "nhac-nguon.mp3");
  if (nhacTone) ff(["-f", "lavfi", "-i", `sine=f=${nhacTone}:d=3:r=48000`, "-ac", "2", "-c:a", "libmp3lame", "-q:a", "2", nhac]);
  else ff(["-f", "lavfi", "-i", "sine=f=80:d=3:r=48000", "-f", "lavfi", "-i", "sine=f=900:d=3:r=48000", "-filter_complex", "[0:a]volume=0.5[a];[1:a]volume=0.3[b];[a][b]amix=inputs=2:normalize=0", "-ac", "2", "-c:a", "libmp3lame", "-q:a", "2", nhac]);
  const dir = join(root, "am-thanh");
  if (sfx) {
    mkdirSync(dir);
    const files = sfxFiles ?? { luot: 0.3, bup: 0.08, chuong: 0.4, "chuong-ket": 0.5 };
    for (const [name, len] of Object.entries(files)) ff(["-f", "lavfi", "-i", `anoisesrc=d=${len}:c=white:a=0.5:r=48000`, "-af", "afade=t=out:st=0:d=" + len, "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", join(dir, `${name}.wav`)]);
  }
  return { root, P, nhac, dir, cut };
}
const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
const lastJson = (s) => JSON.parse(s.trim().split("\n").pop());
/** Vai Dựng: ghi hai khối lệnh in ra vào cat.json (sfx null = bỏ khối). */
function applyCat(P, blocks) {
  const cp = join(P, "data", "cat.json");
  const c = JSON.parse(readFileSync(cp, "utf8"));
  c.music = blocks.music;
  if (blocks.sfx) c.sfx = blocks.sfx;
  else delete c.sfx;
  writeFileSync(cp, JSON.stringify(c, null, 2));
}
const shaOf = (f) => execFileSync("shasum", ["-a", "256", f], { encoding: "utf8" }).split(" ")[0];

test("kênh chưa có am_thanh.duyet: in bo_qua, thoát 0, không ghi gì (ghi và --kiem)", () => {
  const { P, nhac, dir } = makeProject({ duyet: null });
  const r = run([P, "--nhac", nhac, "--hieu-ung-dir", dir]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lastJson(r.stdout), { bo_qua: "kenh.json chưa có am_thanh.duyet" });
  assert.ok(!existsSync(join(P, "media", "nhac.mp3")) && !existsSync(join(P, "media", "hieu-ung.wav")) && !existsSync(join(P, "data", "am-thanh.json")));
  const k = run([P, "--kiem"]);
  assert.equal(k.status, 0);
  assert.deepEqual(lastJson(k.stdout), { bo_qua: "kenh.json chưa có am_thanh.duyet" });
});

test("ghi stem nhạc + hiệu ứng, am-thanh.json, in khối music/sfx; --kiem khớp rồi lệch", () => {
  const { P, nhac, dir } = makeProject();
  const r = run([P, "--nhac", nhac, "--hieu-ung-dir", dir]);
  assert.equal(r.status, 0, r.stderr);
  const out = lastJson(r.stdout);
  assert.deepEqual(out.cat_json, { music: { src: "media/nhac.mp3", tron: true }, sfx: { src: "media/hieu-ung.wav" } });
  const m = join(P, "media", "nhac.mp3"), s = join(P, "media", "hieu-ung.wav");
  assert.ok(existsSync(m) && existsSync(s));
  assert.ok(near(Number(probe(m).format.duration), 8, 0.06), probe(m).format.duration);
  const sp = probe(s).streams[0];
  assert.equal(sp.channels, 2);
  assert.equal(Number(sp.sample_rate), 48000);
  assert.ok(near(Number(probe(s).format.duration), 8, 0.001));
  // cat.json không bị sửa
  assert.equal(JSON.parse(readFileSync(join(P, "data", "cat.json"), "utf8")).music, undefined);

  const j = JSON.parse(readFileSync(join(P, "data", "am-thanh.json"), "utf8"));
  assert.equal(j.phien_ban, 1);
  assert.equal(j.nhac.nguon, nhac);
  assert.match(j.nhac.nguonSha256, /^[0-9a-f]{64}$/);
  assert.match(j.loiSha256, /^[0-9a-f]{64}$/);
  assert.match(j.catSha256, /^[0-9a-f]{64}$/);
  assert.ok(near(j.nhac.g_db, j.nhac.V_db - 2 - j.nhac.M_db, 0.011), JSON.stringify(j.nhac));
  assert.deepEqual(j.am_thanh, { duyet: "2026-11-24" });
  assert.equal(j.hieu_ung.muc_db, -5);
  assert.deepEqual(j.hieu_ung.thieu, []);
  assert.deepEqual(Object.keys(j.hieu_ung.fileSha256).sort(), ["bup", "chuong", "chuong_ket", "luot"]);
  assert.deepEqual(j.hieu_ung.su_kien.map((e) => `${e.loai}@${e.moc}`), ["luot@0", "chuong@2", "bup@3", "bup@5", "luot@6", "chuong_ket@6"]);
  assert.ok(j.dinh_tron_dbfs <= -1, String(j.dinh_tron_dbfs));
  assert.ok(Number.isFinite(j.lufs_tron));
  assert.equal(j.nhac.ha_them_db, 0);
  assert.equal(j.hieu_ung.ha_them_db, 0);
  // chỗ không có lời (6,5–7,5 s): nhạc ở dải loa điện thoại thấp hơn lời đúng khi_nghi_db (±1)
  assert.ok(Math.abs(band(m, 6.5, 1) - (j.nhac.V_db - 2)) <= 1, `${band(m, 6.5, 1)} vs ${j.nhac.V_db - 2}`);
  // khi nói thì nhạc bị hạ thêm
  assert.ok(j.nhac.duoi_loi_khi_noi_db > 2.5, String(j.nhac.duoi_loi_khi_noi_db));
  // tiếng hiệu ứng nằm đúng chỗ: 3,0–3,08 to hơn hẳn 2,9–2,98
  assert.ok(band(s, 3, 0.08) > band(s, 2.85, 0.08) + 20);

  // chưa ghi hai khối vào cat.json → lệch
  let kk = run([P, "--kiem"]);
  assert.equal(kk.status, 3);
  assert.ok(lastJson(kk.stdout).lech.some((x) => /cat\.json: music/.test(x)) && lastJson(kk.stdout).lech.some((x) => /cat\.json: thiếu "sfx"/.test(x)), kk.stdout);
  applyCat(P, out.cat_json);
  const k = run([P, "--kiem"]);
  assert.equal(k.status, 0, k.stdout + k.stderr);
  assert.deepEqual(lastJson(k.stdout), { ok: true });

  // sửa một byte của lời → lệch
  const loi = join(P, "media", "loi.wav");
  const buf = readFileSync(loi);
  const orig = Buffer.from(buf);
  buf[buf.length - 10] ^= 0xff;
  writeFileSync(loi, buf);
  kk = run([P, "--kiem"]);
  assert.equal(kk.status, 3);
  let res = lastJson(kk.stdout);
  assert.equal(res.ok, false);
  assert.ok(res.lech.some((x) => /loi/.test(x)), JSON.stringify(res));
  writeFileSync(loi, orig);
  assert.equal(run([P, "--kiem"]).status, 0);

  // đổi mốc trong cat.json → lệch; đổi trường không dùng (tap) → không lệch
  const cp = join(P, "data", "cat.json");
  const cat = JSON.parse(readFileSync(cp, "utf8"));
  writeFileSync(cp, JSON.stringify({ ...cat, tap: 4, captions: { day_phu_de: 700 } }));
  assert.equal(run([P, "--kiem"]).status, 0);
  writeFileSync(cp, JSON.stringify({ ...cat, stat: { value: 2, label: "khác", start: 2 } }));
  assert.equal(run([P, "--kiem"]).status, 0, "đổi chữ thẻ số liệu không bắt trộn lại");
  writeFileSync(cp, JSON.stringify({ ...cat, stat: { value: 1, start: 2.5 } }));
  kk = run([P, "--kiem"]);
  assert.equal(kk.status, 3);
  assert.ok(lastJson(kk.stdout).lech.some((x) => /cat/.test(x)));
  writeFileSync(cp, JSON.stringify(cat));

  // đổi cấu hình am_thanh → lệch
  const kp = join(P, "data", "kenh.json");
  const kenh = JSON.parse(readFileSync(kp, "utf8"));
  writeFileSync(kp, JSON.stringify({ ...kenh, am_thanh: { duyet: "2026-11-24", nhac: { khi_nghi_db: 5 } } }));
  kk = run([P, "--kiem"]);
  assert.equal(kk.status, 3);
  assert.ok(lastJson(kk.stdout).lech.some((x) => /am_thanh/.test(x)));
  writeFileSync(kp, JSON.stringify(kenh));

  // một byte của file hiệu ứng, nhạc nguồn, stem nhạc bị ghi đè (vd. ai đó chạy cut-voice --music) → lệch
  for (const [f, re] of [[join(dir, "bup.wav"), /hiệu ứng bup/], [nhac, /nhạc nguồn: đã đổi/], [m, /media\/nhac\.mp3: đã đổi/]]) {
    const b0 = readFileSync(f), b1 = Buffer.from(b0);
    b1[b1.length - 100] ^= 0xff;
    writeFileSync(f, b1);
    kk = run([P, "--kiem"]);
    assert.equal(kk.status, 3, f);
    assert.ok(lastJson(kk.stdout).lech.some((x) => re.test(x)), kk.stdout);
    writeFileSync(f, b0);
  }
  assert.equal(run([P, "--kiem"]).status, 0);
  // khai music không tron → lệch
  writeFileSync(cp, JSON.stringify({ ...JSON.parse(readFileSync(cp, "utf8")), music: { src: "media/nhac.mp3", level_db: -19 } }));
  assert.equal(run([P, "--kiem"]).status, 3);
  applyCat(P, out.cat_json);
  // stem hiệu ứng mất → lệch
  rmSync(s);
  kk = run([P, "--kiem"]);
  assert.equal(kk.status, 3);
  assert.ok(lastJson(kk.stdout).lech.some((x) => /hieu-ung/.test(x)));
});

test("thiếu một file hiệu ứng → bỏ loại đó, ghi thieu và cảnh báo; không có thư mục → không có stem hiệu ứng, sfx null", () => {
  const a = makeProject({ sfxFiles: { luot: 0.3, bup: 0.08, chuong: 0.4 } });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /chuong-ket\.wav/);
  const j = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  assert.deepEqual(j.hieu_ung.thieu, ["chuong_ket"]);
  assert.ok(!j.hieu_ung.su_kien.some((e) => e.loai === "chuong_ket"));
  applyCat(a.P, lastJson(r.stdout).cat_json);
  assert.equal(run([a.P, "--kiem"]).status, 0);
  // thêm file còn thiếu → lệch
  execFileSync("cp", [join(a.dir, "chuong.wav"), join(a.dir, "chuong-ket.wav")]);
  assert.equal(run([a.P, "--kiem"]).status, 3);

  const b = makeProject({ sfx: false });
  const r2 = run([b.P, "--nhac", b.nhac]);
  assert.equal(r2.status, 0, r2.stderr);
  assert.deepEqual(lastJson(r2.stdout).cat_json, { music: { src: "media/nhac.mp3", tron: true }, sfx: null });
  assert.ok(!existsSync(join(b.P, "media", "hieu-ung.wav")));
  assert.ok(existsSync(join(b.P, "media", "nhac.mp3")));
  applyCat(b.P, lastJson(r2.stdout).cat_json);
  assert.equal(run([b.P, "--kiem"]).status, 0);
});

test("lần chạy sau không còn hiệu ứng: xoá media/hieu-ung.wav cũ; cat.json còn khối sfx → --kiem lệch", () => {
  const a = makeProject();
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  applyCat(a.P, lastJson(r.stdout).cat_json);
  assert.ok(existsSync(join(a.P, "media", "hieu-ung.wav")));
  const r2 = run([a.P, "--nhac", a.nhac]);
  assert.equal(r2.status, 0, r2.stderr);
  assert.ok(!existsSync(join(a.P, "media", "hieu-ung.wav")));
  const k = run([a.P, "--kiem"]);
  assert.equal(k.status, 3);
  assert.ok(lastJson(k.stdout).lech.some((x) => /còn khối sfx/.test(x)), k.stdout);
  applyCat(a.P, lastJson(r2.stdout).cat_json);
  assert.equal(run([a.P, "--kiem"]).status, 0);
});

test("--kiem: không đọc được nhạc nguồn hay thư mục hiệu ứng (Drive chưa đồng bộ) → thoát 4 chưa kiểm được; có lệch thật thì vẫn 3", () => {
  const a = makeProject();
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  applyCat(a.P, lastJson(r.stdout).cat_json);
  renameSync(a.nhac, `${a.nhac}.di`);
  let k = run([a.P, "--kiem"]);
  assert.equal(k.status, 4, k.stdout);
  assert.ok(lastJson(k.stdout).chua_kiem_duoc.some((x) => /nhạc nguồn/.test(x)));
  renameSync(a.nhac + ".di", a.nhac);
  renameSync(a.dir, `${a.dir}.di`);
  k = run([a.P, "--kiem"]);
  assert.equal(k.status, 4, k.stdout);
  assert.ok(lastJson(k.stdout).chua_kiem_duoc.some((x) => /thư mục hiệu ứng/.test(x)));
  const cp = join(a.P, "data", "cat.json");
  writeFileSync(cp, JSON.stringify({ ...JSON.parse(readFileSync(cp, "utf8")), duration: 7.9 }));
  assert.equal(run([a.P, "--kiem"]).status, 3);
});

test("thoát 1 (trộn thử vẫn vỡ) thì dự án y như trước: stem và am-thanh.json không đổi, không còn file .part", () => {
  const a = makeProject({ nhacTone: 700 });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const files = ["media/nhac.mp3", "media/hieu-ung.wav", "data/am-thanh.json"].map((f) => join(a.P, f));
  const before = files.map(shaOf);
  ff(["-f", "lavfi", "-i", "sine=f=1000:d=6:r=48000", "-af", "volume=7.96", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", join(a.P, "media", "loi.wav")]);
  const r2 = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r2.status, 1, r2.stdout);
  assert.match(r2.stderr, /vẫn đỉnh/);
  assert.deepEqual(files.map(shaOf), before);
  assert.deepEqual(readdirSync(join(a.P, "media")).filter((f) => /part/.test(f)), []);
  assert.deepEqual(readdirSync(join(a.P, "data")).filter((f) => /part/.test(f)), []);
});

test("lọc trầm theo loc_tram_hz: phần 80 Hz của stem ở 300 Hz thấp hơn hẳn so với ở 60 Hz", () => {
  const low = (f) => {
    const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", f, "-af", "lowpass=f=100,lowpass=f=100,volumedetect", "-f", "null", "-"], { encoding: "utf8" });
    return Number(/mean_volume: (-?[\d.]+)/.exec(r.stderr)[1]);
  };
  const res = {};
  for (const hz of [60, 300]) {
    const a = makeProject({ amThanh: { duyet: "2026-11-24", nhac: { loc_tram_hz: hz } }, sfx: false });
    const r = run([a.P, "--nhac", a.nhac]);
    assert.equal(r.status, 0, r.stderr);
    const m = join(a.P, "media", "nhac.mp3");
    res[hz] = low(m) - band(m, 6.5, 1); // trầm so với dải loa điện thoại, ở chỗ không lời
  }
  assert.ok(res[60] - res[300] >= 12, JSON.stringify(res));
});

test("hạ khi nói: ở đoạn có lời, nhạc (dải loa điện thoại) thấp hơn đoạn không lời 4–14 dB", () => {
  // lời to cỡ lời thật (−16 LUFS ≈ RMS 0,15): tiếng ồn hồng 0–4 s rồi lặng tới 6 s
  const a = makeProject({ sfx: false, loi: (f) => ff(["-f", "lavfi", "-i", "anoisesrc=d=4:c=pink:a=0.6:r=48000", "-af", "apad=whole_dur=6", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]) });
  const r = run([a.P, "--nhac", a.nhac]);
  assert.equal(r.status, 0, r.stderr);
  const m = join(a.P, "media", "nhac.mp3");
  const duck = band(m, 6.5, 1) - band(m, 1, 2.5);
  assert.ok(duck >= 4 && duck <= 14, String(duck));
});

test("--nhac là chính media/nhac.mp3 → từ chối; nhạc không có tiếng ở dải đo → lỗi nói đúng nguyên nhân", () => {
  const a = makeProject({ sfx: false });
  execFileSync("cp", [a.nhac, join(a.P, "media", "nhac.mp3")]);
  const r = run([a.P, "--nhac", join(a.P, "media", "nhac.mp3")]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /stem/);
  const b = makeProject({ sfx: false, nhacTone: 40 });
  const r2 = run([b.P, "--nhac", b.nhac]);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /dải loa điện thoại/);
  assert.ok(!existsSync(join(b.P, "data", "am-thanh.json")));
});

test("chống vỡ tiếng: hiệu ứng làm bản trộn vượt −1 dBFS → hạ stem hiệu ứng; lời tự nó quá to → thoát 1 nêu đỉnh", () => {
  // lời sine 1 kHz biên độ 0,15; nhạc thấp (khi_nghi_db 12); hiệu ứng sine 1 kHz đỉnh −1 dBFS cùng pha ở các mốc, muc_db 0 → cộng lại vượt
  const sine = (amp, d) => (f) => ff(["-f", "lavfi", "-i", `sine=f=1000:d=${d}:r=48000`, "-af", `volume=${amp * 8}`, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]);
  const a = makeProject({ amThanh: { duyet: "2026-11-24", nhac: { khi_nghi_db: 12 }, hieu_ung: { muc_db: 0 } }, loi: sine(0.15, 8), sfx: false, nhacTone: 700 });
  mkdirSync(a.dir);
  for (const n of ["luot", "bup", "chuong", "chuong-ket"]) ff(["-f", "lavfi", "-i", "sine=f=1000:d=0.08:r=48000", "-af", "volume=7.12,pan=stereo|c0=c0|c1=c0", "-ar", "48000", "-c:a", "pcm_s16le", join(a.dir, `${n}.wav`)]);
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  assert.ok(j.hieu_ung.ha_them_db > 0 && j.hieu_ung.ha_them_db <= 6, JSON.stringify(j.hieu_ung));
  assert.equal(j.hieu_ung.ha_them_db % 0.5, 0);
  assert.ok(j.dinh_tron_dbfs <= -1, String(j.dinh_tron_dbfs));

  const b = makeProject({ loi: sine(0.995, 6), sfx: false, nhacTone: 700 });
  const r2 = run([b.P, "--nhac", b.nhac]);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /dBFS/);
  assert.match(r2.stderr, /lời/);
});

test("từ chối dự án nằm trong Drive/CloudStorage; thiếu file nhạc → thoát 1", () => {
  const root = tmp();
  const P = join(root, "CloudStorage", "GoogleDrive-x", "du-an");
  mkdirSync(join(P, "data"), { recursive: true });
  writeFileSync(join(P, "data", "kenh.json"), JSON.stringify({ am_thanh: { duyet: "2026-11-24" } }));
  writeFileSync(join(P, "data", "cat.json"), JSON.stringify({ duration: 5 }));
  const r = run([P, "--nhac", join(root, "x.mp3")]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Drive|CloudStorage/);
  const a = makeProject();
  const r2 = run([a.P, "--nhac", join(a.root, "khong-co.mp3")]);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /nhạc/);
  const r3 = run([a.P]);
  assert.equal(r3.status, 1);
});

test("chống vỡ tiếng: hiệu ứng hạ trước (tới 6 dB), còn vượt thì hạ nhạc (bội 0,5, tối đa 3 dB)", () => {
  // lời sine 1 kHz biên độ 0,7 suốt clip; nhạc 700 Hz đặt ngang lời (khi_nghi_db 0); hiệu ứng rất nhỏ (muc_db −20) nên hạ nó không đủ
  const a = makeProject({
    amThanh: { duyet: "2026-11-24", nhac: { khi_nghi_db: 0 }, hieu_ung: { muc_db: -20 } }, nhacTone: 700,
    loi: (f) => ff(["-f", "lavfi", "-i", "sine=f=1000:d=8:r=48000", "-af", "volume=5.6", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]),
  });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  assert.equal(j.hieu_ung.ha_them_db, 6, JSON.stringify(j.hieu_ung));
  assert.ok(j.nhac.ha_them_db > 0 && j.nhac.ha_them_db <= 3, JSON.stringify(j.nhac));
  assert.equal(j.nhac.ha_them_db % 0.5, 0);
  assert.ok(j.dinh_tron_dbfs <= -1);
});

test("--kiem-index: sau nap-cat, index.html phải phát nhạc ở 0 dB và có track hiệu ứng khi cat.json có sfx", () => {
  const a = makeProject();
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  applyCat(a.P, lastJson(r.stdout).cat_json);
  const auto = (v) => `{"version":1,"lanes":[{"target":"volume","points":[{"t":0,"v":0},{"t":0.5,"v":${v}},{"t":6.5,"v":${v}},{"t":8,"v":0}]}]}`;
  const nhacTag = (v) => `<audio\n  id="nhac"\n  src="media/nhac.mp3"\n  data-track-index="11"\n  data-automation='${auto(v)}'\n></audio>`;
  const sfxTag = `<audio\n  id="hieu-ung"\n  src="media/hieu-ung.wav"\n  data-track-index="12"\n  data-volume="1"\n></audio>`;
  const idx = join(a.P, "index.html");
  const kiem = (html) => { writeFileSync(idx, `<div id="root">${html}</div>`); return run([a.P, "--kiem-index"]); };
  let k = kiem(nhacTag(1) + sfxTag);
  assert.equal(k.status, 0, k.stdout);
  // công cụ cũ: nhạc ở −19 dB (0,112), không có hiệu ứng
  k = kiem(nhacTag(0.112));
  assert.equal(k.status, 3);
  const lech = lastJson(k.stdout).lech;
  assert.ok(lech.some((x) => /0\.112/.test(x)) && lech.some((x) => /hieu-ung/.test(x)), k.stdout);
  // cat.json không có sfx mà index còn track hiệu ứng
  applyCat(a.P, { music: { src: "media/nhac.mp3", tron: true }, sfx: null });
  assert.equal(kiem(nhacTag(1) + sfxTag).status, 3);
  assert.equal(kiem(nhacTag(1)).status, 0);
  // kênh chưa duyệt → bỏ qua
  writeFileSync(join(a.P, "data", "kenh.json"), "{}");
  k = kiem("");
  assert.equal(k.status, 0);
  assert.ok(lastJson(k.stdout).bo_qua);
});

test("--kiem-tieng: bản xuất có hiệu ứng → ok; bản xuất không có hiệu ứng → thoát 3, thiếu cả lướt ở giây 0 và chuông", () => {
  const a = makeProject();
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const mix = (withSfx, out) => ff(["-i", join(a.P, "media", "loi.wav"), "-i", join(a.P, "media", "nhac.mp3"), ...(withSfx ? ["-i", join(a.P, "media", "hieu-ung.wav")] : []),
    "-filter_complex", `[0:a]pan=stereo|c0=c0|c1=c0,apad,atrim=0:8[v];[1:a]afade=t=in:d=0.5,afade=t=out:st=6.5:d=1.5[m];[v][m]${withSfx ? "[2:a]" : ""}amix=inputs=${withSfx ? 3 : 2}:normalize=0:duration=first`,
    "-c:a", "aac", "-b:a", "192k", out]);
  const co = join(a.root, "co.m4a"), khong = join(a.root, "khong.m4a");
  mix(true, co);
  mix(false, khong);
  let k = run([a.P, "--kiem-tieng", co]);
  assert.equal(k.status, 0, k.stdout);
  assert.equal(lastJson(k.stdout).su_kien.length, 6);
  k = run([a.P, "--kiem-tieng", khong]);
  assert.equal(k.status, 3, k.stdout);
  assert.deepEqual(lastJson(k.stdout).thieu, ["luot@0", "chuong@2", "luot@6"]);
});
