import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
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

/** am_thanh có `duyet` là chuỗi không rỗng (cùng một cách hiểu với cảnh báo của nap-cat). Sai dạng ngày thì docAmThanh báo lỗi. */
export const daDuyet = (a) => !!a && typeof a === "object" && a.duyet != null && a.duyet !== "";

/**
 * Cấu hình âm thanh của kênh: null khi chưa có am_thanh hay chưa có duyet (dùng cách cũ); có thì điền mặc định.
 * Sai dạng hay ngoài khoảng → ném lỗi.
 */
export function docAmThanh(kenh) {
  const a = kenh && typeof kenh === "object" ? kenh.am_thanh : null;
  if (a == null || typeof a !== "object" || !daDuyet(a)) return null;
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
    video: Array.isArray(cut.video) ? cut.video.map((v) => (v && typeof v === "object" ? [v.at ?? null, v.in ?? null, v.out ?? null] : null)) : [],
    scenes_start: Array.isArray(cut.scenes) ? cut.scenes.map((s) => (s && typeof s === "object" ? s.start ?? null : null)) : [],
    stat_start: stats(cut).map((x) => (x && typeof x === "object" ? x.start ?? null : null)),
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
  const pr = spawnSync("ffprobe", ["-v", "error", ...inWav(file), "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", file], { encoding: "utf8" });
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
  const r = spawnSync("ffprobe", ["-v", "error", ...inWav(file), "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  return Number(String(r.stdout).trim());
};

/** Đường mờ đầu/cuối nap-cat đặt cho nhạc. */
export const fades = (D) => ({ fin: Math.min(0.5, D / 4), fout: Math.min(1.5, D / 4) });

/** Ghi stem nhạc: nhạc đã lọc (`loc`, dài D) cộng `gain` dB, hạ khi nói theo khoá `loi`. Không mờ đầu cuối (nap-cat làm). */
/** Chuỗi lọc hạ nhạc khi nói (đầu vào [m] nhạc, [k] khoá lời; ra [o]). */
export function sidechainFilter(s = SIDECHAIN) {
  return `[m][k]sidechaincompress=threshold=${s.threshold}:ratio=${s.ratio}:attack=${s.attack}:release=${s.release}:knee=${s.knee}[o]`;
}

function writeMusic(loc, loi, D, gain, out) {
  const part = `${out}.part.mp3`;
  try { ff([...inWav(loc), "-i", loc, ...inWav(loi), "-i", loi, "-filter_complex",
    `[0:a]volume=${gain.toFixed(2)}dB[m];[1:a]aformat=sample_rates=${SAMPLE_RATE}:channel_layouts=mono,apad,atrim=0:${D}[k];` +
    sidechainFilter(),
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

/** Đồ thị trộn thử (lời + nhạc mờ như nap-cat + hiệu ứng) kết ở nhãn [x]; trả {inputs, graph}. */
function mixGraph({ loi, nhac, sfx, D }) {
  const { fin, fout } = fades(D);
  const inputs = [loi, nhac, ...(sfx ? [sfx] : [])].flatMap((f) => [...inWav(f), "-i", f]);
  const st = `aformat=sample_fmts=flt:sample_rates=${SAMPLE_RATE}`;
  const graph = [
    `[0:a]${st}:channel_layouts=mono,pan=stereo|c0=c0|c1=c0,apad,atrim=0:${D}[v]`,
    `[1:a]${st}:channel_layouts=stereo,atrim=0:${D},afade=t=in:st=0:d=${r3(fin)},afade=t=out:st=${r3(D - fout)}:d=${r3(fout)}[m]`,
    ...(sfx ? [`[2:a]${st}:channel_layouts=stereo,atrim=0:${D}[s]`] : []),
    `[v][m]${sfx ? "[s]" : ""}amix=inputs=${sfx ? 3 : 2}:normalize=0:duration=first[x]`,
  ].join(";");
  return { inputs, graph };
}

/**
 * Trộn thử (không ghi file): lời mono phát cả hai kênh ở mức nguyên + nhạc có đường mờ như nap-cat + hiệu ứng.
 * Trả {peak (true peak dBFS), lufs (Integrated)}.
 */
export function measureMix({ loi, nhac, sfx, D }) {
  const { inputs, graph: g0 } = mixGraph({ loi, nhac, sfx, D });
  const graph = `${g0};[x]ebur128=peak=true[o]`;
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

/** Nhạc ở dải đo thấp tới mức phải cộng quá ngần này (dB) thì coi là nhạc không có tiếng ở dải loa điện thoại. */
export const GAIN_MAX = 20;

/**
 * Ghi hai stem âm thanh cho dự án P (media/nhac.mp3, media/hieu-ung.wav) và data/am-thanh.json.
 * Kênh chưa có am_thanh.duyet → trả BO_QUA, không ghi gì. Hai stem được dựng và đo trong thư mục tạm; chỉ khi trộn thử đạt mới
 * chuyển vào media/ cùng lúc với am-thanh.json, nên lỗi giữa chừng (kể cả thoát 1) để dự án y như trước. Lần chạy không có hiệu ứng
 * thì xoá media/hieu-ung.wav cũ (file do chính lệnh này ghi). Không sửa cat.json: trả `cat_json` = hai khối phải ghi vào cat.json.
 */
export function ghiAmThanh({ P, nhac, hieuUngDir, forbid = [], warn = () => {} } = {}) {
  if (!P) throw fail("Thiếu thư mục dự án");
  P = resolve(P);
  if (isDrivePath(P, forbid)) throw fail(`Từ chối dự án nằm trong Drive/CloudStorage: ${P}. Dự án phải ở trong workDir.`);
  const { kenh, cfg, read } = readProject(P);
  if (!cfg) return BO_QUA;
  if (!nhac || !existsSync(nhac) || !statSync(nhac).isFile()) throw fail(`Không thấy file nhạc: ${nhac}`);
  const outNhac = join(P, "media", "nhac.mp3"), outSfx = join(P, "media", "hieu-ung.wav");
  if (resolve(nhac) === outNhac) throw fail(`--nhac không được là ${outNhac} (đó là stem lệnh này ghi ra): dùng file nhạc nguồn trong <docsDir>/nhac/.`);
  const cut = read(join(P, "data", "cat.json"), "file cắt");
  const D = cut.duration;
  if (!isNum(D) || D <= 0) throw fail("cat.json: duration phải là số giây > 0");
  const loi = join(P, "media", "loi.wav");
  if (!existsSync(loi)) throw fail(`Không có lời: ${loi}`);

  const tmp = mkdtempSync(join(tmpdir(), "am-thanh-"));
  try {
    // 1. nhạc: lặp, cắt đúng D, lọc trầm
    const loc = join(tmp, "nhac-loc.wav");
    ff(["-stream_loop", "-1", "-i", nhac, "-t", String(D), "-vn", "-af", `aformat=sample_fmts=flt:sample_rates=${SAMPLE_RATE}:channel_layouts=stereo,highpass=f=${cfg.nhac.loc_tram_hz}`, "-c:a", "pcm_f32le", loc], "lọc nhạc");
    // 2–3. mức cộng
    const V = bandMean(loi), M = bandMean(loc);
    const g = r2(V - cfg.nhac.khi_nghi_db - M);
    if (g > GAIN_MAX)
      throw fail(`nhạc ${nhac} gần như không có tiếng ở dải loa điện thoại 300 Hz–6 kHz (M = ${M} dB, lời V = ${V} dB, phải cộng ${g} dB > ${GAIN_MAX}): chọn bài nhạc khác, hoặc hạ loc_tram_hz.`);

    // hiệu ứng
    const dir = hieuUngDir ? resolve(hieuUngDir) : null;
    const { files, thieu } = scanSfx(dir && existsSync(dir) ? dir : null);
    if (dir && existsSync(dir)) for (const l of thieu) warn(`thiếu ${join(dir, SFX_FILES[l])} — bỏ tiếng ${l}.`);
    else if (dir) warn(`không có thư mục hiệu ứng ${dir} — clip không có tiếng hiệu ứng.`);
    const dinh = files.luot ? { luot: dinhNangLuong(files.luot) } : {};
    const events = suKien(cut, { dinh }).filter((e) => files[e.loai] && e.bat_dau < D);
    const sources = Object.fromEntries(Object.entries(files).map(([l, f]) => [l, decode(f, 2)]));
    const hasSfx = events.length > 0;

    // dựng và đo trong thư mục tạm
    const tNhac = join(tmp, "nhac.mp3"), tSfx = join(tmp, "hieu-ung.wav");
    let sfxCut = 0, musicCut = 0;
    writeMusic(loc, loi, D, g, tNhac);
    if (hasSfx) writeSfx(events, sources, D, cfg.hieu_ung.muc_db, tSfx);
    const measure = () => measureMix({ loi, nhac: tNhac, sfx: hasSfx ? tSfx : null, D });
    let mix = measure();
    // chống vỡ tiếng: hạ hiệu ứng trước (≤ 6 dB), rồi nhạc (≤ 3 dB)
    while (mix.peak > PEAK_MAX && hasSfx && sfxCut < SFX_CUT_MAX) {
      sfxCut = Math.min(SFX_CUT_MAX, sfxCut + roundUpHalf(mix.peak - PEAK_MAX));
      writeSfx(events, sources, D, cfg.hieu_ung.muc_db - sfxCut, tSfx);
      mix = measure();
    }
    while (mix.peak > PEAK_MAX && musicCut < MUSIC_CUT_MAX) {
      musicCut = Math.min(MUSIC_CUT_MAX, musicCut + roundUpHalf(mix.peak - PEAK_MAX));
      writeMusic(loc, loi, D, g - musicCut, tNhac);
      mix = measure();
    }
    if (mix.peak > PEAK_MAX)
      throw fail(`bản trộn thử vẫn đỉnh ${mix.peak} dBFS (> ${PEAK_MAX}) sau khi hạ hiệu ứng ${sfxCut} dB và nhạc ${musicCut} dB — lời tự nó quá to; kiểm lại media/loi.wav. Chưa ghi gì vào dự án.`);

    // nhạc thấp hơn lời bao nhiêu khi đang nói: 0 → hết lời (bỏ 1,5 s cuối clip); clip quá ngắn → null
    const win = Math.min(probeDuration(loi), D - 1.5);
    const duoi = win > 0 ? r2(bandMean(loi, { ss: 0, t: win }) - bandMean(tNhac, { ss: 0, t: win })) : null;

    const rec = {
      phien_ban: 1,
      nhac: { nguon: resolve(nhac), nguonSha256: sha(nhac), g_db: g, V_db: V, M_db: M, duoi_loi_khi_noi_db: duoi, ha_them_db: musicCut, stemSha256: sha(tNhac) },
      hieu_ung: {
        thu_muc: dir, muc_db: cfg.hieu_ung.muc_db, ha_them_db: sfxCut, ...(isNum(dinh.luot) ? { dinh_luot: dinh.luot } : {}), su_kien: events, thieu,
        fileSha256: Object.fromEntries(Object.entries(files).map(([l, f]) => [l, sha(f)])),
        ...(hasSfx ? { stemSha256: sha(tSfx) } : {}),
      },
      loiSha256: sha(loi),
      catSha256: shaJson(catFields(cut)),
      am_thanh: kenh.am_thanh,
      dinh_tron_dbfs: mix.peak,
      lufs_tron: mix.lufs,
    };
    // đạt: chép vào cạnh đích (cùng ổ) rồi đổi tên, json ghi sau cùng
    mkdirSync(join(P, "media"), { recursive: true });
    const jp = join(P, "data", "am-thanh.json");
    const moves = [[tNhac, outNhac], ...(hasSfx ? [[tSfx, outSfx]] : [])];
    for (const [a, b] of moves) copyFileSync(a, `${b}.part`);
    writeFileSync(`${jp}.part`, `${JSON.stringify(rec, null, 2)}\n`);
    for (const [, b] of moves) renameSync(`${b}.part`, b);
    if (!hasSfx) rmSync(outSfx, { force: true });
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
    for (const f of [outNhac, outSfx, join(P, "data", "am-thanh.json")]) rmSync(`${f}.part`, { force: true });
  }
}

/**
 * Kiểm hai stem còn khớp đầu vào: sha của lời, nhạc nguồn, file hiệu ứng, các trường cat.json, cấu hình am_thanh (sau khi điền
 * mặc định) so với data/am-thanh.json; hai stem tồn tại, chưa bị ghi đè; cat.json khai đúng hai khối (music.tron, sfx có ↔ có stem).
 * Trả BO_QUA, {ok:true}, {ok:false, lech:[…]} (đã đổi: phải trộn lại) hoặc {ok:false, chua_kiem_duoc:[…]} (không đọc được nhạc
 * nguồn hay thư mục hiệu ứng, vd. Drive chưa đồng bộ; chỉ khi không có lệch nào khác).
 */
export function kiemAmThanh({ P } = {}) {
  P = resolve(P);
  const { cfg, read } = readProject(P);
  if (!cfg) return BO_QUA;
  const jp = join(P, "data", "am-thanh.json");
  if (!existsSync(jp)) return { ok: false, lech: ["chưa có data/am-thanh.json — chưa chạy am-thanh.mjs"] };
  const rec = read(jp, "data/am-thanh.json");
  const lech = [], chua = [];
  const same = (file, want, label) => {
    if (!existsSync(file)) lech.push(`${label}: không có file ${file}`);
    else if (sha(file) !== want) lech.push(`${label}: đã đổi (${file})`);
  };
  same(join(P, "media", "loi.wav"), rec.loiSha256, "loi.wav");
  const nguon = rec.nhac?.nguon;
  if (!nguon || !existsSync(nguon)) chua.push(`không đọc được nhạc nguồn ${nguon} (Drive chưa đồng bộ?)`);
  else if (sha(nguon) !== rec.nhac?.nguonSha256) lech.push(`nhạc nguồn: đã đổi (${nguon})`);
  same(join(P, "media", "nhac.mp3"), rec.nhac?.stemSha256, "media/nhac.mp3");
  const cut = read(join(P, "data", "cat.json"), "file cắt");
  if (shaJson(catFields(cut)) !== rec.catSha256) lech.push("cat.json: mốc hay độ dài đã đổi");
  let old = null;
  try { old = docAmThanh({ am_thanh: rec.am_thanh }); } catch {}
  const strip = (c) => c && { nhac: c.nhac, hieu_ung: c.hieu_ung };
  if (JSON.stringify(strip(old)) !== JSON.stringify(strip(cfg))) lech.push("kenh.json: cấu hình am_thanh đã đổi");
  const hu = rec.hieu_ung ?? {};
  if (hu.thu_muc && !existsSync(hu.thu_muc)) chua.push(`không đọc được thư mục hiệu ứng ${hu.thu_muc} (Drive chưa đồng bộ?)`);
  else {
    const { files } = scanSfx(hu.thu_muc || null);
    const want = hu.fileSha256 ?? {};
    for (const l of ORDER) {
      if (!files[l] && !want[l]) continue;
      if (!files[l]) lech.push(`hiệu ứng ${l}: không còn file ${join(hu.thu_muc ?? "", SFX_FILES[l])}`);
      else if (!want[l]) lech.push(`hiệu ứng ${l}: có file mới ${files[l]}`);
      else if (sha(files[l]) !== want[l]) lech.push(`hiệu ứng ${l}: file đã đổi`);
    }
  }
  const sfxFile = join(P, "media", "hieu-ung.wav");
  if (hu.stemSha256) same(sfxFile, hu.stemSha256, "media/hieu-ung.wav");
  else if (existsSync(sfxFile)) lech.push("media/hieu-ung.wav: còn file cũ mà lần trộn này không có hiệu ứng");
  // cat.json phải khai đúng hai khối lệnh in ra
  const music = cut.music && typeof cut.music === "object" ? cut.music : null;
  if (!music || music.tron !== true || music.src !== "media/nhac.mp3") lech.push(`cat.json: music phải là {"src": "media/nhac.mp3", "tron": true}, đang là ${JSON.stringify(cut.music ?? null)}`);
  const sfx = cut.sfx && typeof cut.sfx === "object" ? cut.sfx : null;
  if (hu.stemSha256 && (!sfx || sfx.src !== "media/hieu-ung.wav")) lech.push(`cat.json: thiếu "sfx": {"src": "media/hieu-ung.wav"} (lần trộn có hiệu ứng)`);
  if (!hu.stemSha256 && cut.sfx != null) lech.push("cat.json: còn khối sfx mà lần trộn này không có hiệu ứng — bỏ khối sfx");
  if (lech.length) return { ok: false, lech };
  if (chua.length) return { ok: false, chua_kiem_duoc: chua };
  return { ok: true };
}

const unAttr = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/**
 * Sau nap-cat: index.html của dự án phát đúng stem đã trộn. Kênh chưa duyệt → BO_QUA. Cần `<audio id="nhac">` có đường âm lượng
 * lên tới 1 (0 dB; công cụ cũ không biết `tron` phát ở −19 dB), và `<audio id="hieu-ung">` khi và chỉ khi cat.json có sfx.
 * Trả {ok:true} hoặc {ok:false, lech:[…]}.
 */
export function kiemIndex({ P } = {}) {
  P = resolve(P);
  const { cfg, read } = readProject(P);
  if (!cfg) return BO_QUA;
  const idx = join(P, "index.html");
  if (!existsSync(idx)) return { ok: false, lech: [`không có ${idx}`] };
  const html = readFileSync(idx, "utf8");
  const cut = read(join(P, "data", "cat.json"), "file cắt");
  const lech = [];
  const nhac = /<audio\s+id="nhac"[^>]*>/.exec(html);
  if (!nhac) lech.push('index.html: không có <audio id="nhac">');
  else {
    const a = /data-automation='([^']*)'/.exec(nhac[0]);
    let vmax = null;
    try { vmax = Math.max(...JSON.parse(unAttr(a[1])).lanes.filter((l) => l.target === "volume").flatMap((l) => l.points.map((x) => x.v))); } catch {}
    if (!(vmax >= 0.999)) lech.push(`index.html: nhạc phát ở âm lượng đỉnh ${vmax} thay vì 1 — tools/nap-cat.mjs của dự án cũ không biết music.tron: chép lại từ khuôn rồi chạy lại nap-cat`);
  }
  const hu = /<audio\s+id="hieu-ung"[^>]*>/.exec(html);
  if (cut.sfx != null && !hu) lech.push('index.html: cat.json có sfx mà không có <audio id="hieu-ung"> — tools/nap-cat.mjs cũ: chép lại từ khuôn rồi chạy lại nap-cat');
  if (cut.sfx == null && hu) lech.push('index.html: còn <audio id="hieu-ung"> mà cat.json không có sfx — chạy lại nap-cat');
  return lech.length ? { ok: false, lech } : { ok: true };
}

/** Tiếng hiệu ứng có ở mốc khi năng lượng dải 2–8 kHz của bản xuất cao hơn bản tham chiếu (lời + nhạc, không hiệu ứng) ít nhất ngần này. */
export const TIENG_DB = 2;
const HF = "highpass=f=2000,lowpass=f=8000";

/**
 * Cửa sổ đo của một sự kiện: lướt quanh đỉnh năng lượng thật của file (bat_dau + dinhLuot ± 0,05 s; ở giây 0 đỉnh rơi sau mốc vì
 * không đặt được trước 0), loại khác 0,1 s từ lúc bắt đầu.
 */
export const cuaSo = (e, dinhLuot = 0) => (e.loai === "luot" ? { ss: r3(Math.max(0, e.bat_dau + dinhLuot - 0.05)), t: 0.1 } : { ss: e.bat_dau, t: 0.1 });

/**
 * Kiểm duyệt: tại mỗi sự kiện của data/am-thanh.json, bản xuất `file` có tiếng hiệu ứng không. So năng lượng dải 2–8 kHz của
 * `file` với bản tham chiếu dựng lại từ media/loi.wav + media/nhac.mp3 (mờ như nap-cat, không hiệu ứng) ở cùng cửa sổ, nên lời hay
 * nhạc đang to ở đó không bị tính nhầm là hiệu ứng, và lướt ở giây 0 cũng đo được. Bắt buộc với luot và chuong; bup, chuong_ket chỉ báo.
 * Trả BO_QUA, {ok, su_kien:[{loai, moc, tang_db, co}], thieu:[…]}.
 */
export function kiemTieng({ P, file } = {}) {
  P = resolve(P);
  const { cfg, read } = readProject(P);
  if (!cfg) return BO_QUA;
  if (!file || !existsSync(file)) throw fail(`Không có file cần kiểm: ${file}`);
  const rec = read(join(P, "data", "am-thanh.json"), "data/am-thanh.json");
  const cut = read(join(P, "data", "cat.json"), "file cắt");
  const ev = rec.hieu_ung?.su_kien ?? [];
  const tmp = mkdtempSync(join(tmpdir(), "am-thanh-kiem-"));
  try {
    const ref = join(tmp, "tham-chieu.wav");
    const { inputs, graph } = mixGraph({ loi: join(P, "media", "loi.wav"), nhac: join(P, "media", "nhac.mp3"), sfx: null, D: cut.duration });
    ff([...inputs, "-filter_complex", graph, "-map", "[x]", "-c:a", "pcm_f32le", ref], "dựng bản tham chiếu");
    const lv = (f, { ss, t }) => {
      const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-ss", String(ss), "-t", String(t), ...inWav(f), "-i", f, "-vn", "-af", `${HF},volumedetect`, "-f", "null", "-"], { encoding: "utf8" });
      const m = /mean_volume:\s*(-?[\d.]+)/.exec(String(r.stderr));
      return m ? Number(m[1]) : -120;
    };
    const su_kien = ev.map((e) => {
      const w = cuaSo(e, rec.hieu_ung?.dinh_luot ?? 0);
      const tang = r2(lv(file, w) - lv(ref, w));
      return { loai: e.loai, moc: e.moc, tang_db: tang, co: tang >= TIENG_DB };
    });
    const thieu = su_kien.filter((e) => !e.co && (e.loai === "luot" || e.loai === "chuong")).map((e) => `${e.loai}@${e.moc}`);
    return { ok: thieu.length === 0, su_kien, thieu };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
