// Tiếng bụp: công cụ tự chọn theo luật kênh (lỗi 2) và --kiem-tieng chặn bụp nổi hơn nền (lỗi 3).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { suKien, ghiAmThanh, kiemTieng, BUP } from "../scripts/lib/am-thanh.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(REPO, "scripts", "am-thanh.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), "bup-")); roots.push(d); return d; };
const ff = (args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
const bups = (ev) => ev.filter((e) => e.loai === "bup").map((e) => e.moc);
const khoangCach = (xs) => xs.slice(1).map((x, i) => x - xs[i]);

// clip 41 s như 2612-12: cảnh đổi mỗi ~2 s (20 mép), thẻ kết 38,4
const CUT_DAY = {
  duration: 41.47,
  title: { text: "x", start: 0 },
  scenes: [0, 2.3, 4.4, 6.3, 8.3, 9.8, 12.2, 14.4, 16.6, 19, 21.2, 22.9, 24.2, 26.2, 28.2, 29.8, 31.8, 33.4, 35.6, 37.6, 39.6]
    .map((start, i, a) => ({ start, end: a[i + 1] ?? 41.47 })),
  video: [],
  endcard: { start: 38.395 },
};

test("Lỗi 2 suKien: tối đa 7 bụp, hai bụp cách nhau ≥ 2,5 s, không bụp nào trong thẻ kết", () => {
  assert.equal(BUP.toi_da, 7);
  assert.equal(BUP.cach_s, 2.5);
  const b = bups(suKien(CUT_DAY));
  assert.ok(b.length >= 6 && b.length <= 7, `số bụp ${b.length}: ${b}`);
  for (const k of khoangCach(b)) assert.ok(k >= 2.5 - 1e-9, `hai bụp cách ${k} s: ${b}`);
  assert.ok(b.every((m) => m < 38.395), `bụp trong thẻ kết: ${b}`);
  // lướt, chuông kết vẫn giữ
  const ev = suKien(CUT_DAY);
  assert.ok(ev.some((e) => e.loai === "luot" && e.moc === 0) && ev.some((e) => e.loai === "chuong_ket"));
});

test("Lỗi 2 suKien: locBup bỏ bụp (vd. rơi vào khoảng nghỉ lời) TRƯỚC khi giãn cách và giới hạn số", () => {
  const nghi = (m) => m >= 12 && m <= 20; // khoảng nghỉ lời 12–20 s
  const b = bups(suKien(CUT_DAY, { locBup: (m) => !nghi(m) }));
  assert.ok(b.every((m) => !nghi(m)), String(b));
  assert.ok(b.length >= 5, `còn đủ bụp ở chỗ khác: ${b}`);
  for (const k of khoangCach(b)) assert.ok(k >= 2.5 - 1e-9);
});

/** Dự án 20 s: lời 0–8 s và 12–18 s (lặng 8–12), nhạc, bốn file hiệu ứng; cảnh đổi mỗi ~1,5 s. */
function duAn() {
  const root = tmp();
  const P = join(root, "du-an");
  mkdirSync(join(P, "data"), { recursive: true });
  mkdirSync(join(P, "media"), { recursive: true });
  const D = 20;
  const cut = {
    duration: D, title: { text: "x", start: 0 },
    scenes: [0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12.5, 14, 15.5, 17].map((start, i, a) => ({ start, end: a[i + 1] ?? 18.5 })),
    video: [], endcard: { start: 18.5 }, voice: { src: "media/loi.wav" },
  };
  writeFileSync(join(P, "data", "cat.json"), JSON.stringify(cut));
  writeFileSync(join(P, "data", "kenh.json"), JSON.stringify({ ten_kenh: "A", am_thanh: { duyet: "2026-11-24" } }));
  const loi = join(P, "media", "loi.wav");
  ff(["-f", "lavfi", "-i", "anoisesrc=d=8:c=pink:a=0.5:r=48000:s=3", "-f", "lavfi", "-i", "anoisesrc=d=6:c=pink:a=0.5:r=48000:s=4",
    "-filter_complex", "[0:a]tremolo=f=4:d=0.6,loudnorm=I=-16:TP=-2,apad=whole_dur=12[a];[1:a]tremolo=f=4:d=0.6,loudnorm=I=-16:TP=-2[b];[a][b]concat=n=2:v=0:a=1,apad=whole_dur=20",
    "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", loi]);
  const nhac = join(root, "nhac.mp3");
  ff(["-f", "lavfi", "-i", "sine=f=80:d=3:r=48000", "-f", "lavfi", "-i", "sine=f=900:d=3:r=48000", "-filter_complex", "[0:a]volume=0.5[a];[1:a]volume=0.3[b];[a][b]amix=inputs=2:normalize=0", "-ac", "2", "-c:a", "libmp3lame", "-q:a", "2", nhac]);
  const dir = join(root, "am-thanh");
  mkdirSync(dir);
  for (const [name, len] of Object.entries({ luot: 0.3, bup: 0.08, chuong: 0.4, "chuong-ket": 0.5 }))
    ff(["-f", "lavfi", "-i", `anoisesrc=d=${len}:c=white:a=0.5:r=48000:s=11`, "-af", `afade=t=out:st=0:d=${len}`, "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", join(dir, `${name}.wav`)]);
  return { root, P, D, nhac, dir };
}
/** Bản xuất như khuôn: lời + nhạc mờ + hiệu ứng, wav PCM. */
function xuat(P, D, out) {
  ff(["-f", "wav", "-i", join(P, "media", "loi.wav"), "-i", join(P, "media", "nhac.mp3"), "-f", "wav", "-i", join(P, "media", "hieu-ung.wav"),
    "-filter_complex", `[0:a]pan=stereo|c0=c0|c1=c0,apad,atrim=0:${D}[v];[1:a]atrim=0:${D},afade=t=in:d=0.5,afade=t=out:st=${D - 1.5}:d=1.5[m];[v][m][2:a]amix=inputs=3:normalize=0:duration=first[x]`,
    "-map", "[x]", "-c:a", "pcm_s16le", out]);
}

test("Lỗi 2 ghiAmThanh: bụp không rơi vào khoảng nghỉ lời, cách nhau ≥ 2,5 s, mỗi bụp hạ 10–13 dB; --kiem-tieng che_db ≥ 0", () => {
  const a = duAn();
  const r = ghiAmThanh({ P: a.P, nhac: a.nhac, hieuUngDir: a.dir });
  assert.equal(r.ok, true);
  const rec = JSON.parse(readFileSync(join(a.P, "data", "am-thanh.json"), "utf8"));
  const bb = rec.hieu_ung.su_kien.filter((e) => e.loai === "bup");
  const moc = bb.map((e) => e.moc);
  assert.ok(moc.length >= 2 && moc.length <= 7, String(moc));
  assert.ok(moc.every((m) => m < 8 || m > 12.3), `bụp trong khoảng nghỉ lời 8–12 s: ${moc}`);
  for (const k of khoangCach(moc)) assert.ok(k >= 2.5 - 1e-9, String(moc));
  for (const e of bb) assert.ok(e.ha_muc_db >= 10 && e.ha_muc_db <= 13, JSON.stringify(e));
  const f = join(a.root, "xuat.wav");
  xuat(a.P, a.D, f);
  const k = kiemTieng({ P: a.P, file: f });
  for (const e of k.su_kien.filter((x) => x.loai === "bup")) assert.ok(e.che_db >= 0, JSON.stringify(e));
  assert.equal(k.ok, true, JSON.stringify(k));
});

test("Lỗi 3 --kiem-tieng: bụp có che_db < 0 → thoát khác 0, nêu rõ sự kiện; luot/chuong_ket che_db âm không chặn", () => {
  const a = duAn();
  const r = ghiAmThanh({ P: a.P, nhac: a.nhac, hieuUngDir: a.dir });
  assert.equal(r.ok, true);
  // chèn tay một bụp to vào khoảng nghỉ lời (10 s) như bản trộn tay cũ
  const stem = join(a.P, "media", "hieu-ung.wav"), cu = join(a.root, "hu-cu.wav");
  execFileSync("cp", [stem, cu]);
  ff(["-f", "wav", "-i", cu, "-f", "wav", "-i", join(a.dir, "bup.wav"), "-filter_complex", "[1:a]adelay=10000:all=1[b];[0:a][b]amix=inputs=2:normalize=0:duration=first", "-c:a", "pcm_s16le", stem]);
  const jp = join(a.P, "data", "am-thanh.json");
  const rec = JSON.parse(readFileSync(jp, "utf8"));
  rec.hieu_ung.su_kien.push({ loai: "bup", moc: 10, bat_dau: 10, ha_db: 0 });
  rec.hieu_ung.su_kien.sort((x, y) => x.moc - y.moc);
  writeFileSync(jp, JSON.stringify(rec, null, 2));
  const f = join(a.root, "xuat.wav");
  xuat(a.P, a.D, f);
  const k = spawnSync(process.execPath, [CLI, a.P, "--kiem-tieng", f], { encoding: "utf8" });
  assert.notEqual(k.status, 0, k.stdout);
  const out = JSON.parse(k.stdout.trim().split("\n").pop());
  assert.equal(out.ok, false);
  assert.deepEqual(out.bup_noi.map((x) => x.split(" ")[0]), ["bup@10"]);
  assert.match(k.stderr, /bup@10/);
  // chỉ bụp bị chặn: tiếng bắt buộc có che_db âm vẫn không vào bup_noi
  assert.ok(out.su_kien.some((e) => e.loai !== "bup" && e.che_db < 0), "cần ít nhất một tiếng bắt buộc che_db âm để kiểm");
});
