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
/** Chống vỡ tiếng: đỉnh thật của bản trộn thử không quá −1 dBFS. */
export const PEAK_MAX = -1;
/**
 * Giới hạn tại chỗ trên nền (nhạc + hiệu ứng; lời không đổi): trần mẫu bắt đầu ở −1,5 dBFS (chừa 0,5 dB cho đỉnh giữa hai mẫu và
 * cho AAC; tiêu chí vẫn là đỉnh thật trộn thử ≤ PEAK_MAX), nhìn trước 2 ms, nhả 50 ms. Trộn thử còn vượt thì hạ trần đúng bằng
 * phần vượt đo được + 0,1 dB, tối đa 6 vòng. Sau khi hạ, đường bao dưới −6 dB quá 5% độ dài clip thì coi là nền bị ép quá nhiều.
 */
export const LIMITER = Object.freeze({ tran_dau_dbfs: -1.5, them_db: 0.1, so_lan_ha_tran_max: 6, nhin_truoc_ms: 2, nha_ms: 50, ep_sau_db: 6, ep_toi_da_ti_le: 0.05 });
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
/** Thời gian tối đa cho một lệnh ffmpeg/ffprobe (ms). */
export const FF_TIMEOUT = 120000;
/**
 * Mọi lệnh ffmpeg/ffprobe đi qua đây: mảng đối số, `-nostdin`, stdin không thừa kế (không bơm dữ liệu qua pipe — PCM đi qua file
 * tạm), có giờ chót; hết giờ thì dừng hẳn và báo lỗi rõ.
 */
function sp(cmd, args, { encoding, what = cmd } = {}) {
  const r = spawnSync(cmd, cmd === "ffmpeg" ? ["-nostdin", ...args] : args, {
    stdio: ["ignore", "pipe", "pipe"], timeout: FF_TIMEOUT, killSignal: "SIGKILL", maxBuffer: Infinity, ...(encoding ? { encoding } : {}),
  });
  if (r.error && r.error.code === "ETIMEDOUT") throw fail(`${cmd} (${what}) quá ${FF_TIMEOUT / 1000} s không xong — đã dừng; chạy lại, còn treo thì báo lỗi.`);
  if (r.error) throw fail(`không chạy được ${cmd} (${what}): ${r.error.message}`);
  return r;
}
const fmtDb = (x) => x.toFixed(1).replace(".", ",").replace("-", "−");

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
  const pr = sp("ffprobe", ["-v", "error", ...inWav(file), "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", file], { encoding: "utf8", what: `đọc ${file}` });
  const src = Number(String(pr.stdout).trim()) || 1;
  const af = ch === 2 && src === 1 ? ["-af", "pan=stereo|c0=c0|c1=c0"] : [];
  const r = sp("ffmpeg", ["-hide_banner", "-loglevel", "error", ...inWav(file), "-i", file, ...af, "-f", "f32le", "-ac", String(ch), "-ar", String(SAMPLE_RATE), "pipe:1"], { what: `đọc ${file}` });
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
  const r = sp("ffmpeg", ["-hide_banner", "-nostats", ...win, ...inWav(file), "-i", file, "-af", `${BAND},volumedetect`, "-f", "null", "-"], { encoding: "utf8", what: `đo mức ${file}` });
  const m = /mean_volume:\s*(-?[\d.]+|-inf)/.exec(String(r.stderr));
  if (!m) throw fail(`Không đo được mức của ${file}: ${tail(r.stderr)}`);
  return m[1] === "-inf" ? -120 : Number(m[1]);
}

const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const shaJson = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const ff = (args, what) => {
  const r = sp("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { what });
  if (r.status !== 0) throw fail(`ffmpeg ${what} lỗi: ${tail(r.stderr)}`);
};
const probeDuration = (file) => {
  const r = sp("ffprobe", ["-v", "error", ...inWav(file), "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8", what: `đọc độ dài ${file}` });
  return Number(String(r.stdout).trim());
};

/** Đường mờ đầu/cuối nap-cat đặt cho nhạc. */
export const fades = (D) => ({ fin: Math.min(0.5, D / 4), fout: Math.min(1.5, D / 4) });

/** Chuỗi lọc hạ nhạc khi nói (đầu vào [m] nhạc, [k] khoá lời; ra [o]). */
export function sidechainFilter(s = SIDECHAIN) {
  return `[m][k]sidechaincompress=threshold=${s.threshold}:ratio=${s.ratio}:attack=${s.attack}:release=${s.release}:knee=${s.knee}[o]`;
}

/** Đối số ffmpeg dựng nhạc: nhạc đã lọc (`loc`, dài D) cộng `gain` dB, hạ khi nói theo khoá `loi`. Không mờ đầu cuối (nap-cat làm). */
const musicArgs = (loc, loi, D, gain) => [...inWav(loc), "-i", loc, ...inWav(loi), "-i", loi, "-filter_complex",
  `[0:a]volume=${gain.toFixed(2)}dB[m];[1:a]aformat=sample_rates=${SAMPLE_RATE}:channel_layouts=mono,apad,atrim=0:${D}[k];` + sidechainFilter(),
  "-map", "[o]", "-t", String(D), "-ac", "2", "-ar", String(SAMPLE_RATE)];

/** Ghi stem nhạc mp3 một bước từ đồ thị (đường không cần giới hạn: giữ y từng byte như trước khi có bộ giới hạn). */
function writeMusic(loc, loi, D, gain, out) {
  const part = `${out}.part.mp3`;
  try { ff([...musicArgs(loc, loi, D, gain), "-c:a", "libmp3lame", "-q:a", "2", "-f", "mp3", part], "ghi nhạc"); } catch (e) { rmSync(part, { force: true }); throw e; }
  renameSync(part, out);
}

/** Mẫu f32 stereo của nhạc trước khi mã hoá (cùng đồ thị với writeMusic), qua file tạm. */
function renderMusic(loc, loi, D, gain, tmp) {
  const f = join(tmp, "nhac-tho.f32");
  ff([...musicArgs(loc, loi, D, gain), "-c:a", "pcm_f32le", "-f", "f32le", f], "dựng nhạc");
  const b = readFileSync(f);
  rmSync(f, { force: true });
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}

/** Mã hoá mẫu f32 stereo (qua file tạm, không qua stdin) ra mp3 q2 hoặc wav s16. */
function encodeF32(buf, out, kind) {
  const raw = `${out}.f32`, part = `${out}.part.${kind}`;
  try {
    writeFileSync(raw, Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength));
    ff(["-f", "f32le", "-ar", String(SAMPLE_RATE), "-ac", "2", "-i", raw, ...(kind === "mp3" ? ["-c:a", "libmp3lame", "-q:a", "2", "-f", "mp3"] : ["-c:a", "pcm_s16le", "-f", "wav"]), part],
      kind === "mp3" ? "ghi nhạc" : "ghi hiệu ứng");
    renameSync(part, out);
  } finally {
    rmSync(raw, { force: true });
    rmSync(part, { force: true });
  }
}

/** Mẫu f32 stereo của lớp hiệu ứng: dài đúng D, mỗi sự kiện chép file của loại đó vào `bat_dau`, nhân `gainDb`. */
function buildSfx(events, sources, D, gainDb) {
  const n = Math.round(D * SAMPLE_RATE);
  const buf = new Float32Array(n * 2);
  const g = 10 ** (gainDb / 20);
  for (const e of events) {
    const src = sources[e.loai];
    const at = Math.round(e.bat_dau * SAMPLE_RATE) * 2;
    for (let i = 0; i < src.length && at + i < buf.length; i++) buf[at + i] += src[i] * g;
  }
  return buf;
}

/**
 * Hệ số cần ở mỗi mẫu (kênh tệ hơn) để |v + k·b| ≤ T: 1 nếu đã ≤ T, 0 nếu riêng lời đã ≥ T, còn lại k lớn nhất trong [0, 1].
 * `v` lời mono (n mẫu), `b` nền stereo xen kẽ (2n mẫu).
 */
export function heSoCan(v, b, T) {
  const n = b.length / 2;
  const need = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const vi = i < v.length ? v[i] : 0;
    let k = 1;
    for (let c = 0; c < 2; c++) {
      const x = b[2 * i + c];
      if (Math.abs(vi + x) <= T) continue;
      if (Math.abs(vi) >= T) { k = 0; break; }
      const kc = x > 0 ? (T - vi) / x : (-T - vi) / x;
      k = Math.min(k, Math.max(0, kc));
    }
    need[i] = k;
  }
  return need;
}

/**
 * Đường bao từ hệ số cần: nhìn trước `nhin` mẫu (xuống dốc kịp tới chỗ cần), nhả `nha` mẫu (lên lại 1); không mẫu nào cao hơn hệ
 * số cần.
 */
export function duongBao(need, { nhin = Math.round((LIMITER.nhin_truoc_ms / 1000) * SAMPLE_RATE), nha = Math.round((LIMITER.nha_ms / 1000) * SAMPLE_RATE) } = {}) {
  const n = need.length, env = new Float64Array(n);
  let next = 1;
  for (let i = n - 1; i >= 0; i--) { next = Math.min(need[i], next + 1 / nhin); env[i] = next; }
  let prev = 1;
  for (let i = 0; i < n; i++) { prev = Math.min(env[i], prev + 1 / nha); env[i] = prev; }
  return env;
}

/** Đường mờ nap-cat của nhạc ở mẫu i (tuyến tính, cùng số với trộn thử). */
function fadeGain(i, D) {
  const { fin, fout } = fades(D);
  const t = i / SAMPLE_RATE, a = r3(fin), b = r3(fout), st = r3(D - b);
  let g = 1;
  if (a > 0 && t < a) g = t / a;
  if (b > 0 && t >= st) g = Math.min(g, Math.max(0, (D - t) / b));
  return g;
}

/** Số đo của đường bao: hạ sâu nhất (dB), tổng thời gian bị hạ quá 0,1 dB và quá `ep_sau_db` (giây). */
function thongKeBao(env) {
  let min = 1, cnt = 0, sau = 0;
  const lim = 10 ** (-0.1 / 20), limSau = 10 ** (-LIMITER.ep_sau_db / 20);
  for (let i = 0; i < env.length; i++) { if (env[i] < min) min = env[i]; if (env[i] < lim) cnt++; if (env[i] < limSau) sau++; }
  return { ha_sau_nhat_db: min >= 1 ? 0 : r2(Math.min(120, -20 * Math.log10(Math.max(min, 1e-6)))), thoi_gian_bi_ha_s: r3(cnt / SAMPLE_RATE), sau_s: r3(sau / SAMPLE_RATE) };
}

/** Nền danh định ở mỗi mẫu: nhạc (f32 stereo, trước mã hoá) nhân đường mờ nap-cat + hiệu ứng; thiếu phần nào thì coi là 0. */
export function nenDanhDinh({ nhac = null, hieuUng = null, D }) {
  const n = Math.round(D * SAMPLE_RATE);
  const b = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const fg = nhac ? fadeGain(i, D) : 0;
    for (let c = 0; c < 2; c++) {
      const j = 2 * i + c;
      b[j] = (nhac && j < nhac.length ? nhac[j] * fg : 0) + (hieuUng ? hieuUng[j] : 0);
    }
  }
  return b;
}

/**
 * Thông báo thoát 1 khi hết vòng hạ trần mà trộn thử còn vượt: đổ cho hiệu ứng khi riêng stem hiệu ứng (danh định) có đỉnh thật
 * > PEAK_MAX hay cao hơn đỉnh mẫu của nó ≥ 1 dB (tiếng nhiều cao tần, đỉnh nằm giữa các mẫu); còn lại là thông báo chung.
 * (Đỉnh của riêng lời đã chặn trước, có thông báo riêng.)
 */
export function thongBaoVo({ peak, lan, tranDb, dinhRieng, dinhSfx }) {
  const chiTiet = `(trộn thử đỉnh thật ${fmtDb(peak)} dBFS > ${fmtDb(PEAK_MAX)} sau ${lan} lần hạ trần tới ${fmtDb(tranDb)} dBFS; đỉnh của riêng lời ${fmtDb(dinhRieng)} dBFS). Chưa ghi gì vào dự án.`;
  if (dinhSfx && (dinhSfx.that > PEAK_MAX || dinhSfx.that - dinhSfx.mau >= 1))
    return `đỉnh thật của riêng stem hiệu ứng là ${fmtDb(dinhSfx.that)} dBFS (đỉnh mẫu ${fmtDb(dinhSfx.mau)}): tiếng hiệu ứng nhiều cao tần có đỉnh nằm giữa các mẫu — hạ \`am_thanh.hieu_ung.muc_db\` hoặc chuẩn file hiệu ứng theo đỉnh thật (true peak) −1 dBFS ${chiTiet}`;
  return `bản trộn thử vẫn vỡ tiếng sau khi giới hạn nền ${chiTiet} Báo chủ kênh; không tự đổi mức.`;
}

/** Đồ thị trộn thử (lời + nhạc mờ như nap-cat nếu có + hiệu ứng nếu có) kết ở nhãn [x]; trả {inputs, graph}. */
function mixGraph({ loi, nhac, sfx, D }) {
  const { fin, fout } = fades(D);
  const inputs = [loi, ...(nhac ? [nhac] : []), ...(sfx ? [sfx] : [])].flatMap((f) => [...inWav(f), "-i", f]);
  const st = `aformat=sample_fmts=flt:sample_rates=${SAMPLE_RATE}`;
  const si = nhac ? 2 : 1;
  const labels = ["[v]", ...(nhac ? ["[m]"] : []), ...(sfx ? ["[s]"] : [])];
  const graph = [
    `[0:a]${st}:channel_layouts=mono,pan=stereo|c0=c0|c1=c0,apad,atrim=0:${D}[v]`,
    ...(nhac ? [`[1:a]${st}:channel_layouts=stereo,atrim=0:${D},afade=t=in:st=0:d=${r3(fin)},afade=t=out:st=${r3(D - fout)}:d=${r3(fout)}[m]`] : []),
    ...(sfx ? [`[${si}:a]${st}:channel_layouts=stereo,atrim=0:${D}[s]`] : []),
    labels.length > 1 ? `${labels.join("")}amix=inputs=${labels.length}:normalize=0:duration=first[x]` : "[v]anull[x]",
  ].join(";");
  return { inputs, graph };
}

/** ebur128 (true peak + Integrated) trên đồ thị kết ở [x]. */
function ebur(inputs, graph, what) {
  const r = sp("ffmpeg", ["-hide_banner", "-nostats", ...inputs, "-filter_complex", `${graph};[x]ebur128=peak=true[o]`, "-map", "[o]", "-f", "null", "-"], { encoding: "utf8", what });
  const err = String(r.stderr);
  const sum = err.slice(err.lastIndexOf("Summary:"));
  const I = /I:\s*(-?[\d.]+|-inf)\s*LUFS/.exec(sum);
  const P = /True peak:\s*Peak:\s*(-?[\d.]+|-inf)\s*dBFS/.exec(sum);
  if (r.status !== 0 || !I || !P) throw fail(`Không đo được ${what}: ${tail(err)}`);
  const num = (x) => (x === "-inf" ? -120 : Number(x));
  return { peak: num(P[1]), lufs: num(I[1]) };
}

/**
 * Trộn thử (không ghi file): lời mono phát cả hai kênh ở mức nguyên + nhạc có đường mờ như nap-cat + hiệu ứng.
 * Trả {peak (true peak dBFS), lufs (Integrated)}.
 */
export function measureMix({ loi, nhac, sfx, D }) {
  const { inputs, graph } = mixGraph({ loi, nhac, sfx, D });
  return ebur(inputs, graph, "bản trộn thử");
}

/** Đỉnh thật (dBFS) của riêng lời. */
export function dinhLoi(loi) {
  return ebur([...inWav(loi), "-i", loi], "[0:a]anull[x]", `đỉnh của ${loi}`).peak;
}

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
 * Kênh chưa có am_thanh.duyet → trả BO_QUA, không ghi gì. Clip không nhạc (không có `nhac` và cat.json có `"music": null`) → chỉ
 * lớp hiệu ứng (hoặc không gì), am-thanh.json có `nhac: null`.
 * Chống vỡ tiếng: riêng lời phải có đỉnh thật ≤ −1 dBFS; nền (nhạc + hiệu ứng) được giới hạn tại chỗ (LIMITER) để trộn thử ≤ −1.
 * Không mẫu nào cần hạ thì hai stem y từng byte như dựng thẳng.
 * Hai stem được dựng và đo trong thư mục tạm; chỉ khi trộn thử đạt mới chuyển vào media/ cùng lúc với am-thanh.json, nên lỗi giữa
 * chừng (kể cả thoát 1) để dự án y như trước. Lần chạy không có hiệu ứng thì xoá media/hieu-ung.wav cũ (file do chính lệnh này ghi).
 * Không sửa cat.json: trả `cat_json` = hai khối phải ghi vào cat.json.
 */
export function ghiAmThanh({ P, nhac, hieuUngDir, forbid = [], warn = () => {}, toiDaVong = LIMITER.so_lan_ha_tran_max } = {}) {
  if (!P) throw fail("Thiếu thư mục dự án");
  P = resolve(P);
  if (isDrivePath(P, forbid)) throw fail(`Từ chối dự án nằm trong Drive/CloudStorage: ${P}. Dự án phải ở trong workDir.`);
  const { kenh, cfg, read } = readProject(P);
  if (!cfg) return BO_QUA;
  const outNhac = join(P, "media", "nhac.mp3"), outSfx = join(P, "media", "hieu-ung.wav");
  const cut = read(join(P, "data", "cat.json"), "file cắt");
  const coNhac = !(nhac == null && cut.music === null);
  if (coNhac) {
    if (!nhac || !existsSync(nhac) || !statSync(nhac).isFile()) throw fail(`Không thấy file nhạc: ${nhac} (clip không nhạc: cat.json phải có "music": null và bỏ --nhac)`);
    if (resolve(nhac) === outNhac) throw fail(`--nhac không được là ${outNhac} (đó là stem lệnh này ghi ra): dùng file nhạc nguồn trong <docsDir>/nhac/.`);
  }
  const D = cut.duration;
  if (!isNum(D) || D <= 0) throw fail("cat.json: duration phải là số giây > 0");
  const loi = join(P, "media", "loi.wav");
  if (!existsSync(loi)) throw fail(`Không có lời: ${loi}`);
  const dinhRieng = dinhLoi(loi);
  if (dinhRieng > PEAK_MAX)
    throw fail(`đỉnh của riêng lời là ${fmtDb(dinhRieng)} dBFS, phải ≤ ${fmtDb(PEAK_MAX)}; chuẩn lại đỉnh \`media/loi.wav\` rồi chạy lại. Chưa ghi gì vào dự án.`);

  const tmp = mkdtempSync(join(tmpdir(), "am-thanh-"));
  try {
    // 1–3. nhạc: lặp, cắt đúng D, lọc trầm; mức cộng
    let loc = null, V = null, M = null, g = null;
    if (coNhac) {
      loc = join(tmp, "nhac-loc.wav");
      // nhạc ngắn hơn clip phải lặp: lặp thẳng file mp3 thì mỗi vòng hụt phần đệm đầu của bộ mã (≈ 0,02 s), clip 60 s lặp bài 3 s
      // hụt gần nửa giây → giải mã ra wav trước rồi mới lặp. Nhạc dài hơn clip giữ đúng lệnh cũ (stem y từng byte như trước).
      let vao = nhac;
      if (!(probeDuration(nhac) >= D)) { vao = join(tmp, "nhac-nguon.wav"); ff(["-i", nhac, "-vn", "-c:a", "pcm_f32le", vao], "giải mã nhạc"); }
      ff(["-stream_loop", "-1", ...inWav(vao), "-i", vao, "-t", String(D), "-vn", "-af", `aformat=sample_fmts=flt:sample_rates=${SAMPLE_RATE}:channel_layouts=stereo,highpass=f=${cfg.nhac.loc_tram_hz}`, "-c:a", "pcm_f32le", loc], "lọc nhạc");
      V = bandMean(loi); M = bandMean(loc);
      g = r2(V - cfg.nhac.khi_nghi_db - M);
      if (g > GAIN_MAX)
        throw fail(`nhạc ${nhac} gần như không có tiếng ở dải loa điện thoại 300 Hz–6 kHz (M = ${M} dB, lời V = ${V} dB, phải cộng ${g} dB > ${GAIN_MAX}): chọn bài nhạc khác, hoặc hạ loc_tram_hz.`);
    }

    // hiệu ứng
    const dir = hieuUngDir ? resolve(hieuUngDir) : null;
    const { files, thieu } = scanSfx(dir && existsSync(dir) ? dir : null);
    if (dir && existsSync(dir)) for (const l of thieu) warn(`thiếu ${join(dir, SFX_FILES[l])} — bỏ tiếng ${l}.`);
    else if (dir) warn(`không có thư mục hiệu ứng ${dir} — clip không có tiếng hiệu ứng.`);
    const dinh = files.luot ? { luot: dinhNangLuong(files.luot) } : {};
    const events = suKien(cut, { dinh }).filter((e) => files[e.loai] && e.bat_dau < D);
    const sources = Object.fromEntries(Object.entries(files).map(([l, f]) => [l, decode(f, 2)]));
    const hasSfx = events.length > 0;

    // dựng ở mức danh định
    const tNhac = join(tmp, "nhac.mp3"), tSfx = join(tmp, "hieu-ung.wav");
    const n = Math.round(D * SAMPLE_RATE);
    const sfxBuf = hasSfx ? buildSfx(events, sources, D, cfg.hieu_ung.muc_db) : null;
    if (coNhac) writeMusic(loc, loi, D, g, tNhac);
    if (hasSfx) encodeF32(sfxBuf, tSfx, "wav");
    const measure = () => measureMix({ loi, nhac: coNhac ? tNhac : null, sfx: hasSfx ? tSfx : null, D });

    // giới hạn tại chỗ trên nền: b = nhạc·mờ + hiệu ứng; lời v giữ nguyên
    let gioi_han = { tran_dbfs: LIMITER.tran_dau_dbfs, so_lan_ha_tran: 0, ha_sau_nhat_db: 0, thoi_gian_bi_ha_s: 0 };
    let mix = null;
    if (coNhac || hasSfx) {
      const musBuf = coNhac ? renderMusic(loc, loi, D, g, tmp) : null;
      const v = decode(loi, 1);
      const b = nenDanhDinh({ nhac: musBuf, hieuUng: sfxBuf, D });
      // đỉnh của riêng stem hiệu ứng (danh định) để thông báo đúng nguyên nhân khi thoát 1
      const dinhSfx = hasSfx ? { that: dinhLoi(tSfx), mau: r2(20 * Math.log10(Math.max(1e-6, sfxBuf.reduce((m, x) => Math.max(m, Math.abs(x)), 0)))) } : null;
      let tranDb = LIMITER.tran_dau_dbfs;
      for (let lan = 0; ; lan++) {
        const env = duongBao(heSoCan(v, b, 10 ** (tranDb / 20)));
        const { sau_s, ...tk } = thongKeBao(env);
        let ha = false;
        for (let i = 0; i < n; i++) if (env[i] < 1) { ha = true; break; }
        if (ha || lan > 0) {
          // ghi lại stem đã nhân đường bao, luôn từ mức danh định
          if (coNhac) {
            const mm = new Float32Array(musBuf.length);
            for (let j = 0; j < mm.length; j++) mm[j] = musBuf[j] * (j >> 1 < n ? env[j >> 1] : 1);
            encodeF32(mm, tNhac, "mp3");
          }
          if (hasSfx) {
            const ss = new Float32Array(sfxBuf.length);
            for (let j = 0; j < ss.length; j++) ss[j] = sfxBuf[j] * env[j >> 1];
            encodeF32(ss, tSfx, "wav");
          }
        }
        mix = measure();
        gioi_han = { tran_dbfs: r2(tranDb), so_lan_ha_tran: lan, ...tk };
        if (sau_s > LIMITER.ep_toi_da_ti_le * D)
          throw fail(`nền bị ép quá nhiều: hạ \`hieu_ung.muc_db\` hoặc chuẩn lại file hiệu ứng theo đỉnh thật (true peak) −1 dBFS (sau ${lan} lần hạ trần tới ${fmtDb(tranDb)} dBFS, nền dưới −${LIMITER.ep_sau_db} dB suốt ${fmtDb(sau_s)} s, quá ${LIMITER.ep_toi_da_ti_le * 100}% độ dài clip). Chưa ghi gì vào dự án.`);
        if (mix.peak <= PEAK_MAX) break;
        if (lan >= toiDaVong) throw fail(thongBaoVo({ peak: mix.peak, lan, tranDb, dinhRieng, dinhSfx }));
        tranDb -= mix.peak - PEAK_MAX + LIMITER.them_db;
      }
    } else mix = measure();

    // nhạc thấp hơn lời bao nhiêu khi đang nói: 0 → hết lời (bỏ 1,5 s cuối clip); clip quá ngắn hay không nhạc → null
    const win = Math.min(probeDuration(loi), D - 1.5);
    const duoi = coNhac && win > 0 ? r2(bandMean(loi, { ss: 0, t: win }) - bandMean(tNhac, { ss: 0, t: win })) : null;

    const rec = {
      phien_ban: 2,
      nhac: coNhac ? { nguon: resolve(nhac), nguonSha256: sha(nhac), g_db: g, V_db: V, M_db: M, duoi_loi_khi_noi_db: duoi, stemSha256: sha(tNhac) } : null,
      hieu_ung: {
        thu_muc: dir, muc_db: cfg.hieu_ung.muc_db, ...(isNum(dinh.luot) ? { dinh_luot: dinh.luot } : {}), su_kien: events, thieu,
        fileSha256: Object.fromEntries(Object.entries(files).map(([l, f]) => [l, sha(f)])),
        ...(hasSfx ? { stemSha256: sha(tSfx) } : {}),
      },
      gioi_han,
      loiSha256: sha(loi),
      catSha256: shaJson(catFields(cut)),
      am_thanh: kenh.am_thanh,
      dinh_loi_dbfs: dinhRieng,
      dinh_tron_dbfs: mix.peak,
      lufs_tron: mix.lufs,
    };
    // đạt: chép vào cạnh đích (cùng ổ) rồi đổi tên, json ghi sau cùng
    mkdirSync(join(P, "media"), { recursive: true });
    const jp = join(P, "data", "am-thanh.json");
    const moves = [...(coNhac ? [[tNhac, outNhac]] : []), ...(hasSfx ? [[tSfx, outSfx]] : [])];
    for (const [a, b] of moves) copyFileSync(a, `${b}.part`);
    writeFileSync(`${jp}.part`, `${JSON.stringify(rec, null, 2)}\n`);
    for (const [, b] of moves) renameSync(`${b}.part`, b);
    if (!hasSfx) rmSync(outSfx, { force: true });
    renameSync(`${jp}.part`, jp);
    return {
      ok: true,
      cat_json: { music: coNhac ? { src: "media/nhac.mp3", tron: true } : null, sfx: hasSfx ? { src: "media/hieu-ung.wav" } : null },
      nhac: coNhac ? { g_db: g, duoi_loi_khi_noi_db: duoi } : null,
      hieu_ung: { so_su_kien: events.length, thieu },
      gioi_han,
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
  const coNhac = rec.nhac != null;
  if (coNhac) {
    const nguon = rec.nhac.nguon;
    if (!nguon || !existsSync(nguon)) chua.push(`không đọc được nhạc nguồn ${nguon} (Drive chưa đồng bộ?)`);
    else if (sha(nguon) !== rec.nhac.nguonSha256) lech.push(`nhạc nguồn: đã đổi (${nguon})`);
    same(join(P, "media", "nhac.mp3"), rec.nhac.stemSha256, "media/nhac.mp3");
  }
  const cut = read(join(P, "data", "cat.json"), "file cắt");
  if (shaJson(catFields(cut)) !== rec.catSha256) lech.push("cat.json: mốc hay độ dài đã đổi");
  let old = null;
  try { old = docAmThanh({ am_thanh: rec.am_thanh }); } catch {}
  const strip = (c) => c && { nhac: c.nhac, hieu_ung: c.hieu_ung };
  if (JSON.stringify(strip(old)) !== JSON.stringify(strip(cfg))) lech.push("kenh.json: cấu hình am_thanh đã đổi");
  const hu = rec.hieu_ung ?? {};
  const coFile = Object.keys(hu.fileSha256 ?? {}).length > 0;
  // thư mục hiệu ứng không đọc được: chỉ là "chưa kiểm được" khi lần trộn có dùng file trong đó; không dùng file nào thì không có gì để kiểm
  if (hu.thu_muc && !existsSync(hu.thu_muc)) { if (coFile) chua.push(`không đọc được thư mục hiệu ứng ${hu.thu_muc} (Drive chưa đồng bộ?)`); }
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
  if (!coNhac) { if (cut.music != null) lech.push(`cat.json: lần trộn này không có nhạc mà music đang là ${JSON.stringify(cut.music)} — phải là null`); }
  else if (!music || music.tron !== true || music.src !== "media/nhac.mp3") lech.push(`cat.json: music phải là {"src": "media/nhac.mp3", "tron": true}, đang là ${JSON.stringify(cut.music ?? null)}`);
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
  if (cut.music == null) { if (nhac) lech.push('index.html: còn <audio id="nhac"> mà cat.json không có nhạc — chạy lại nap-cat'); }
  else if (!nhac) lech.push('index.html: không có <audio id="nhac">');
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
/**
 * Riêng lướt ở mốc < 0,5 s: ngưỡng 1,5 dB. Ở đầu clip lướt không đặt trước mốc được, lời và nhạc đang mờ vào cùng lúc nên phần
 * nhô lên nhỏ hơn (bản nháp thật đo được +2,3 dB, sát ngưỡng 2 dB) — hạ ngưỡng để khỏi báo thiếu nhầm.
 */
export const TIENG_DB_LUOT_DAU = 1.5;
/**
 * Sự kiện bị che: ở cửa sổ đo, năng lượng 2–8 kHz của tham chiếu (lời + nhạc) cao hơn của riêng stem hiệu ứng ít nhất ngần này (dB):
 * tiếng có trong bản xuất mà không thể nổi lên, nên không tính là thiếu.
 */
export const CHE_DB = 6;
const nguongTieng = (e) => (e.loai === "luot" && e.moc < 0.5 ? TIENG_DB_LUOT_DAU : TIENG_DB);
const HF = "highpass=f=2000,lowpass=f=8000";

/**
 * Cửa sổ đo của một sự kiện: lướt quanh đỉnh năng lượng thật của file (bat_dau + dinhLuot ± 0,05 s; ở giây 0 đỉnh rơi sau mốc vì
 * không đặt được trước 0), loại khác 0,1 s từ lúc bắt đầu.
 */
export const cuaSo = (e, dinhLuot = 0) => (e.loai === "luot" ? { ss: r3(Math.max(0, e.bat_dau + dinhLuot - 0.05)), t: 0.1 } : { ss: e.bat_dau, t: 0.1 });

/**
 * Kiểm duyệt: tại mỗi sự kiện của data/am-thanh.json, bản xuất `file` có tiếng hiệu ứng không. So năng lượng dải 2–8 kHz của
 * `file` với bản tham chiếu dựng lại từ media/loi.wav + media/nhac.mp3 (mờ như nap-cat, không hiệu ứng) ở cùng cửa sổ, nên lời hay
 * nhạc đang to ở đó không bị tính nhầm là hiệu ứng, và lướt ở giây 0 cũng đo được. Bắt buộc với luot và chuong (ngưỡng TIENG_DB, lướt ở
 * mốc < 0,5 s TIENG_DB_LUOT_DAU), trừ khi bị che (tham chiếu cao hơn riêng stem hiệu ứng ≥ CHE_DB ở cửa sổ đo); bup, chuong_ket chỉ
 * báo. Không sự kiện nào nổi cả thì cũng không đạt (bản xuất mất lớp hiệu ứng). Clip không nhạc: tham chiếu chỉ có lời.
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
    const { inputs, graph } = mixGraph({ loi: join(P, "media", "loi.wav"), nhac: rec.nhac != null ? join(P, "media", "nhac.mp3") : null, sfx: null, D: cut.duration });
    ff([...inputs, "-filter_complex", graph, "-map", "[x]", "-c:a", "pcm_f32le", ref], "dựng bản tham chiếu");
    const lv = (f, { ss, t }) => {
      const r = sp("ffmpeg", ["-hide_banner", "-nostats", "-ss", String(ss), "-t", String(t), ...inWav(f), "-i", f, "-vn", "-af", `${HF},volumedetect`, "-f", "null", "-"], { encoding: "utf8", what: `đo ${f}` });
      const m = /mean_volume:\s*(-?[\d.]+)/.exec(String(r.stderr));
      return m ? Number(m[1]) : -120;
    };
    const stem = join(P, "media", "hieu-ung.wav");
    if (ev.length && !existsSync(stem)) throw fail(`Không có ${stem} mà data/am-thanh.json có sự kiện hiệu ứng — chạy lại am-thanh.mjs`);
    const su_kien = ev.map((e) => {
      const w = cuaSo(e, rec.hieu_ung?.dinh_luot ?? 0);
      const muc = lv(ref, w);
      const tang = r2(lv(file, w) - muc);
      const che = r2(muc - lv(stem, w));
      return { loai: e.loai, moc: e.moc, tang_db: tang, nguong_db: nguongTieng(e), co: tang >= nguongTieng(e), che_db: che, bi_che: che >= CHE_DB };
    });
    // thiếu = luot/chuong không nổi mà cũng không bị lời + nhạc che; không sự kiện nào nổi cả cũng là thiếu (bản xuất mất lớp hiệu ứng)
    const thieu = su_kien.filter((e) => !e.co && !e.bi_che && (e.loai === "luot" || e.loai === "chuong")).map((e) => `${e.loai}@${e.moc}`);
    const khong_noi = su_kien.length > 0 && !su_kien.some((e) => e.co);
    return { ok: thieu.length === 0 && !khong_noi, su_kien, thieu, ...(khong_noi ? { khong_su_kien_nao_noi: true } : {}) };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
