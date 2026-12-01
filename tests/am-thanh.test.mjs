import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as lib from "../scripts/lib/am-thanh.mjs";
import { docAmThanh, suKien, dinhNangLuong, catFields, sidechainFilter, heSoCan, duongBao, nenDanhDinh, measureMix, thongBaoVo, ghiAmThanh, DEFAULTS, SIDECHAIN, LIMITER, SAMPLE_RATE, FF_TIMEOUT } from "../scripts/lib/am-thanh.mjs";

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

test("suKien: clip mẫu ra đúng danh sách đã duyệt (lướt 0/28,2/42,9; bụp 4 cái cách nhau ≥ 2,5 s; chuông 28,45; chuông kết 43,0)", () => {
  const ev = suKien(CUT_MAU, { dinh: { luot: 0.287 } });
  const by = (l) => ev.filter((e) => e.loai === l);
  assert.deepEqual(by("luot").map((e) => e.moc), [0, 28.2, 42.9]);
  assert.deepEqual(by("luot").map((e) => e.bat_dau), [0, 27.913, 42.613]);
  // luật bụp của kênh: 14,18 cách bụp 12,06 chưa tới 2,5 s → bỏ
  assert.deepEqual(by("bup").map((e) => e.moc), [2.8, 8.62, 12.06, 22.44]);
  assert.deepEqual(by("bup").map((e) => e.bat_dau), [2.8, 8.62, 12.06, 22.44]);
  assert.deepEqual(by("chuong").map((e) => [e.moc, e.bat_dau]), [[28.4, 28.45]]);
  assert.deepEqual(by("chuong_ket").map((e) => [e.moc, e.bat_dau]), [[42.9, 43]]);
  assert.equal(ev.length, 9);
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
  // bụp dưới 1 s sau một bụp khác (đã giữ) cũng bỏ; luật bụp của kênh: hai bụp cách nhau ≥ 2,5 s (3,6 cách 2 chỉ 1,6 s → bỏ)
  assert.deepEqual(suKien({ duration: 9, scenes: [{ start: 0 }, { start: 2 }, { start: 2.5 }, { start: 3.6 }] }).map((e) => e.moc), [2]);
  assert.deepEqual(suKien({ duration: 9, scenes: [{ start: 0 }, { start: 2 }, { start: 2.5 }, { start: 4.6 }] }).map((e) => e.moc), [2, 4.6]);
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
function makeProject({ duyet = "2026-11-24", amThanh, loi, sfx = true, sfxFiles, nhacTone, nhacOn = false, duration = 8, sfxCaoTan = false, sfxLoc = 300, sfxChuan = "mau" } = {}) {
  const root = tmp();
  const P = join(root, "du-an");
  mkdirSync(join(P, "data"), { recursive: true });
  mkdirSync(join(P, "media"), { recursive: true });
  const cut = {
    duration,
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
  else ff(["-f", "lavfi", "-i", "anoisesrc=d=4:c=pink:a=0.25:r=48000:s=5", "-af", "apad=whole_dur=6", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", loiWav]);
  const nhac = join(root, "nhac-nguon.mp3");
  if (nhacOn) ff(["-f", "lavfi", "-i", "anoisesrc=d=3:c=white:a=0.5:r=48000:s=2", "-ac", "2", "-c:a", "libmp3lame", "-q:a", "2", nhac]);
  else if (nhacTone) ff(["-f", "lavfi", "-i", `sine=f=${nhacTone}:d=3:r=48000`, "-ac", "2", "-c:a", "libmp3lame", "-q:a", "2", nhac]);
  else ff(["-f", "lavfi", "-i", "sine=f=80:d=3:r=48000", "-f", "lavfi", "-i", "sine=f=900:d=3:r=48000", "-filter_complex", "[0:a]volume=0.5[a];[1:a]volume=0.3[b];[a][b]amix=inputs=2:normalize=0", "-ac", "2", "-c:a", "libmp3lame", "-q:a", "2", nhac]);
  const dir = join(root, "am-thanh");
  if (sfx) {
    mkdirSync(dir);
    const files = sfxFiles ?? { luot: 0.3, bup: 0.08, chuong: 0.4, "chuong-ket": 0.5 };
    for (const [idx, [name, len]] of Object.entries(files).entries()) {
      if (!sfxCaoTan) { ff(["-f", "lavfi", "-i", `anoisesrc=d=${len}:c=white:a=0.5:r=48000:s=11`, "-af", "afade=t=out:st=0:d=" + len, "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", join(dir, `${name}.wav`)]); continue; }
      // kịch bản của người rà soát: ồn trắng qua highpass `sfxLoc` Hz. sfxChuan "mau": chuẩn ĐỈNH MẪU −1 dBFS (đỉnh thật cao hơn
      // vài dB, vi phạm chuẩn); "that": chuẩn ĐỈNH THẬT −1,2 dBFS (đúng chuẩn ≤ −1, chừa 0,2 dB cho độ phân giải phép đo)
      const raw = join(root, `${name}-tho.wav`);
      ff(["-f", "lavfi", "-i", `anoisesrc=d=${len}:c=white:a=1:r=48000:s=${7 + idx}`, "-af", `highpass=f=${sfxLoc}`, "-ac", "2", "-ar", "48000", "-c:a", "pcm_f32le", raw]);
      const mx = sfxChuan === "that" ? truePeak(["-i", raw, "-af", "ebur128=peak=true"]) + 0.2
        : Number(/max_volume: (-?[\d.]+)/.exec(spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-i", raw, "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr)[1]);
      ff(["-i", raw, "-af", `volume=${(-1 - mx).toFixed(3)}dB`, "-c:a", "pcm_s16le", join(dir, `${name}.wav`)]);
    }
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
  assert.equal(j.phien_ban, 2);
  assert.equal(j.nhac.nguon, nhac);
  assert.match(j.nhac.nguonSha256, /^[0-9a-f]{64}$/);
  assert.match(j.loiSha256, /^[0-9a-f]{64}$/);
  assert.match(j.catSha256, /^[0-9a-f]{64}$/);
  assert.ok(near(j.nhac.g_db, j.nhac.V_db - 2 - j.nhac.M_db, 0.011), JSON.stringify(j.nhac));
  assert.deepEqual(j.am_thanh, { duyet: "2026-11-24" });
  assert.equal(j.hieu_ung.muc_db, -5);
  assert.deepEqual(j.hieu_ung.thieu, []);
  assert.deepEqual(Object.keys(j.hieu_ung.fileSha256).sort(), ["bup", "chuong", "chuong_ket", "luot"]);
  // bụp@5 rơi vào khoảng nghỉ lời (lời hết ở giây 4) → luật bụp của kênh bỏ; bụp@3 hạ thêm 10–13 dB
  assert.deepEqual(j.hieu_ung.su_kien.map((e) => `${e.loai}@${e.moc}`), ["luot@0", "chuong@2", "bup@3", "luot@6", "chuong_ket@6"]);
  const b3 = j.hieu_ung.su_kien.find((e) => e.loai === "bup");
  assert.ok(b3.ha_muc_db >= 10 && b3.ha_muc_db <= 13, JSON.stringify(b3));
  assert.ok(j.dinh_tron_dbfs <= -1, String(j.dinh_tron_dbfs));
  assert.ok(Number.isFinite(j.lufs_tron));
  assert.equal(j.nhac.ha_them_db, undefined);
  assert.equal(j.hieu_ung.ha_them_db, undefined);
  const { san_dbfs, co_nen_s, vong, ...gh } = j.gioi_han;
  assert.deepEqual(gh, { tran_dbfs: -1.5, so_lan_ha_tran: 0, ha_sau_nhat_db: 0, thoi_gian_bi_ha_s: 0, ep_sau_s: 0 });
  assert.ok(san_dbfs < -1.5 && co_nen_s > 7 && co_nen_s <= 8, JSON.stringify(j.gioi_han));
  assert.deepEqual(vong, [{ tran_dbfs: -1.5, dinh_dbfs: j.dinh_tron_dbfs }]);
  assert.deepEqual(out.gioi_han, j.gioi_han);
  // file hiệu ứng đúng chuẩn: không file nào bị tự hạ; bộ giới hạn không chạm sự kiện nào
  assert.deepEqual(j.hieu_ung.chuan_lai, {});
  assert.ok(j.hieu_ung.su_kien.every((e) => e.ha_db === 0), JSON.stringify(j.hieu_ung.su_kien));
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

test("riêng lời đỉnh 0 dBFS → thoát 1 nói rõ phải chuẩn lại đỉnh media/loi.wav; dự án y như trước, không còn file .part", () => {
  const a = makeProject({ nhacTone: 700 });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const files = ["media/nhac.mp3", "media/hieu-ung.wav", "data/am-thanh.json"].map((f) => join(a.P, f));
  const before = files.map(shaOf);
  ff(["-f", "lavfi", "-i", "sine=f=1000:d=6:r=48000", "-af", "volume=8", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", join(a.P, "media", "loi.wav")]);
  const r2 = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r2.status, 1, r2.stdout);
  assert.match(r2.stderr, /đỉnh của riêng lời là [−+]?\d+,\d dBFS, phải ≤ −1,0; chuẩn lại đỉnh `media\/loi\.wav` rồi chạy lại/);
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
  const a = makeProject({ sfx: false, loi: (f) => ff(["-f", "lavfi", "-i", "anoisesrc=d=4:c=pink:a=0.6:r=48000:s=5", "-af", "apad=whole_dur=6", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]) });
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

// ---------- giới hạn tại chỗ trên nền ----------
test("heSoCan + duongBao: chỉ hạ nền quanh chỗ vượt trần; xa chỗ đó nền giữ nguyên mức; không mẫu nào vượt trần; lời không đổi", () => {
  const n = SAMPLE_RATE, T = 10 ** (-1 / 20);
  const s0 = Math.round(0.4 * n), s1 = Math.round(0.45 * n);
  const v = new Float32Array(n), b = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) { b[2 * i] = 0.5; b[2 * i + 1] = -0.3; }
  for (let i = s0; i < s1; i++) v[i] = 0.8;
  v[700] = -0.8; b[1400] = -0.5; // kênh trái âm: −0,8 + (−0,5) cũng vượt
  v[900] = 0.95; // riêng lời đã ≥ trần → hệ số 0
  const need = heSoCan(v, b, T);
  assert.ok(near(need[s0], (T - 0.8) / 0.5, 1e-6), String(need[s0]));
  assert.ok(near(need[700], (T - 0.8) / 0.5, 1e-6));
  assert.equal(need[900], 0);
  assert.equal(need[100], 1);
  // R1 (a): mẫu không có nền ở cả hai kênh → hệ số 1 dù riêng lời đã ≥ trần (không có gì để hạ)
  const v0 = new Float32Array(4).fill(0.95), b0 = new Float32Array(8);
  b0[2] = 0.2; // mẫu 1: kênh trái có nền
  assert.deepEqual([...heSoCan(v0, b0, T)], [1, 0, 1, 1]);
  const env = duongBao(need);
  const L = Math.round(LIMITER.nhin_truoc_ms / 1000 * n), R = Math.round(LIMITER.nha_ms / 1000 * n);
  assert.equal(L, 96);
  assert.equal(R, 2400);
  for (let i = 0; i < n; i++) {
    assert.ok(env[i] <= need[i] + 1e-12, `env > need ở ${i}`);
    if (Math.abs(v[i]) >= T) assert.equal(env[i], 0); // riêng lời đã vượt: nền về 0 (lệnh dừng trước bước này)
    else for (let c = 0; c < 2; c++) assert.ok(Math.abs(v[i] + env[i] * b[2 * i + c]) <= T + 1e-9, `vượt trần ở ${i}`);
  }
  // xuống dốc kịp trong 2 ms trước chỗ vượt, lên lại trong 50 ms sau đó
  assert.equal(env[s0 - L - 1], 1);
  assert.ok(env[s0 - 1] < 1);
  assert.equal(env[s1 + R + 1], 1);
  // (b) cửa sổ không có đỉnh (0,6–0,9 s): RMS nền như cũ
  const rms = (f) => { let e = 0; for (let i = Math.round(0.6 * n); i < Math.round(0.9 * n); i++) e += f(i) ** 2; return Math.sqrt(e); };
  assert.equal(rms((i) => env[i] * b[2 * i]), rms((i) => b[2 * i]));
  // không chỗ nào vượt → đường bao toàn 1
  assert.ok(duongBao(heSoCan(new Float32Array(10), new Float32Array(20).fill(0.5), T)).every((x) => x === 1));
});

test("heSoCan có nội suy (noiSuy): đỉnh giữa hai mẫu cũng bị giữ dưới trần; chỗ không có nền vẫn hệ số 1", () => {
  // nền: tông 12 kHz (fs/4) lệch pha 45° — mẫu chỉ tới 0,6·√½ ≈ 0,424 nhưng đỉnh thật là 0,6; lời hằng 0,5 ở nửa sau
  const n = 4800, A = 0.6, T = 10 ** (-1.5 / 20);
  const v = new Float32Array(n), b = new Float32Array(2 * n);
  for (let i = 1000; i < 3000; i++) b[2 * i] = b[2 * i + 1] = A * Math.sin((Math.PI / 2) * i + Math.PI / 4);
  for (let i = 2000; i < n; i++) v[i] = 0.5;
  const noi = lib.noiSuy(v, b);
  // nội suy đúng: giữa hai mẫu (pha 2/4) tông chạm đỉnh ±0,6; lời hằng thì giữa mẫu vẫn 0,5
  let dinh = 0;
  for (let i = 1500; i < 1600; i++) dinh = Math.max(dinh, Math.abs(noi.bp[6 * i + 2]));
  assert.ok(near(dinh, A, 0.01), String(dinh));
  assert.ok(near(noi.vp[3 * 2500 + 1], 0.5, 0.005), String(noi.vp[3 * 2500 + 1]));
  // chỉ xét mẫu: 0,5 + 0,424 = 0,924 > T (0,841) → k ≈ 0,80; xét cả giữa mẫu: 0,5 + 0,6 → k ≈ (T − 0,5)/0,6 = 0,57
  const mau = heSoCan(v, b, T), that = heSoCan(v, b, T, noi);
  assert.ok(near(mau[2500], (T - 0.5) / (A * Math.SQRT1_2), 0.01), String(mau[2500]));
  assert.ok(near(that[2500], (T - 0.5) / A, 0.02), String(that[2500]));
  // chỗ chỉ có nền (1200): mẫu 0,424 và đỉnh thật 0,6 đều dưới trần → 1; chỗ không có nền (3500, lời 0,5) → 1
  assert.equal(that[1200], 1);
  assert.equal(that[3500], 1);
  assert.equal(mau[3500], 1);
  // sau khi nhân đường bao, đỉnh giữa mẫu của lời + nền không vượt trần (chừa 0,2 dB cho sai số nội suy ở mép)
  const env = duongBao(that), b2 = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) { b2[2 * i] = b[2 * i] * env[i]; b2[2 * i + 1] = b[2 * i + 1] * env[i]; }
  const sau = lib.noiSuy(v, b2);
  let mx = 0;
  for (let i = 0; i < n; i++) for (let p2 = 0; p2 < 3; p2++) mx = Math.max(mx, Math.abs(sau.vp[3 * i + p2] + sau.bp[6 * i + 2 * p2]), Math.abs(v[i] + b2[2 * i]));
  assert.ok(mx <= T * 10 ** (0.2 / 20), `${mx} vs ${T}`);
  // sàn tính cả đỉnh giữa mẫu của lời: không thấp hơn đỉnh mẫu + 0,1 dB
  const loi = new Float32Array(n);
  for (let i = 0; i < n; i++) loi[i] = A * Math.sin((Math.PI / 2) * i + Math.PI / 4);
  const s0 = lib.sanTran(loi), s1 = lib.sanTran(loi, lib.noiSuy(loi, new Float32Array(2 * n)).vp);
  assert.ok(near(s0, 20 * Math.log10(A * Math.SQRT1_2) + 0.1, 0.02) && near(s1, 20 * Math.log10(A) + 0.1, 0.2) && s1 > s0, `${s0} ${s1}`);
});

/** Mẫu f32 stereo của một đồ thị ffmpeg (đầu ra cuối). */
function pcm(args) {
  const out = execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", ...args, "-f", "f32le", "-ac", "2", "-ar", "48000", "pipe:1"], { maxBuffer: Infinity, stdio: ["ignore", "pipe", "pipe"] });
  return new Float32Array(out.buffer.slice(out.byteOffset, out.byteOffset + out.length));
}
function truePeak(args) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-nostdin", ...args, "-f", "null", "-"], { encoding: "utf8" });
  return Number(/True peak:\s*Peak:\s*(-?[\d.]+)/.exec(r.stderr.slice(r.stderr.lastIndexOf("Summary:")))[1]);
}
const sineLoi = (amp, d) => (f) => ff(["-f", "lavfi", "-i", `sine=f=1000:d=${d}:r=48000`, "-af", `volume=${amp * 8}`, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]);

test("nền phải ép sâu (dưới −6 dB) quá 5% clip: thoát 1 'nền bị ép quá nhiều', dự án y như trước", () => {
  // lời sine 0,79 suốt clip, nhạc ngang lời: nền phải hạ sâu gần như cả clip
  const a = makeProject({ amThanh: { duyet: "2026-11-24", nhac: { khi_nghi_db: 0 }, hieu_ung: { muc_db: 0 } }, nhacTone: 700, loi: sineLoi(0.79, 8) });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 1, r.stdout);
  // M4: nguyên nhân ở đây là nhạc (ép cả ở chỗ không có tiếng hiệu ứng) → gợi ý mức nhạc, đường dẫn khoá đầy đủ
  assert.match(r.stderr, /nền bị ép quá nhiều: nhạc quá sát lời — tăng `am_thanh\.nhac\.khi_nghi_db` \(sau 0 lần hạ trần tới −1,5 dBFS, nền dưới −6 dB suốt \d+,\d s, quá 5% của \d+,\d s có nền và quá 0,5 s/);
  assert.ok(!existsSync(join(a.P, "data", "am-thanh.json")) && !existsSync(join(a.P, "media", "nhac.mp3")));
  assert.deepEqual(readdirSync(join(a.P, "media")).filter((f) => /part|f32/.test(f)), []);
  // clip không có hiệu ứng: thông báo không nhắc tới hiệu ứng
  const b = makeProject({ amThanh: { duyet: "2026-11-24", nhac: { khi_nghi_db: 0 } }, nhacTone: 700, loi: sineLoi(0.79, 8), sfx: false });
  const rb = run([b.P, "--nhac", b.nhac]);
  assert.equal(rb.status, 1, rb.stdout);
  assert.match(rb.stderr, /nền bị ép quá nhiều: nhạc quá sát lời/);
  assert.doesNotMatch(rb.stderr, /hieu_ung|hiệu ứng/);
});

const khongNhac = (P) => { const cp = join(P, "data", "cat.json"); writeFileSync(cp, JSON.stringify({ ...JSON.parse(readFileSync(cp, "utf8")), music: null })); };
/** Lời có nhịp âm tiết, chuẩn như cut-voice (−16 LUFS, đỉnh thật −2): ồn hồng `d` giây qua tremolo 4 Hz, rồi lặng tới `total`. */
const loiNhip = (d, total) => (f) => ff(["-f", "lavfi", "-i", `anoisesrc=d=${d}:c=pink:a=0.5:r=48000:s=3`, "-af", `tremolo=f=4:d=0.9,loudnorm=I=-16:TP=-2,apad=whole_dur=${total}`, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]);

test("R1 (b): luật 'nền bị ép' chỉ đếm ở mẫu có nền, tỉ lệ tính trên thời gian có nền; clip không nhạc mà hiệu ứng bị ép → gợi ý mức hiệu ứng", () => {
  const n = SAMPLE_RATE, env = new Float64Array(n).fill(1), b = new Float32Array(2 * n);
  for (let i = 0; i < n / 2; i++) env[i] = 0.1;          // đường bao dưới −6 dB suốt 0,5 s đầu
  for (let i = n / 4; i < n; i++) b[2 * i + 1] = 0.01;   // nền chỉ có từ 0,25 s (một kênh, −40 dBFS)
  for (let i = 0; i < n / 4; i++) b[2 * i] = 0.0005;     // dưới −60 dBFS: không tính là có nền
  const hu = new Float32Array(2 * n);
  for (let i = n / 4; i < n / 4 + 4800; i++) hu[2 * i] = 0.01;
  const tk = lib.thongKeBao(env, b, hu);
  assert.equal(tk.ep_sau_s, 0.25);
  assert.equal(tk.co_nen_s, 0.75);
  assert.equal(tk.ep_sau_hu_s, 0.1);
  assert.equal(tk.thoi_gian_bi_ha_s, 0.5);
  assert.equal(tk.ha_sau_nhat_db, 20);
  assert.equal(LIMITER.nen_dang_ke_dbfs, -60);
  // dòng lệnh: lời sine 0,79 suốt clip, không nhạc, hiệu ứng muc_db 0 → hiệu ứng bị ép gần hết: thoát 1, tỉ lệ trên thời gian có nền (< 2 s), không phải trên 8 s
  const a = makeProject({ amThanh: { duyet: "2026-11-24", hieu_ung: { muc_db: 0 } }, loi: sineLoi(0.79, 8) });
  khongNhac(a.P);
  const r = run([a.P, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 1, r.stdout);
  const m = /nền bị ép quá nhiều: hạ `am_thanh\.hieu_ung\.muc_db` \(sau 0 lần hạ trần tới −1,5 dBFS, nền dưới −6 dB suốt (\d+),(\d) s, quá 5% của (\d+),(\d) s có nền và quá 0,5 s/.exec(r.stderr);
  assert.ok(m, r.stderr);
  assert.ok(Number(`${m[3]}.${m[4]}`) < 2, r.stderr);
  assert.ok(Number(`${m[1]}.${m[2]}`) > 0.5, r.stderr);
  assert.equal(LIMITER.ep_toi_thieu_s, 0.5);
  assert.doesNotMatch(r.stderr, /khi_nghi_db/);
});

test("R1 (c): sàn của trần = đỉnh mẫu của riêng lời + 0,1 dB; bước hạ = max(0,3; phần vượt + 0,1), không xuống dưới sàn (M5)", () => {
  const v = new Float32Array(100);
  v[7] = -0.5;
  assert.ok(near(lib.sanTran(v), 20 * Math.log10(0.5) + 0.1, 0.011), String(lib.sanTran(v)));
  assert.ok(lib.sanTran(v) >= 20 * Math.log10(0.5) + 0.1);
  assert.ok(lib.sanTran(new Float32Array(10)) <= -100);
  assert.equal(LIMITER.buoc_toi_thieu_db, 0.3);
  const k = (...a) => Math.round(lib.tranKe(...a) * 100) / 100;
  assert.equal(k(-1.5, -0.9, -10), -1.8);   // vượt 0,1 → +0,1 = 0,2 < 0,3 → hạ 0,3
  assert.equal(k(-1.5, -0.2, -10), -2.4);   // vượt 0,8 → hạ 0,9
  assert.equal(k(-1.5, 0.5, -10), -3.1);    // vượt 1,5 → hạ 1,6
  assert.equal(k(-1.5, -0.2, -2), -2);      // chạm sàn
  assert.equal(k(-2, 0, -2), -2);
});

test("R1: clip không nhạc, lời có nhịp âm tiết (đỉnh thật −2), file hiệu ứng đúng chuẩn đỉnh thật, mặc định → thoát 0; trần ≥ sàn; nền không bị cắt hẳn; chỉ đếm chỗ có nền", () => {
  const a = makeProject({ duration: 24, sfxCaoTan: true, sfxChuan: "that", loi: loiNhip(22, 24) });
  khongNhac(a.P);
  const r = run([a.P, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  assert.ok(j.dinh_tron_dbfs <= -1, String(j.dinh_tron_dbfs));
  assert.ok(j.gioi_han.san_dbfs <= -1.6 && j.gioi_han.san_dbfs >= -2.3, JSON.stringify(j.gioi_han)); // đỉnh của lời ≈ −1,9
  assert.ok(j.gioi_han.tran_dbfs >= j.gioi_han.san_dbfs, JSON.stringify(j.gioi_han));
  assert.ok(j.gioi_han.ha_sau_nhat_db > 0 && j.gioi_han.ha_sau_nhat_db < 40, JSON.stringify(j.gioi_han)); // có hạ, nhưng không chỗ nào nền bị cắt hẳn (120 dB)
  assert.ok(j.gioi_han.co_nen_s > 1 && j.gioi_han.co_nen_s < 2.5, JSON.stringify(j.gioi_han));         // chỉ có nền ở chỗ có tiếng hiệu ứng (24 s clip)
  assert.deepEqual(j.hieu_ung.chuan_lai, {});
  // cùng clip với muc_db 0 (hiệu ứng ngang đỉnh lời): ép sâu quá 5% của ≈ 1,5 s có nền nhưng chưa tới 0,5 s → không coi là "nền bị
  // ép quá nhiều" (clip không nhạc, mẫu số chỉ là vài tiếng hiệu ứng): thoát 0, trộn thử ≤ −1
  const b = makeProject({ duration: 24, amThanh: { duyet: "2026-11-24", hieu_ung: { muc_db: 0 } }, sfxCaoTan: true, sfxChuan: "that", loi: loiNhip(22, 24) });
  khongNhac(b.P);
  const rb = run([b.P, "--hieu-ung-dir", b.dir]);
  assert.equal(rb.status, 0, rb.stderr);
  const jb = JSON.parse(readFileSync(join(b.P, "data", "am-thanh.json"), "utf8"));
  assert.ok(jb.dinh_tron_dbfs <= -1, String(jb.dinh_tron_dbfs));
  assert.ok(jb.gioi_han.ep_sau_s > 0.05 * jb.gioi_han.co_nen_s && jb.gioi_han.ep_sau_s <= 0.5, JSON.stringify(jb.gioi_han));
  assert.ok(jb.gioi_han.tran_dbfs >= jb.gioi_han.san_dbfs && jb.gioi_han.ha_sau_nhat_db < 40, JSON.stringify(jb.gioi_han));
});

test("R1: có nhạc, file hiệu ứng đúng chuẩn đỉnh thật, muc_db −2, lời có nhịp âm tiết → thoát 0, trộn thử ≤ −1, nền không bị cắt hẳn quanh đỉnh lời", () => {
  const a = makeProject({ duration: 24, amThanh: { duyet: "2026-11-24", hieu_ung: { muc_db: -2 } }, sfxCaoTan: true, sfxChuan: "that", loi: loiNhip(22, 24) });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  assert.ok(j.dinh_tron_dbfs <= -1, String(j.dinh_tron_dbfs));
  assert.ok(j.gioi_han.tran_dbfs >= j.gioi_han.san_dbfs && j.gioi_han.ha_sau_nhat_db < 40, JSON.stringify(j.gioi_han));
});

test("R2: file hiệu ứng có đỉnh thật > −1 dBFS (highpass 2 kHz, chuẩn đỉnh mẫu): lệnh vẫn chạy, tự hạ riêng file đó về −1, ghi chuan_lai, cảnh báo nêu tên file", () => {
  const a = makeProject({ sfxCaoTan: true, sfxLoc: 2000 });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  assert.equal(j.phien_ban, 2);
  assert.deepEqual(Object.keys(j.hieu_ung.chuan_lai).sort(), ["bup", "chuong", "chuong_ket", "luot"]);
  const ten = { luot: "luot", bup: "bup", chuong: "chuong", chuong_ket: "chuong-ket" };
  for (const [l, db] of Object.entries(j.hieu_ung.chuan_lai)) {
    const tp = truePeak(["-i", join(a.dir, `${ten[l]}.wav`), "-af", "ebur128=peak=true"]);
    assert.ok(tp > -1 && db < 0 && near(db, -1 - tp, 0.051), `${l}: ${db} vs đỉnh thật ${tp}`);
    assert.match(r.stderr, new RegExp(`Cảnh báo: .*${ten[l]}\\.wav có đỉnh thật [+−]?\\d+,\\d dBFS > −1,0: đã tự hạ \\d+,\\d+ dB`), r.stderr);
  }
  assert.deepEqual(lastJson(r.stdout).hieu_ung.chuan_lai, j.hieu_ung.chuan_lai);
  // luật bụp bỏ cả hai bụp (bụp@5 trong khoảng nghỉ lời; bụp@3 cao tần quá to so với lời, cần hạ quá 13 dB mới che được) →
  // xét chuông@2 (không chồng tiếng khác): đỉnh thật của stem ở đó = −1 + muc_db (−5) − ha_db (bộ giới hạn), không còn cao hơn
  assert.equal(j.hieu_ung.su_kien.filter((e) => e.loai === "bup").length, 0);
  const eb = j.hieu_ung.su_kien.find((e) => e.loai === "chuong");
  const ky = -6 - eb.ha_db;
  const tpBup = truePeak(["-ss", String(eb.bat_dau - 0.05), "-t", "0.2", "-i", join(a.P, "media", "hieu-ung.wav"), "-af", "ebur128=peak=true"]);
  assert.ok(tpBup <= ky + 0.1 && tpBup >= ky - 0.3, `${tpBup} vs ${ky} ${JSON.stringify(eb)}`);
  assert.ok(j.dinh_tron_dbfs <= -1);
  // --kiem vẫn khớp (chuan_lai không làm lệch)
  applyCat(a.P, lastJson(r.stdout).cat_json);
  assert.equal(run([a.P, "--kiem"]).status, 0);
});

test("(B) hiệu ứng ồn trắng chuẩn đỉnh mẫu −1 dBFS, cấu hình mặc định: thoát 0 (file tự hạ về đỉnh thật −1, nền được giới hạn), trộn thử ≤ −1, lời y nguyên", () => {
  const a = makeProject({ sfxCaoTan: true, loi: (f) => ff(["-f", "lavfi", "-i", "anoisesrc=d=7:c=pink:a=0.5:r=48000:s=3", "-af", "apad=whole_dur=8", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]) });
  const loi = join(a.P, "media", "loi.wav"), m = join(a.P, "media", "nhac.mp3"), s = join(a.P, "media", "hieu-ung.wav");
  const shaLoi = shaOf(loi);
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  assert.ok(Object.keys(j.hieu_ung.chuan_lai).length > 0 && Object.values(j.hieu_ung.chuan_lai).every((x) => x < 0), JSON.stringify(j.hieu_ung));
  assert.ok(j.gioi_han.ha_sau_nhat_db > 0 && j.gioi_han.tran_dbfs >= j.gioi_han.san_dbfs, JSON.stringify(j.gioi_han));
  assert.ok(j.dinh_tron_dbfs <= -1, String(j.dinh_tron_dbfs));
  assert.equal(shaOf(loi), shaLoi);
  // đo lại độc lập: lời + nhạc (mờ như khuôn) + hiệu ứng
  const fade = "afade=t=in:d=0.5,afade=t=out:st=6.5:d=1.5";
  const inputs = ["-f", "wav", "-i", loi, "-i", m, "-f", "wav", "-i", s];
  const full = `[0:a]pan=stereo|c0=c0|c1=c0,apad,atrim=0:8[v];[1:a]atrim=0:8,${fade}[m];[2:a]atrim=0:8[s];[v][m][s]amix=inputs=3:normalize=0:duration=first`;
  assert.ok(truePeak([...inputs, "-filter_complex", `${full},ebur128=peak=true`]) <= -1);
  // bản trộn trừ nền = lời gốc
  const mix = pcm([...inputs, "-filter_complex", full]);
  const nen = pcm([...inputs, "-filter_complex", `[1:a]atrim=0:8,${fade}[m];[2:a]atrim=0:8[s];[m][s]amix=inputs=2:normalize=0:duration=first`]);
  const v = pcm(["-f", "wav", "-i", loi, "-af", "pan=stereo|c0=c0|c1=c0,apad,atrim=0:8"]);
  let maxd = 0;
  for (let i = 0; i < Math.min(mix.length, nen.length, v.length); i++) maxd = Math.max(maxd, Math.abs(mix[i] - nen[i] - v[i]));
  assert.ok(maxd < 1e-4, String(maxd));
});

/**
 * Ca phải hạ trần thật: lời sine 0,5 suốt clip, nhạc ồn trắng chạm trần nhiều chỗ; mp3 cắt phần trên ≈ 19 kHz của nhạc nên stem
 * đã mã hoá lệch đỉnh so với lúc giới hạn (vòng 0 đo được ≈ −0,6 dBFS).
 */
const caHaTran = () => makeProject({ amThanh: { duyet: "2026-11-24", nhac: { khi_nghi_db: 6 } }, nhacOn: true, loi: sineLoi(0.5, 8) });

test("M5: vòng hạ trần chạy thật — mỗi vòng đi đúng công thức (bước tối thiểu 0,3 dB), dừng khi trộn thử ≤ −1", () => {
  const a = caHaTran();
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const g = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8")).gioi_han;
  assert.ok(g.so_lan_ha_tran >= 1, JSON.stringify(g));
  assert.equal(g.vong.length, g.so_lan_ha_tran + 1);
  assert.equal(g.vong[0].tran_dbfs, -1.5);
  for (let i = 1; i < g.vong.length; i++) {
    assert.ok(g.vong[i - 1].dinh_dbfs > -1, JSON.stringify(g.vong));
    assert.ok(near(g.vong[i].tran_dbfs, lib.tranKe(g.vong[i - 1].tran_dbfs, g.vong[i - 1].dinh_dbfs, g.san_dbfs), 0.011), JSON.stringify(g.vong));
  }
  assert.ok(g.vong.at(-1).dinh_dbfs <= -1 && g.tran_dbfs === g.vong.at(-1).tran_dbfs && g.tran_dbfs >= g.san_dbfs, JSON.stringify(g));
});

test("thoát 1 khi trộn thử còn vượt: thông báo nêu nguyên nhân theo số đo (hết vòng / trần chạm sàn = đỉnh giữa mẫu của nền); dự án y như trước", () => {
  // hết vòng: cùng ca trên nhưng không cho hạ trần lần nào (móc toiDaVong: 0; với 6 vòng thật thì ca này đạt ở vòng 1)
  const a = caHaTran();
  assert.throws(() => ghiAmThanh({ P: a.P, nhac: a.nhac, hieuUngDir: a.dir, toiDaVong: 0 }),
    /^Error: hết 0 vòng hạ trần \(tới −1,5 dBFS, sàn [−+]?\d+,\d\) mà trộn thử còn đỉnh thật [−+]?\d+,\d dBFS > −1,0 \(đỉnh thật riêng stem nhạc [−+]?\d+,\d, riêng stem hiệu ứng [−+]?\d+,\d dBFS\)\. Cách sửa: hạ `am_thanh\.hieu_ung\.muc_db`, hoặc tăng `am_thanh\.nhac\.khi_nghi_db`.*Chưa ghi gì vào dự án\.$/);
  assert.ok(!existsSync(join(a.P, "data", "am-thanh.json")));
  assert.deepEqual(readdirSync(join(a.P, "media")).filter((f) => /part|f32/.test(f)), []);
  // ba dạng thông báo, đúng số đưa vào; không còn câu chung chung "Báo chủ kênh; không tự đổi mức"
  const so = { peak: -0.6, lan: 2, tranDb: -2, san: -2, dinhRieng: -2, dinhLoiNoi: -2.1, dinhNhac: -9.3, dinhHieuUng: -3.4, chuanLai: { luot: -1.7 } };
  const san = thongBaoVo({ ...so, nguyenNhan: "san" });
  assert.match(san, /^trần đã ở sàn −2,0 dBFS \(đỉnh của riêng lời −2,1 \+ 0,1 dB\) sau 2 lần hạ mà trộn thử còn đỉnh thật −0,6 dBFS > −1,0: phần vượt là đỉnh giữa hai mẫu của nền \(đỉnh thật riêng stem nhạc −9,3, riêng stem hiệu ứng −3,4 dBFS/);
  assert.match(san, /Cách sửa: hạ `am_thanh\.hieu_ung\.muc_db`, hoặc tăng `am_thanh\.nhac\.khi_nghi_db`, hoặc chuẩn lại `media\/loi\.wav` cho đỉnh thấp hơn \(đỉnh thật của riêng lời −2,0 dBFS/);
  assert.match(san, /\(file hiệu ứng đã tự hạ: luot −1,7 dB\) Chưa ghi gì vào dự án\.$/);
  // sàn cách −1,0 chưa tới một bước hạ: nguyên nhân là lời, cách sửa đầu tiên là chuẩn lại lời
  const sat = thongBaoVo({ ...so, nguyenNhan: "san", san: -1.1, tranDb: -1.1, dinhLoiNoi: -1.2, dinhRieng: -1.2, lan: 0, dinhNhac: null, chuanLai: {} });
  assert.match(sat, /^trần đã ở sàn −1,1 dBFS \(đỉnh của riêng lời −1,2 \+ 0,1 dB\) sau 0 lần hạ mà trộn thử còn đỉnh thật −0,6 dBFS > −1,0: đỉnh của riêng lời quá sát −1,0 dBFS.*Cách sửa: chuẩn lại `media\/loi\.wav`.*, hoặc hạ `am_thanh\.hieu_ung\.muc_db`\. Chưa ghi gì vào dự án\.$/);
  assert.doesNotMatch(sat, /stem nhạc −|khi_nghi_db|đã tự hạ/);
  const het = thongBaoVo({ ...so, nguyenNhan: "het_vong", lan: 6, tranDb: -4, san: -6, dinhNhac: null, chuanLai: {} });
  assert.match(het, /^hết 6 vòng hạ trần \(tới −4,0 dBFS, sàn −6,0\) mà trộn thử còn đỉnh thật −0,6 dBFS > −1,0 \(đỉnh thật riêng stem hiệu ứng −3,4 dBFS\)/);
  assert.doesNotMatch(het, /stem nhạc|khi_nghi_db|đã tự hạ/);
  for (const m of [san, sat, het]) assert.doesNotMatch(m, /Báo chủ kênh|vẫn vỡ tiếng sau khi giới hạn nền/);
});

test("trần chạm sàn mà còn vượt: thoát 1 nêu sàn và số đo — (1) phần vượt ở nền (đỉnh giữa mẫu / mp3), (2) lời quá sát −1; dự án y như trước", () => {
  // (1) lời sine 0,5 + một xung 0,82 (đỉnh −1,7 → sàn −1,6); nhạc ồn trắng: vòng 0 vượt, trần hạ một lần là chạm sàn, vẫn vượt
  const xung = (dinh) => (f) => ff(["-f", "lavfi", "-i", "sine=f=1000:d=8:r=48000", "-f", "lavfi", "-i", "sine=f=1000:d=0.05:r=48000",
    "-filter_complex", `[0:a]volume=4[a];[1:a]volume=${(dinh - 0.5) * 8},adelay=4000:all=1[b];[a][b]amix=inputs=2:normalize=0:duration=first`, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]);
  const a = makeProject({ amThanh: { duyet: "2026-11-24", nhac: { khi_nghi_db: 6 } }, nhacOn: true, loi: xung(0.82) });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /Lỗi: trần đã ở sàn −1,6 dBFS \(đỉnh của riêng lời −1,7 \+ 0,1 dB\) sau 1 lần hạ mà trộn thử còn đỉnh thật [−+]?\d+,\d dBFS > −1,0: phần vượt là đỉnh giữa hai mẫu của nền \(đỉnh thật riêng stem nhạc [−+]?\d+,\d, riêng stem hiệu ứng [−+]?\d+,\d dBFS/);
  assert.ok(!existsSync(join(a.P, "data", "am-thanh.json")) && !existsSync(join(a.P, "media", "nhac.mp3")) && !existsSync(join(a.P, "media", "hieu-ung.wav")));
  assert.deepEqual(readdirSync(join(a.P, "media")).filter((f) => /part|f32/.test(f)), []);
  // (2) lời có một xung đỉnh −1,1 (sàn −0,9 > −1,3): không hạ được lần nào; hiệu ứng muc_db 0 đè lên đúng chỗ đó
  const b = makeProject({ amThanh: { duyet: "2026-11-24", hieu_ung: { muc_db: 0 } }, sfxCaoTan: true, sfxLoc: 2000, sfxChuan: "that",
    loi: (f) => ff(["-f", "lavfi", "-i", "anoisesrc=d=7:c=pink:a=0.05:r=48000:s=5", "-f", "lavfi", "-i", "sine=f=1000:d=0.012:r=48000",
      "-filter_complex", "[1:a]volume=6.9,adelay=6000:all=1[b];[0:a][b]amix=inputs=2:normalize=0:duration=first,apad=whole_dur=8", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]) });
  khongNhac(b.P);
  const rb = run([b.P, "--hieu-ung-dir", b.dir]);
  assert.equal(rb.status, 1, rb.stdout);
  assert.match(rb.stderr, /Lỗi: trần đã ở sàn −0,9 dBFS \(đỉnh của riêng lời −1,[01] \+ 0,1 dB\) sau 0 lần hạ mà trộn thử còn đỉnh thật [−+]?\d+,\d dBFS > −1,0: đỉnh của riêng lời quá sát −1,0 dBFS.*\(đỉnh thật riêng stem hiệu ứng [−+]?\d+,\d dBFS\)\. Cách sửa: chuẩn lại `media\/loi\.wav`/);
  assert.ok(!existsSync(join(b.P, "data", "am-thanh.json")) && !existsSync(join(b.P, "media", "hieu-ung.wav")));
});

test("nền danh định nhân đường mờ nap-cat (mờ vào 0,5 s, mờ ra 1,5 s); trộn thử cũng mờ", () => {
  const D = 8, n = D * SAMPLE_RATE;
  const nhac = new Float32Array(2 * n).fill(0.5), hu = new Float32Array(2 * n).fill(0.1);
  const b = nenDanhDinh({ nhac, hieuUng: hu, D });
  assert.ok(near(b[0], 0.1, 1e-6));                               // giây 0: nhạc 0, chỉ còn hiệu ứng
  assert.ok(near(b[2 * Math.round(0.25 * SAMPLE_RATE)], 0.35, 1e-3)); // giữa mờ vào: 0,5·0,5 + 0,1
  assert.ok(near(b[2 * 4 * SAMPLE_RATE], 0.6, 1e-6));            // giữa clip: nguyên mức
  assert.ok(near(b[2 * Math.round(7.25 * SAMPLE_RATE)], 0.35, 1e-3)); // giữa mờ ra
  assert.ok(near(nenDanhDinh({ nhac, D })[2 * (n - 1)], 0, 1e-3));
  // trộn thử: lời lặng + tông đều 8 s → LUFS bằng tông có mờ, thấp hơn rõ tông không mờ
  const d = tmp(), loi = join(d, "lang.wav"), ton = join(d, "ton.wav");
  ff(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "8", "-c:a", "pcm_s16le", loi]);
  ff(["-f", "lavfi", "-i", "sine=f=1000:d=8:r=48000", "-af", "volume=2,pan=stereo|c0=c0|c1=c0", "-c:a", "pcm_f32le", ton]);
  const lufs = (af) => Number(/I:\s*(-?[\d.]+) LUFS/.exec(spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-nostats", "-i", ton, "-af", `${af}ebur128`, "-f", "null", "-"], { encoding: "utf8" }).stderr.split("Summary:").pop())[1]);
  const m = measureMix({ loi, nhac: ton, sfx: null, D: 8 });
  assert.ok(Math.abs(m.lufs - lufs("afade=t=in:d=0.5,afade=t=out:st=6.5:d=1.5,")) <= 0.1, `${m.lufs}`);
  assert.ok(lufs("") - m.lufs >= 0.3, `${lufs("")} vs ${m.lufs}`);
});

test("(b) chỉ một đoạn ngắn vượt: nền bị hạ ở đó, chỗ khác nhạc giữ đúng mức (V − khi_nghi_db)", () => {
  // lời: tiếng ồn hồng nhỏ 0–4 s + sine 0,7 ở 1,9–2,5 s; chuông (mốc 2, muc_db −5) đè lên → vượt rõ ở 2,05–2,45 s
  const a = makeProject({
    amThanh: { duyet: "2026-11-24", nhac: { khi_nghi_db: 0 }, hieu_ung: { muc_db: -5 } }, nhacTone: 700,
    loi: (f) => ff(["-f", "lavfi", "-i", "anoisesrc=d=4:c=pink:a=0.1:r=48000:s=5", "-f", "lavfi", "-i", "sine=f=1000:d=0.6:r=48000",
      "-filter_complex", "[1:a]volume=5.6,adelay=1900:all=1[b];[0:a][b]amix=inputs=2:normalize=0:duration=first,apad=whole_dur=6", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]),
  });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  assert.ok(j.gioi_han.ha_sau_nhat_db > 1, JSON.stringify(j.gioi_han));
  assert.ok(j.gioi_han.thoi_gian_bi_ha_s > 0 && j.gioi_han.thoi_gian_bi_ha_s < 1, JSON.stringify(j.gioi_han));
  assert.ok(j.dinh_tron_dbfs <= -1);
  const m = join(a.P, "media", "nhac.mp3");
  assert.ok(Math.abs(band(m, 6.6, 0.8) - j.nhac.V_db) <= 1, `${band(m, 6.6, 0.8)} vs ${j.nhac.V_db}`);
});

test("(d) không chỗ nào cần hạ: hai stem y từng byte như dựng thẳng (không bộ giới hạn)", () => {
  const a = makeProject();
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  assert.equal(j.gioi_han.ha_sau_nhat_db, 0);
  // dựng lại không bộ giới hạn: lọc trầm → cộng g → hạ khi nói → mp3 q2
  const d = tmp(), loc = join(d, "loc.wav"), m = join(d, "nhac.mp3"), loi = join(a.P, "media", "loi.wav");
  // nhạc thử 3 s ngắn hơn clip: giải mã ra wav rồi lặp (nhạc dài hơn clip thì lặp thẳng file nguồn, như cũ)
  const src = join(d, "src.wav");
  ff(["-i", a.nhac, "-vn", "-c:a", "pcm_f32le", src]);
  ff(["-stream_loop", "-1", "-f", "wav", "-i", src, "-t", "8", "-vn", "-af", "aformat=sample_fmts=flt:sample_rates=48000:channel_layouts=stereo,highpass=f=120", "-c:a", "pcm_f32le", loc]);
  ff(["-f", "wav", "-i", loc, "-f", "wav", "-i", loi, "-filter_complex", `[0:a]volume=${j.nhac.g_db.toFixed(2)}dB,apad=pad_dur=1[m];[1:a]aformat=sample_rates=48000:channel_layouts=mono,apad,atrim=0:9[k];${sidechainFilter()}`,
    "-map", "[o]", "-t", "8", "-ac", "2", "-ar", "48000", "-c:a", "libmp3lame", "-q:a", "2", "-f", "mp3", m]);
  assert.equal(shaOf(join(a.P, "media", "nhac.mp3")), shaOf(m));
  // hiệu ứng: cộng mẫu f32 từng sự kiện × 10^((−5 − ha_muc_db)/20) (bụp hạ thêm theo luật kênh) → wav s16
  const n = 8 * 48000, buf = new Float32Array(2 * n);
  const name = { luot: "luot", bup: "bup", chuong: "chuong", chuong_ket: "chuong-ket" };
  for (const e of j.hieu_ung.su_kien) {
    const src = pcm(["-f", "wav", "-i", join(a.dir, `${name[e.loai]}.wav`)]);
    const at = Math.round(e.bat_dau * 48000) * 2, g = 10 ** ((-5 - (e.ha_muc_db ?? 0)) / 20);
    for (let i = 0; i < src.length && at + i < buf.length; i++) buf[at + i] += src[i] * g;
  }
  const raw = join(d, "s.f32"), s = join(d, "s.wav");
  writeFileSync(raw, Buffer.from(buf.buffer));
  ff(["-f", "f32le", "-ar", "48000", "-ac", "2", "-i", raw, "-c:a", "pcm_s16le", "-f", "wav", s]);
  assert.equal(shaOf(join(a.P, "media", "hieu-ung.wav")), shaOf(s));
});

test("kênh đã duyệt mà không có thư mục am-thanh/: ghi thoát 0 và --kiem thoát 0 (không treo ở 'chưa kiểm được')", () => {
  const a = makeProject({ sfx: false });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /không có thư mục hiệu ứng/);
  applyCat(a.P, lastJson(r.stdout).cat_json);
  const k = run([a.P, "--kiem"]);
  assert.equal(k.status, 0, k.stdout);
});

test("clip không nhạc (cat.json music null, không --nhac): chỉ lớp hiệu ứng; --kiem và --kiem-index thoát 0", () => {
  const a = makeProject();
  const cp = join(a.P, "data", "cat.json");
  writeFileSync(cp, JSON.stringify({ ...JSON.parse(readFileSync(cp, "utf8")), music: null }));
  const r = run([a.P, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const out = lastJson(r.stdout);
  assert.deepEqual(out.cat_json, { music: null, sfx: { src: "media/hieu-ung.wav" } });
  assert.ok(!existsSync(join(a.P, "media", "nhac.mp3")));
  const j = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  assert.equal(j.nhac, null);
  assert.ok(j.hieu_ung.su_kien.length > 0);
  applyCat(a.P, out.cat_json);
  assert.equal(run([a.P, "--kiem"]).status, 0);
  const idx = join(a.P, "index.html");
  writeFileSync(idx, `<audio\n  id="hieu-ung"\n  src="media/hieu-ung.wav"\n  data-track-index="12"\n  data-volume="1"\n></audio>`);
  let k = run([a.P, "--kiem-index"]);
  assert.equal(k.status, 0, k.stdout);
  writeFileSync(idx, `<audio id="nhac" src="media/nhac.mp3" data-automation='{"lanes":[]}'></audio><audio id="hieu-ung" src="media/hieu-ung.wav"></audio>`);
  assert.equal(run([a.P, "--kiem-index"]).status, 3);
  // cat.json lại có nhạc → --kiem lệch
  applyCat(a.P, { music: { src: "media/nhac.mp3", tron: true }, sfx: out.cat_json.sfx });
  assert.equal(run([a.P, "--kiem"]).status, 3);
  // không nhạc, không hiệu ứng
  const b = makeProject({ sfx: false });
  const bp = join(b.P, "data", "cat.json");
  writeFileSync(bp, JSON.stringify({ ...JSON.parse(readFileSync(bp, "utf8")), music: null }));
  const r2 = run([b.P]);
  assert.equal(r2.status, 0, r2.stderr);
  assert.deepEqual(lastJson(r2.stdout).cat_json, { music: null, sfx: null });
  applyCat(b.P, lastJson(r2.stdout).cat_json);
  assert.equal(run([b.P, "--kiem"]).status, 0);
});

test("clip dài 62 s, nền phải hạ: không treo (PCM qua file tạm, không qua stdin), stem dài đúng", () => {
  const a = makeProject({ duration: 62, sfxCaoTan: true, loi: loiNhip(60, 62) });
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [CLI, a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir], { encoding: "utf8", timeout: 240000, stdio: ["pipe", "pipe", "pipe"] });
  assert.equal(r.status, 0, `${r.stderr} ${r.error ?? ""} ${Date.now() - t0} ms`);
  const j = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  assert.ok(j.gioi_han.ha_sau_nhat_db > 0);
  assert.ok(near(Number(probe(join(a.P, "media", "hieu-ung.wav")).format.duration), 62, 0.001));
  // nhạc và khoá được đệm thêm 1 s rồi cắt đúng D: sidechaincompress có bỏ khung cuối thì cũng rơi vào phần đệm
  assert.ok(near(Number(probe(join(a.P, "media", "nhac.mp3")).format.duration), 62, 0.03), probe(join(a.P, "media", "nhac.mp3")).format.duration);
});

test("stem nhạc dài đúng D và giống từng byte qua 20 lần chạy cùng đầu vào (clip 62 s, bài nhạc 3 s phải lặp)", () => {
  const a = makeProject({ duration: 62, sfx: false, loi: loiNhip(60, 62) });
  const m = join(a.P, "media", "nhac.mp3"), sha = new Set(), dai = new Set();
  for (let i = 0; i < 20; i++) {
    const r = run([a.P, "--nhac", a.nhac]);
    assert.equal(r.status, 0, r.stderr);
    sha.add(shaOf(m));
    dai.add(probe(m).format.duration);
  }
  assert.equal(sha.size, 1, `độ dài qua 20 lần: ${[...dai].join(", ")}`);
  assert.ok(near(Number([...dai][0]), 62, 0.03), [...dai].join(", "));
  // mẫu đã giải mã: đủ D (mp3 có thêm phần đệm của bộ mã, không thiếu), và đuôi clip còn nhạc (trước đây có lần hụt tới 0,47 s)
  const x = pcm(["-i", m]);
  assert.ok(x.length / 2 >= 62 * 48000, String(x.length / 2));
  let e = 0;
  for (let i = Math.round(61.6 * 48000) * 2; i < 62 * 48000 * 2; i++) e += x[i] * x[i];
  assert.ok(e > 0, "0,4 s cuối không có nhạc");
});

test("lib: mọi ffmpeg/ffprobe đi qua một chỗ (-nostdin, stdin bỏ qua, có giờ chót); không bơm dữ liệu qua stdin", () => {
  const src = readFileSync(join(REPO, "scripts", "lib", "am-thanh.mjs"), "utf8");
  assert.equal(src.match(/spawnSync\(/g).length, 1);
  assert.match(src, /"-nostdin"/);
  assert.match(src, /stdio: \["ignore"/);
  assert.doesNotMatch(src, /pipe:0|input:/);
  assert.ok(FF_TIMEOUT >= 60000 && FF_TIMEOUT <= 300000);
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
  assert.equal(lastJson(k.stdout).su_kien.length, 5); // bụp@5 (khoảng nghỉ lời) bị luật bụp bỏ
  k = run([a.P, "--kiem-tieng", khong]);
  assert.equal(k.status, 3, k.stdout);
  const kh = lastJson(k.stdout);
  // thiếu = luot/chuong/chuong_ket không bị che (mức tăng kỳ vọng ≥ 2 dB) mà tăng chưa tới nửa mức kỳ vọng
  assert.deepEqual(kh.thieu, kh.su_kien.filter((e) => !e.bi_che && e.loai !== "bup").map((e) => `${e.loai}@${e.moc}`));
  assert.ok(kh.thieu.includes("luot@6") && kh.thieu.includes("chuong_ket@6"), k.stdout); // giây 6 hết lời: không gì che
  for (const e of kh.su_kien) {
    assert.ok(near(e.ky_vong_db, 10 * Math.log10(1 + 10 ** (-e.che_db / 10)), 0.011), JSON.stringify(e));
    assert.equal(e.bi_che, e.ky_vong_db < 2);
    assert.ok(near(e.nguong_db, e.ky_vong_db / 2, 0.006));
    assert.equal(e.co, e.tang_db >= 0.5 * e.ky_vong_db);
  }
  assert.equal(lib.KY_VONG_DB, 2);
  assert.equal(lib.TI_LE_NOI, 0.5);
  assert.ok(near(lib.kyVong(6), 0.97, 0.01) && near(lib.kyVong(2.33), 2, 0.01) && near(lib.kyVong(0), 3.01, 0.01) && near(lib.kyVong(-20), 20.04, 0.01));
  for (const c of ["TIENG_DB", "TIENG_DB_LUOT_DAU", "CHE_DB"]) assert.equal(lib[c], undefined, `${c} không còn dùng để phán quyết`);
});

test("đối số đường dẫn bắt đầu bằng ~ được mở thành thư mục nhà", () => {
  const a = makeProject({ sfx: false });
  const r = spawnSync(process.execPath, [CLI, "~/du-an", "--nhac", "~/nhac-nguon.mp3", "--hieu-ung-dir", "~/am-thanh"], { encoding: "utf8", env: { ...process.env, HOME: a.root } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(a.P, "data", "am-thanh.json")));
  assert.equal(JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8")).hieu_ung.thu_muc, join(a.root, "am-thanh"));
});

/** Bản xuất thử (aac) như khuôn: lời + nhạc mờ (+ hiệu ứng). */
function xuat(P, D, withSfx, out, { coNhac = true } = {}) {
  const ins = ["-f", "wav", "-i", join(P, "media", "loi.wav"), ...(coNhac ? ["-i", join(P, "media", "nhac.mp3")] : []), ...(withSfx ? ["-f", "wav", "-i", join(P, "media", "hieu-ung.wav")] : [])];
  const lab = ["[v]", ...(coNhac ? ["[m]"] : []), ...(withSfx ? [`[${coNhac ? 2 : 1}:a]`] : [])];
  ff([...ins, "-filter_complex", `[0:a]pan=stereo|c0=c0|c1=c0,apad,atrim=0:${D}[v];${coNhac ? `[1:a]atrim=0:${D},afade=t=in:d=0.5,afade=t=out:st=${D - 1.5}:d=1.5[m];` : ""}${lab.join("")}amix=inputs=${lab.length}:normalize=0:duration=first`, "-c:a", "aac", "-b:a", "192k", out]);
}

test("--kiem-tieng: tiếng hiệu ứng bị lời che (bi_che) không tính là thiếu; không sự kiện nào nổi thì vẫn thoát 3", () => {
  // lời ồn trắng to ngay từ giây 0 (che lướt@0), hiệu ứng nhỏ (muc_db −12); ở giây 6 hết lời nên tiếng ở đó nổi
  const a = makeProject({ amThanh: { duyet: "2026-11-24", hieu_ung: { muc_db: -12 } },
    loi: (f) => ff(["-f", "lavfi", "-i", "anoisesrc=d=4:c=white:a=0.45:r=48000:s=5", "-af", "apad=whole_dur=6", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]) });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const co = join(a.root, "co.m4a"), khong = join(a.root, "khong.m4a");
  xuat(a.P, 8, true, co);
  xuat(a.P, 8, false, khong);
  let k = run([a.P, "--kiem-tieng", co]);
  assert.equal(k.status, 0, k.stdout);
  const ev = lastJson(k.stdout).su_kien;
  assert.equal(ev[0].loai, "luot");
  assert.equal(ev[0].bi_che, true, JSON.stringify(ev[0]));
  assert.ok(ev.every((e) => typeof e.bi_che === "boolean"));
  assert.ok(ev.some((e) => e.co && !e.bi_che), k.stdout);
  k = run([a.P, "--kiem-tieng", khong]);
  assert.equal(k.status, 3, k.stdout);
  assert.equal(lastJson(k.stdout).khong_su_kien_nao_noi, true);
});

/** Bản xuất như file cuối: mp4 có hình (mpeg4) + tiếng AAC, hoặc wav PCM cùng nội dung. */
function xuatKieu(P, D, withSfx, out, { coNhac = true } = {}) {
  const ins = ["-f", "wav", "-i", join(P, "media", "loi.wav"), ...(coNhac ? ["-i", join(P, "media", "nhac.mp3")] : []), ...(withSfx ? ["-f", "wav", "-i", join(P, "media", "hieu-ung.wav")] : [])];
  const lab = ["[v]", ...(coNhac ? ["[m]"] : []), ...(withSfx ? [`[${coNhac ? 2 : 1}:a]`] : [])];
  const graph = `[0:a]pan=stereo|c0=c0|c1=c0,apad,atrim=0:${D}[v];${coNhac ? `[1:a]atrim=0:${D},afade=t=in:d=0.5,afade=t=out:st=${D - 1.5}:d=1.5[m];` : ""}${lab.join("")}amix=inputs=${lab.length}:normalize=0:duration=first[x]`;
  if (/\.wav$/.test(out)) ff([...ins, "-filter_complex", graph, "-map", "[x]", "-c:a", "pcm_s16le", out]);
  else ff([...ins, "-f", "lavfi", "-i", `color=c=black:s=64x64:r=10:d=${D}`, "-filter_complex", graph, "-map", `${lab.length}:v`, "-map", "[x]", "-c:v", "mpeg4", "-c:a", "aac", "-b:a", "192k", "-t", String(D), out]);
}

test("R3 --kiem-tieng: bản xuất AAC trong mp4 đo như wav cùng nội dung (giải mã ra PCM một lần, không tua trên file nén); bản không hiệu ứng: |tăng| ≤ 0,5 ở mọi sự kiện", () => {
  const a = makeProject({ duration: 24, amThanh: { duyet: "2026-11-24", hieu_ung: { muc_db: -2 } }, loi: loiNhip(22, 24) });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const kq = {};
  for (const [ten, co] of [["co", true], ["khong", false]]) for (const duoi of ["mp4", "wav"]) {
    const f = join(a.root, `${ten}.${duoi}`);
    xuatKieu(a.P, 24, co, f);
    kq[`${ten}.${duoi}`] = lastJson(run([a.P, "--kiem-tieng", f]).stdout);
  }
  for (const ten of ["co", "khong"]) {
    const m = kq[`${ten}.mp4`].su_kien, w = kq[`${ten}.wav`].su_kien;
    assert.equal(m.length, w.length);
    assert.ok(m.length >= 5, String(m.length)); // luật bụp có thể bỏ bụp mà lời + nhạc không che được
    const so = `${ten}: mp4 ${JSON.stringify(m.map((e) => e.tang_db))} vs wav ${JSON.stringify(w.map((e) => e.tang_db))}`;
    for (const [i, e] of m.entries()) {
      assert.ok(Math.abs(e.tang_db - w[i].tang_db) <= 0.5, `${e.loai}@${e.moc} — ${so}`);
      // cùng kết luận ở mọi sự kiện không nằm sát ngưỡng (AAC là nén mất mát: lệch ≤ 0,3 dB là của bộ mã, không phải của phép đo)
      if (Math.abs(w[i].tang_db - w[i].nguong_db) > 0.3) assert.equal(e.co, w[i].co, `${e.loai}@${e.moc} — ${so}`);
    }
    assert.ok(w.filter((e) => Math.abs(e.tang_db - e.nguong_db) > 0.3).length >= w.length - 1, so);
    assert.equal(kq[`${ten}.mp4`].ok, kq[`${ten}.wav`].ok);
  }
  for (const e of kq["khong.mp4"].su_kien) assert.ok(Math.abs(e.tang_db) <= 0.5, `không hiệu ứng mà ${e.loai}@${e.moc} tăng ${e.tang_db}`);
  assert.equal(kq["khong.mp4"].khong_su_kien_nao_noi, true);
  assert.ok(Math.abs(kq["khong.mp4"].tang_khong_che_db) <= 0.3, String(kq["khong.mp4"].tang_khong_che_db));
  assert.ok(kq["co.mp4"].tang_khong_che_db >= 0.5);
  // lib không còn tua trên file xuất: mọi phép đo cửa sổ của kiemTieng chạy trên PCM đã giải mã
  const src = readFileSync(join(REPO, "scripts", "lib", "am-thanh.mjs"), "utf8");
  assert.match(src.slice(src.indexOf("export function kiemTieng")), /giải mã bản xuất/);
});

test("M3 --kiem-tieng: mọi sự kiện đều bị che → không coi là mất lớp hiệu ứng: thoát 0, tat_ca_bi_che", () => {
  // lời ồn trắng to suốt clip, hiệu ứng rất nhỏ (muc_db −20): mọi sự kiện đều bị che
  const a = makeProject({ amThanh: { duyet: "2026-11-24", hieu_ung: { muc_db: -20 } },
    loi: (f) => ff(["-f", "lavfi", "-i", "anoisesrc=d=8:c=white:a=0.45:r=48000:s=5", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]) });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const co = join(a.root, "co.m4a");
  xuat(a.P, 8, true, co);
  const k = run([a.P, "--kiem-tieng", co]);
  const out = lastJson(k.stdout);
  assert.ok(out.su_kien.every((e) => e.bi_che), k.stdout);
  assert.equal(k.status, 0, k.stdout);
  assert.equal(out.ok, true);
  assert.equal(out.tat_ca_bi_che, true);
  assert.equal(out.tang_khong_che_db, null);
  assert.equal(out.khong_su_kien_nao_noi, undefined);
});

test("M2 --kiem-tieng: bi_che tính trên stem hiệu ứng trước giới hạn (cộng lại ha_db); in ha_boi_gioi_han_db; luot/chuong bị hạ quá 6 dB → canh_bao", () => {
  const a = makeProject({ amThanh: { duyet: "2026-11-24", hieu_ung: { muc_db: -12 } },
    loi: (f) => ff(["-f", "lavfi", "-i", "anoisesrc=d=4:c=white:a=0.45:r=48000:s=5", "-af", "apad=whole_dur=6", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]) });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const co = join(a.root, "co.m4a");
  xuat(a.P, 8, true, co);
  const k0 = lastJson(run([a.P, "--kiem-tieng", co]).stdout);
  assert.ok(k0.su_kien.every((e) => e.ha_boi_gioi_han_db >= 0 && e.ha_boi_gioi_han_db < 0.5), JSON.stringify(k0.su_kien));
  assert.equal(k0.canh_bao, undefined);
  assert.equal(k0.su_kien[0].bi_che, true); // luot@0 bị lời che thật
  // giả như bộ giới hạn đã hạ luot@0 16 dB và chuong@2 7 dB: stem trước giới hạn to hơn ngần ấy → che_db giảm đúng ngần ấy, luot@0
  // hết được miễn (bị bộ giới hạn hạ chứ không phải bị lời che) → thiếu, và có cảnh báo
  const jp = join(a.P, "data", "am-thanh.json");
  const j = JSON.parse(readFileSync(jp, "utf8"));
  j.hieu_ung.su_kien[0].ha_db = 16;
  j.hieu_ung.su_kien[1].ha_db = 7;
  j.hieu_ung.su_kien[2].ha_db = 8; // bup: không cảnh báo
  writeFileSync(jp, JSON.stringify(j, null, 2));
  const kr = run([a.P, "--kiem-tieng", co]);
  const k1 = lastJson(kr.stdout);
  assert.deepEqual(k1.su_kien.map((e) => e.ha_boi_gioi_han_db).slice(0, 3), [16, 7, 8]);
  assert.ok(near(k1.su_kien[0].che_db, k0.su_kien[0].che_db - 16, 0.011) && near(k1.su_kien[1].che_db, k0.su_kien[1].che_db - 7, 0.011), JSON.stringify([k0.su_kien, k1.su_kien]));
  assert.equal(k1.canh_bao.length, 2);
  assert.match(k1.canh_bao[0], /^luot@0: bộ giới hạn đã hạ 16,0 dB \(quá 6\)/);
  assert.match(k1.canh_bao[1], /^chuong@2: bộ giới hạn đã hạ 7,0 dB/);
  assert.ok(k0.su_kien[0].che_db - 16 < 2.3, JSON.stringify(k0.su_kien[0])); // mức tăng kỳ vọng ≥ 2 dB
  assert.equal(k1.su_kien[0].bi_che, false);
  assert.deepEqual(k1.thieu, ["luot@0"]);
  assert.equal(kr.status, 3);
  // file không có ha_db (ghi bởi bản trước): đọc được, ha_boi_gioi_han_db null, che_db như đo trên stem
  for (const e of j.hieu_ung.su_kien) delete e.ha_db;
  delete j.hieu_ung.chuan_lai;
  writeFileSync(jp, JSON.stringify(j, null, 2));
  const k2 = lastJson(run([a.P, "--kiem-tieng", co]).stdout);
  assert.ok(k2.su_kien.every((e) => e.ha_boi_gioi_han_db === null));
  for (const [i, e] of k2.su_kien.entries()) assert.ok(near(e.che_db, k0.su_kien[i].che_db, 0.5), `${e.che_db} vs ${k0.su_kien[i].che_db}`);
  assert.equal(k2.ok, true);
});

test("--kiem-tieng không còn khoảng hở ngưỡng: tiếng có mặt đúng như đã trộn nhưng thấp hơn lời + nhạc 2,4–6 dB (kỳ vọng tăng < 2 dB) là bị che, không báo thiếu", () => {
  const a = makeProject({ amThanh: { duyet: "2026-11-24", hieu_ung: { muc_db: -12 } },
    loi: (f) => ff(["-f", "lavfi", "-i", "anoisesrc=d=4:c=white:a=0.45:r=48000:s=5", "-af", "apad=whole_dur=6", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", f]) });
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  const co = join(a.root, "co.m4a");
  xuat(a.P, 8, true, co);
  const k0 = lastJson(run([a.P, "--kiem-tieng", co]).stdout);
  // đưa che_db của luot@0 và chuong@2 về 4,5 và 3,0 (qua ha_db ghi lúc trộn): trước đây rơi vào khoảng hở (không nổi ≥ 2 dB mà
  // cũng không "che ≥ 6") nên bị báo thiếu
  const jp = join(a.P, "data", "am-thanh.json");
  const j = JSON.parse(readFileSync(jp, "utf8"));
  j.hieu_ung.su_kien[0].ha_db = Math.round((k0.su_kien[0].che_db - 4.5) * 100) / 100;
  j.hieu_ung.su_kien[1].ha_db = Math.round((k0.su_kien[1].che_db - 3) * 100) / 100;
  writeFileSync(jp, JSON.stringify(j, null, 2));
  const kr = run([a.P, "--kiem-tieng", co]);
  const k1 = lastJson(kr.stdout);
  assert.ok(near(k1.su_kien[0].che_db, 4.5, 0.02) && near(k1.su_kien[1].che_db, 3, 0.02), kr.stdout);
  assert.ok(near(k1.su_kien[0].ky_vong_db, 1.32, 0.02) && near(k1.su_kien[1].ky_vong_db, 1.76, 0.02), kr.stdout);
  assert.ok(k1.su_kien[0].bi_che && k1.su_kien[1].bi_che);
  assert.deepEqual(k1.thieu, []);
  assert.equal(kr.status, 0, kr.stdout);
});

test("am-thanh.json phiên bản 1 (có ha_them_db, không gioi_han, không dinh_luot): --kiem, --kiem-index, --kiem-tieng vẫn đọc được, không lệch vì phiên bản", () => {
  const a = makeProject();
  const r = run([a.P, "--nhac", a.nhac, "--hieu-ung-dir", a.dir]);
  assert.equal(r.status, 0, r.stderr);
  applyCat(a.P, lastJson(r.stdout).cat_json);
  const jp = join(a.P, "data", "am-thanh.json");
  const j = JSON.parse(readFileSync(jp, "utf8"));
  const { gioi_han, dinh_loi_dbfs, ...v1 } = j;
  v1.phien_ban = 1;
  v1.nhac = { ...j.nhac, ha_them_db: 0 };
  const { dinh_luot, chuan_lai, ...hu } = j.hieu_ung;
  v1.hieu_ung = { ...hu, ha_them_db: 0, su_kien: hu.su_kien.map(({ ha_db, ...e }) => e) };
  writeFileSync(jp, JSON.stringify(v1, null, 2));
  assert.equal(run([a.P, "--kiem"]).status, 0);
  writeFileSync(join(a.P, "index.html"), `<audio\n  id="nhac"\n  src="media/nhac.mp3"\n  data-automation='{"version":1,"lanes":[{"target":"volume","points":[{"t":0,"v":0},{"t":0.5,"v":1}]}]}'\n></audio><audio\n  id="hieu-ung"\n  src="media/hieu-ung.wav"\n></audio>`);
  assert.equal(run([a.P, "--kiem-index"]).status, 0);
  const co = join(a.root, "co.m4a");
  xuat(a.P, 8, true, co);
  const k = run([a.P, "--kiem-tieng", co]);
  assert.equal(k.status, 0, k.stdout);
  assert.equal(lastJson(k.stdout).su_kien.length, 5); // bụp@5 (khoảng nghỉ lời) bị luật bụp bỏ
});
