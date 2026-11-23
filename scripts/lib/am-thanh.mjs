import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDrivePath } from "./risk-frames.mjs";

export const SAMPLE_RATE = 48000;
/** Cấu hình mặc định của kenh.json.am_thanh (mẫu chủ kênh đã nghe và chọn). */
export const DEFAULTS = Object.freeze({ nhac: Object.freeze({ khi_nghi_db: 2, loc_tram_hz: 120 }), hieu_ung: Object.freeze({ muc_db: -5 }) });
/**
 * Hạ nhạc khi đang nói (sidechaincompress, khoá = media/loi.wav mono ở mức nguyên). Hằng số lấy từ mẫu đã duyệt: mẫu dùng khoá
 * thấp hơn 3 dB với ngưỡng 0,045; khoá ở mức nguyên thì ngưỡng tương ứng là 0,045 × √2 ≈ 0,0636. Không đưa vào kenh.json.
 */
export const SIDECHAIN = Object.freeze({ threshold: 0.0636, ratio: 2.2, attack: 20, release: 450, knee: 6 });
/** Dải loa điện thoại dùng để đo mức lời và nhạc. */
export const BAND = "highpass=f=300,lowpass=f=6000";
/** Chống vỡ tiếng: đỉnh thật của bản trộn thử không quá −1 dBFS; hạ hiệu ứng tối đa 6 dB, rồi nhạc tối đa 3 dB, mỗi bước bội 0,5 dB. */
export const PEAK_MAX = -1;
export const SFX_CUT_MAX = 6;
export const MUSIC_CUT_MAX = 3;
/** Tên file hiệu ứng trong <docsDir>/am-thanh/ theo loại tiếng. */
export const SFX_FILES = Object.freeze({ luot: "luot.wav", bup: "bup.wav", chuong: "chuong.wav", chuong_ket: "chuong-ket.wav" });
const ORDER = ["luot", "bup", "chuong", "chuong_ket"];
/** Hai mốc cách nhau trong ngần này (giây) coi là cùng một mốc (lướt át bụp, mép cảnh quay liền nhau). */
const SAME = 0.05;
/** Bụp cách sự kiện đứng trước dưới ngần này (giây) thì bỏ. */
const SPARSE = 1.0;
const PEAK_WINDOW = 0.05;
export const BO_QUA = { bo_qua: "kenh.json chưa có am_thanh.duyet" };

/** Gợi ý định dạng cho file .wav: tiếng sine đều có thể làm ffmpeg đoán nhầm là mpegts. */
const inWav = (file) => (/\.wav$/i.test(file) ? ["-f", "wav"] : []);
const r3 = (x) => Math.round(x * 1000) / 1000;
const r2 = (x) => Math.round(x * 100) / 100;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const fail = (m) => new Error(m);
const tail = (s) => String(s).split("\n").filter(Boolean).slice(-3).join(" ");

/**
 * Cấu hình âm thanh của kênh: null khi chưa có am_thanh hay chưa có duyet (dùng cách cũ); có thì điền mặc định.
 * Sai dạng hay ngoài khoảng → ném lỗi.
 */
export function docAmThanh(kenh) {
  const a = kenh && typeof kenh === "object" ? kenh.am_thanh : null;
  if (a == null || typeof a !== "object" || a.duyet == null) return null;
  if (typeof a.duyet !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(a.duyet)) throw fail(`kenh.json: am_thanh.duyet phải là ngày dạng YYYY-MM-DD, đang là ${JSON.stringify(a.duyet)}.`);
  const part = (k) => {
    if (a[k] == null) return {};
    if (typeof a[k] !== "object" || Array.isArray(a[k])) throw fail(`kenh.json: am_thanh.${k} phải là object.`);
    return a[k];
  };
  const nhac = part("nhac"), hu = part("hieu_ung");
  const pick = (o, k, def, lo, hi, where) => {
    const v = o[k] == null ? def : o[k];
    if (!isNum(v) || v < lo || v > hi) throw fail(`kenh.json: am_thanh.${where}.${k} phải là số trong ${lo}..${hi}, đang là ${JSON.stringify(o[k])}.`);
    return v;
  };
  return {
    duyet: a.duyet,
    nhac: { khi_nghi_db: pick(nhac, "khi_nghi_db", DEFAULTS.nhac.khi_nghi_db, 0, 12, "nhac"), loc_tram_hz: pick(nhac, "loc_tram_hz", DEFAULTS.nhac.loc_tram_hz, 60, 300, "nhac") },
    hieu_ung: { muc_db: pick(hu, "muc_db", DEFAULTS.hieu_ung.muc_db, -20, 0, "hieu_ung") },
  };
}

const stats = (cut) => (Array.isArray(cut.stat) ? cut.stat : cut.stat && typeof cut.stat === "object" ? [cut.stat] : []);

/** Các trường cat.json dùng để tính hai stem (đổi trường khác như tap, captions không bắt trộn lại). */
export function catFields(cut) {
  return {
    duration: cut.duration ?? null,
    title_start: cut.title && typeof cut.title === "object" ? cut.title.start ?? null : null,
    video: Array.isArray(cut.video) ? cut.video : [],
    scenes_start: Array.isArray(cut.scenes) ? cut.scenes.map((s) => (s && typeof s === "object" ? s.start ?? null : null)) : [],
    stat: cut.stat ?? null,
    endcard_start: cut.endcard && typeof cut.endcard === "object" ? cut.endcard.start ?? null : null,
  };
}

/**
 * Sự kiện tiếng hiệu ứng từ mốc của cat.json, sắp theo mốc: [{loai, moc, bat_dau}].
 *  - luot: title.start; mép video[] trong (0, D) mà bên kia không phải một đoạn video[] liền kề; endcard.start. Đặt để đỉnh năng lượng
 *    của file (`dinh.luot`, giây) rơi đúng mốc.
 *  - bup: scenes[i].start (i ≥ 1) và mép giữa hai đoạn video[] liền nhau; đúng mốc.
 *  - chuong: mỗi stat.start (object hay mảng), mốc + 0,05.  chuong_ket: endcard.start, mốc + 0,10.
 * Luật thưa: bụp trùng mốc lướt (±0,05) bị bỏ; bụp cách sự kiện đứng trước (theo mốc, mọi loại đã giữ) dưới 1,0 s bị bỏ.
 * Lướt, chuông, chuông kết không bao giờ bị bỏ (trùng mốc cùng loại thì chỉ một).
 */
export function suKien(cut, { dinh = {} } = {}) {
  const D = cut.duration;
  const inside = (t) => isNum(t) && t > 1e-6 && t < D - 1e-6;
  const luot = [], bup = [], chuong = [], ket = [];
  if (cut.title && typeof cut.title === "object" && isNum(cut.title.start)) luot.push(cut.title.start);
  const vids = (Array.isArray(cut.video) ? cut.video : []).filter((v) => v && isNum(v.at) && isNum(v.in) && isNum(v.out));
  const ends = vids.map((v) => v.at + v.out - v.in);
  for (const [i, v] of vids.entries()) {
    for (const [t, other] of [[v.at, (j) => ends[j]], [ends[i], (j) => vids[j].at]]) {
      if (!inside(t)) continue;
      const joined = vids.some((_, j) => j !== i && Math.abs(other(j) - t) <= SAME);
      (joined ? bup : luot).push(r3(t));
    }
  }
  const ec = cut.endcard && typeof cut.endcard === "object" && isNum(cut.endcard.start) ? cut.endcard.start : null;
  if (ec !== null) { luot.push(ec); ket.push(ec); }
  (Array.isArray(cut.scenes) ? cut.scenes : []).forEach((s, i) => { if (i >= 1 && s && isNum(s.start) && inside(s.start)) bup.push(s.start); });
  for (const s of stats(cut)) if (s && isNum(s.start)) chuong.push(s.start);

  const uniq = (xs) => [...xs].sort((a, b) => a - b).filter((x, i, a) => i === 0 || x - a[i - 1] > SAME);
  const L = uniq(luot), C = uniq(chuong), K = uniq(ket);
  const others = [...L, ...C, ...K];
  const keptBup = [];
  for (const m of uniq(bup)) {
    if (L.some((x) => Math.abs(x - m) <= SAME)) continue;
    const prev = Math.max(-Infinity, ...others.filter((x) => x <= m + 1e-9), ...keptBup.filter((x) => x < m - 1e-9));
    if (m - prev < SPARSE - 1e-9) continue;
    keptBup.push(m);
  }
  const off = isNum(dinh.luot) ? dinh.luot : 0;
  const ev = [
    ...L.map((m) => ({ loai: "luot", moc: m, bat_dau: r3(Math.max(0, m - off)) })),
    ...keptBup.map((m) => ({ loai: "bup", moc: m, bat_dau: r3(m) })),
    ...C.map((m) => ({ loai: "chuong", moc: m, bat_dau: r3(m + 0.05) })),
    ...K.map((m) => ({ loai: "chuong_ket", moc: m, bat_dau: r3(m + 0.1) })),
  ];
  return ev.sort((a, b) => a.moc - b.moc || ORDER.indexOf(a.loai) - ORDER.indexOf(b.loai));
}

/** Đọc file thành mẫu f32 48 kHz, `ch` kênh (mono → stereo chép nguyên mức ra hai kênh). */
function decode(file, ch = 1) {
  const pr = spawnSync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", file], { encoding: "utf8" });
  const src = Number(String(pr.stdout).trim()) || 1;
  const af = ch === 2 && src === 1 ? ["-af", "pan=stereo|c0=c0|c1=c0"] : [];
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", ...inWav(file), "-i", file, ...af, "-f", "f32le", "-ac", String(ch), "-ar", String(SAMPLE_RATE), "pipe:1"], { maxBuffer: Infinity });
  if (r.status !== 0) throw fail(`Không đọc được ${file}: ${tail(r.stderr)}`);
  return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length));
}

/** Giây bắt đầu của cửa sổ RMS 50 ms lớn nhất trong file (trượt từng 1 ms, gộp kênh). */
export function dinhNangLuong(file) {
  const a = decode(file, 1);
  const W = Math.round(PEAK_WINDOW * SAMPLE_RATE), H = SAMPLE_RATE / 1000;
  if (a.length <= W) return 0;
  const sq = new Float64Array(a.length + 1);
  for (let i = 0; i < a.length; i++) sq[i + 1] = sq[i] + a[i] * a[i];
  let best = -1, at = 0;
  for (let s = 0; s + W <= a.length; s += H) {
    const e = sq[s + W] - sq[s];
    if (e > best + 1e-12) { best = e; at = s; }
  }
  return r3(at / SAMPLE_RATE);
}

/** mean_volume (dB) ở dải 300 Hz–6 kHz; `ss`/`t` chọn cửa sổ. */
export function bandMean(file, { ss, t } = {}) {
  const win = ss != null ? ["-ss", String(ss), "-t", String(t)] : [];
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...win, ...inWav(file), "-i", file, "-af", `${BAND},volumedetect`, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  const m = /mean_volume:\s*(-?[\d.]+|-inf)/.exec(String(r.stderr));
  if (!m) throw fail(`Không đo được mức của ${file}: ${tail(r.stderr)}`);
  return m[1] === "-inf" ? -120 : Number(m[1]);
}

const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const shaJson = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const ff = (args, what) => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { maxBuffer: 1 << 26 });
  if (r.status !== 0) throw fail(`ffmpeg ${what} lỗi: ${tail(r.stderr)}`);
};
const probeDuration = (file) => {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  return Number(String(r.stdout).trim());
};

/** Đường mờ đầu/cuối nap-cat đặt cho nhạc. */
export const fades = (D) => ({ fin: Math.min(0.5, D / 4), fout: Math.min(1.5, D / 4) });

/** Ghi stem nhạc: nhạc đã lọc (`loc`, dài D) cộng `gain` dB, hạ khi nói theo khoá `loi`. Không mờ đầu cuối (nap-cat làm). */
function writeMusic(loc, loi, D, gain, out) {
  const s = SIDECHAIN;
  const part = `${out}.part.mp3`;
  try { ff([...inWav(loc), "-i", loc, ...inWav(loi), "-i", loi, "-filter_complex",
    `[0:a]volume=${gain.toFixed(2)}dB[m];[1:a]aformat=sample_rates=${SAMPLE_RATE}:channel_layouts=mono,apad,atrim=0:${D}[k];` +
    `[m][k]sidechaincompress=threshold=${s.threshold}:ratio=${s.ratio}:attack=${s.attack}:release=${s.release}:knee=${s.knee}[o]`,
    "-map", "[o]", "-t", String(D), "-ac", "2", "-ar", String(SAMPLE_RATE), "-c:a", "libmp3lame", "-q:a", "2", "-f", "mp3", part], "ghi nhạc"); } catch (e) { rmSync(part, { force: true }); throw e; }
  renameSync(part, out);
}

/** Ghi stem hiệu ứng: stereo 48 kHz dài đúng D, mỗi sự kiện chép file của loại đó vào `bat_dau`, nhân `gainDb`. */
function writeSfx(events, sources, D, gainDb, out) {
  const n = Math.round(D * SAMPLE_RATE);
  const buf = new Float32Array(n * 2);
  const g = 10 ** (gainDb / 20);
  for (const e of events) {
    const src = sources[e.loai];
    const at = Math.round(e.bat_dau * SAMPLE_RATE) * 2;
    for (let i = 0; i < src.length && at + i < buf.length; i++) buf[at + i] += src[i] * g;
  }
  const part = `${out}.part.wav`;
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "f32le", "-ar", String(SAMPLE_RATE), "-ac", "2", "-i", "pipe:0", "-c:a", "pcm_s16le", "-f", "wav", part],
    { input: Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength), maxBuffer: 1 << 26 });
  if (r.status !== 0) { rmSync(part, { force: true }); throw fail(`ffmpeg ghi hiệu ứng lỗi: ${tail(r.stderr)}`); }
  renameSync(part, out);
}

/**
 * Trộn thử (không ghi file): lời mono phát cả hai kênh ở mức nguyên + nhạc có đường mờ như nap-cat + hiệu ứng.
 * Trả {peak (true peak dBFS), lufs (Integrated)}.
 */
export function measureMix({ loi, nhac, sfx, D }) {
  const { fin, fout } = fades(D);
  const inputs = [loi, nhac, ...(sfx ? [sfx] : [])].flatMap((f) => [...inWav(f), "-i", f]);
  const st = `aformat=sample_fmts=flt:sample_rates=${SAMPLE_RATE}`;
  const graph = [
    `[0:a]${st}:channel_layouts=mono,pan=stereo|c0=c0|c1=c0,apad,atrim=0:${D}[v]`,
    `[1:a]${st}:channel_layouts=stereo,atrim=0:${D},afade=t=in:st=0:d=${r3(fin)},afade=t=out:st=${r3(D - fout)}:d=${r3(fout)}[m]`,
    ...(sfx ? [`[2:a]${st}:channel_layouts=stereo,atrim=0:${D}[s]`] : []),
    `[v][m]${sfx ? "[s]" : ""}amix=inputs=${sfx ? 3 : 2}:normalize=0:duration=first,ebur128=peak=true[o]`,
  ].join(";");
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...inputs, "-filter_complex", graph, "-map", "[o]", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 });
  const err = String(r.stderr);
  const sum = err.slice(err.lastIndexOf("Summary:"));
  const I = /I:\s*(-?[\d.]+|-inf)\s*LUFS/.exec(sum);
  const P = /True peak:\s*Peak:\s*(-?[\d.]+|-inf)\s*dBFS/.exec(sum);
  if (r.status !== 0 || !I || !P) throw fail(`Không đo được bản trộn thử: ${tail(err)}`);
  const num = (x) => (x === "-inf" ? -120 : Number(x));
  return { peak: num(P[1]), lufs: num(I[1]) };
}

const roundUpHalf = (x) => Math.ceil(x * 2 - 1e-9) / 2;

function readProject(P) {
  const read = (f, label) => {
    if (!existsSync(f)) throw fail(`Không có ${label}: ${f}`);
    try { return JSON.parse(readFileSync(f, "utf8")); } catch (e) { throw fail(`${label} (${f}) không phải JSON hợp lệ: ${e.message}`); }
  };
  const kenhPath = join(P, "data", "kenh.json");
  const kenh = existsSync(kenhPath) ? read(kenhPath, "file kênh") : {};
  return { kenh, cfg: docAmThanh(kenh), read };
}

/** Dò file hiệu ứng trong `dir`: {files: {loai: đường dẫn}, thieu: [loai]}. Không có thư mục → mọi loại thiếu. */
function scanSfx(dir) {
  const files = {}, thieu = [];
  for (const loai of ORDER) {
    const f = dir ? join(dir, SFX_FILES[loai]) : null;
    if (f && existsSync(f) && statSync(f).isFile()) files[loai] = f;
    else thieu.push(loai);
  }
  return { files, thieu };
}

/**
 * Ghi hai stem âm thanh cho dự án P (media/nhac.mp3, media/hieu-ung.wav) và data/am-thanh.json.
 * Kênh chưa có am_thanh.duyet → trả BO_QUA, không ghi gì. Không sửa cat.json: trả `cat_json` = hai khối phải ghi vào cat.json.
 */
export function ghiAmThanh({ P, nhac, hieuUngDir, forbid = [], warn = () => {} } = {}) {
  if (!P) throw fail("Thiếu thư mục dự án");
  P = resolve(P);
  if (isDrivePath(P, forbid)) throw fail(`Từ chối dự án nằm trong Drive/CloudStorage: ${P}. Dự án phải ở trong workDir.`);
  const { kenh, cfg, read } = readProject(P);
  if (!cfg) return BO_QUA;
  if (!nhac || !existsSync(nhac) || !statSync(nhac).isFile()) throw fail(`Không thấy file nhạc: ${nhac}`);
  const cut = read(join(P, "data", "cat.json"), "file cắt");
  const D = cut.duration;
  if (!isNum(D) || D <= 0) throw fail("cat.json: duration phải là số giây > 0");
  const loi = join(P, "media", "loi.wav");
  if (!existsSync(loi)) throw fail(`Không có lời: ${loi}`);
  const outNhac = join(P, "media", "nhac.mp3"), outSfx = join(P, "media", "hieu-ung.wav");

  const tmp = mkdtempSync(join(tmpdir(), "am-thanh-"));
  try {
    // 1. nhạc: lặp, cắt đúng D, lọc trầm
    const loc = join(tmp, "nhac-loc.wav");
    ff(["-stream_loop", "-1", "-i", nhac, "-t", String(D), "-vn", "-af", `aformat=sample_fmts=flt:sample_rates=${SAMPLE_RATE}:channel_layouts=stereo,highpass=f=${cfg.nhac.loc_tram_hz}`, "-c:a", "pcm_f32le", loc], "lọc nhạc");
    // 2–3. mức cộng
    const V = bandMean(loi), M = bandMean(loc);
    const g = r2(V - cfg.nhac.khi_nghi_db - M);

    // hiệu ứng
    const dir = hieuUngDir ? resolve(hieuUngDir) : null;
    const { files, thieu } = scanSfx(dir && existsSync(dir) ? dir : null);
    if (dir && existsSync(dir)) for (const l of thieu) warn(`thiếu ${join(dir, SFX_FILES[l])} — bỏ tiếng ${l}.`);
    else if (dir) warn(`không có thư mục hiệu ứng ${dir} — clip không có tiếng hiệu ứng.`);
    const dinh = files.luot ? { luot: dinhNangLuong(files.luot) } : {};
    const events = suKien(cut, { dinh }).filter((e) => files[e.loai] && e.bat_dau < D);
    const sources = Object.fromEntries(Object.entries(files).map(([l, f]) => [l, decode(f, 2)]));
    const hasSfx = events.length > 0;

    let sfxCut = 0, musicCut = 0;
    const write = () => {
      writeMusic(loc, loi, D, g - musicCut, outNhac);
      if (hasSfx) writeSfx(events, sources, D, cfg.hieu_ung.muc_db - sfxCut, outSfx);
    };
    mkdirSync(join(P, "media"), { recursive: true });
    write();
    let mix = measureMix({ loi, nhac: outNhac, sfx: hasSfx ? outSfx : null, D });
    // chống vỡ tiếng: hạ hiệu ứng trước (≤ 6 dB), rồi nhạc (≤ 3 dB)
    while (mix.peak > PEAK_MAX && hasSfx && sfxCut < SFX_CUT_MAX) {
      sfxCut = Math.min(SFX_CUT_MAX, sfxCut + roundUpHalf(mix.peak - PEAK_MAX));
      writeSfx(events, sources, D, cfg.hieu_ung.muc_db - sfxCut, outSfx);
      mix = measureMix({ loi, nhac: outNhac, sfx: outSfx, D });
    }
    while (mix.peak > PEAK_MAX && musicCut < MUSIC_CUT_MAX) {
      musicCut = Math.min(MUSIC_CUT_MAX, musicCut + roundUpHalf(mix.peak - PEAK_MAX));
      writeMusic(loc, loi, D, g - musicCut, outNhac);
      mix = measureMix({ loi, nhac: outNhac, sfx: hasSfx ? outSfx : null, D });
    }
    if (mix.peak > PEAK_MAX)
      throw fail(`bản trộn thử vẫn đỉnh ${mix.peak} dBFS (> ${PEAK_MAX}) sau khi hạ hiệu ứng ${sfxCut} dB và nhạc ${musicCut} dB — lời tự nó quá to; kiểm lại media/loi.wav.`);

    // nhạc thấp hơn lời bao nhiêu khi đang nói: 0 → hết lời (bỏ 1,5 s cuối clip)
    const win = Math.min(probeDuration(loi), D - 1.5);
    const duoi = win > 0 ? r2(bandMean(loi, { ss: 0, t: win }) - bandMean(outNhac, { ss: 0, t: win })) : null;

    const rec = {
      phien_ban: 1,
      nhac: { nguon: resolve(nhac), nguonSha256: sha(nhac), g_db: g, V_db: V, M_db: M, duoi_loi_khi_noi_db: duoi, ha_them_db: musicCut, stemSha256: sha(outNhac) },
      hieu_ung: {
        thu_muc: dir, muc_db: cfg.hieu_ung.muc_db, ha_them_db: sfxCut, su_kien: events, thieu,
        fileSha256: Object.fromEntries(Object.entries(files).map(([l, f]) => [l, sha(f)])),
        ...(hasSfx ? { stemSha256: sha(outSfx) } : {}),
      },
      loiSha256: sha(loi),
      catSha256: shaJson(catFields(cut)),
      am_thanh: kenh.am_thanh,
      dinh_tron_dbfs: mix.peak,
      lufs_tron: mix.lufs,
    };
    const jp = join(P, "data", "am-thanh.json");
    writeFileSync(`${jp}.part`, `${JSON.stringify(rec, null, 2)}\n`);
    renameSync(`${jp}.part`, jp);
    return {
      ok: true,
      cat_json: { music: { src: "media/nhac.mp3", tron: true }, sfx: hasSfx ? { src: "media/hieu-ung.wav" } : null },
      nhac: { g_db: g, duoi_loi_khi_noi_db: duoi, ha_them_db: musicCut },
      hieu_ung: { so_su_kien: events.length, thieu, ha_them_db: sfxCut },
      dinh_tron_dbfs: mix.peak,
      lufs_tron: mix.lufs,
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Kiểm hai stem còn khớp đầu vào: sha của lời, nhạc nguồn, file hiệu ứng, các trường cat.json, cấu hình am_thanh (sau khi điền
 * mặc định) so với data/am-thanh.json; hai stem tồn tại và chưa bị ghi đè. Trả BO_QUA, {ok:true} hoặc {ok:false, lech:[…]}.
 */
export function kiemAmThanh({ P } = {}) {
  P = resolve(P);
  const { cfg, read } = readProject(P);
  if (!cfg) return BO_QUA;
  const jp = join(P, "data", "am-thanh.json");
  if (!existsSync(jp)) return { ok: false, lech: ["chưa có data/am-thanh.json — chưa chạy am-thanh.mjs"] };
  const rec = read(jp, "data/am-thanh.json");
  const lech = [];
  const same = (file, want, label) => {
    if (!existsSync(file)) lech.push(`${label}: không có file ${file}`);
    else if (sha(file) !== want) lech.push(`${label}: đã đổi (${file})`);
  };
  same(join(P, "media", "loi.wav"), rec.loiSha256, "loi.wav");
  same(rec.nhac?.nguon ?? "", rec.nhac?.nguonSha256, "nhạc nguồn");
  same(join(P, "media", "nhac.mp3"), rec.nhac?.stemSha256, "media/nhac.mp3");
  const cut = read(join(P, "data", "cat.json"), "file cắt");
  if (shaJson(catFields(cut)) !== rec.catSha256) lech.push("cat.json: mốc hay độ dài đã đổi");
  let old = null;
  try { old = docAmThanh({ am_thanh: rec.am_thanh }); } catch {}
  const strip = (c) => c && { nhac: c.nhac, hieu_ung: c.hieu_ung };
  if (JSON.stringify(strip(old)) !== JSON.stringify(strip(cfg))) lech.push("kenh.json: cấu hình am_thanh đã đổi");
  const hu = rec.hieu_ung ?? {};
  const { files } = scanSfx(hu.thu_muc && existsSync(hu.thu_muc) ? hu.thu_muc : null);
  const want = hu.fileSha256 ?? {};
  for (const l of ORDER) {
    if (!files[l] && !want[l]) continue;
    if (!files[l]) lech.push(`hiệu ứng ${l}: không còn file ${join(hu.thu_muc ?? "", SFX_FILES[l])}`);
    else if (!want[l]) lech.push(`hiệu ứng ${l}: có file mới ${files[l]}`);
    else if (sha(files[l]) !== want[l]) lech.push(`hiệu ứng ${l}: file đã đổi`);
  }
  if (hu.stemSha256) same(join(P, "media", "hieu-ung.wav"), hu.stemSha256, "media/hieu-ung.wav");
  return lech.length ? { ok: false, lech } : { ok: true };
}
