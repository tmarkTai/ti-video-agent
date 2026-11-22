import { existsSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { run, probe } from "./media.mjs";

export const MAX_PER_SHEET = 6;
export const MIN_TILE_WIDTH = 540;
export const BOUNDARY_FPS = 10;
export const BOUNDARY_HALF_WINDOW = 1.0; // 1 giây MỖI PHÍA của mép, 10 khung/giây
export const MARKER = ".risk-frames";
/** Các mép cách nhau dưới ngần này (giây) gộp thành một nhóm tờ: một cửa sổ từ mép đầu − 1 s tới mép cuối + 1 s (A16). */
export const MERGE_GAP = 1.0;
/** Lưới tối đa cho tờ tổng qua --grid (B15): 4 cột × 3 hàng. */
export const MAX_GRID = { cols: 4, rows: 3 };
const COLS = 3;
const DRIVE_RE = /(\/CloudStorage\/|\/Google ?Drive|\/My Drive(\/|$)|\/Drive của tôi(\/|$)|\/Drive cua toi(\/|$))/i;

/** Đường dẫn thật (theo symlink của phần đã có) của p, kể cả khi p chưa tồn tại. */
function realish(p) {
  const abs = resolve(p);
  const rest = [];
  let cur = abs;
  while (!existsSync(cur) && dirname(cur) !== cur) { rest.unshift(basename(cur)); cur = dirname(cur); }
  let real = cur;
  try { real = realpathSync(cur); } catch {}
  return join(real, ...rest);
}

/** Đường dẫn nằm trong Google Drive / CloudStorage (hoặc trong một thư mục cấm thêm)? */
export function isDrivePath(p, forbid = []) {
  const real = realish(p).normalize("NFC");
  if (DRIVE_RE.test(`${real}/`) || DRIVE_RE.test(`${resolve(p).normalize("NFC")}/`)) return true;
  return forbid.filter(Boolean).some((f) => {
    const r = realish(f).normalize("NFC");
    return real === r || real.startsWith(r + sep);
  });
}

/** Hai mép của mỗi khoảng {start,end} (hoặc số trần là một mép), bỏ trùng, sắp tăng dần. */
export function boundariesFromRanges(ranges) {
  if (!ranges) return [];
  const out = [];
  for (const r of ranges) {
    const edges = typeof r === "number" ? [r] : [r?.start, r?.end];
    for (const e of edges) {
      if (!Number.isFinite(e) || e < 0) throw new Error(`Mép không hợp lệ trong --ranges: ${JSON.stringify(r)}`);
      out.push(e);
    }
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

/** Gộp các mép (đã sắp) cách mép trước < MERGE_GAP thành nhóm: [[b1, b2], [b3], …]. */
export function clusterBoundaries(boundaries, gap = MERGE_GAP) {
  const out = [];
  for (const b of boundaries) {
    const last = out.at(-1);
    if (last && b - last.at(-1) < gap - 1e-9) last.push(b);
    else out.push([b]);
  }
  return out;
}

/** "4x3" → {cols: 4, rows: 3}; sai dạng hay vượt MAX_GRID thì lỗi. */
export function parseGrid(g) {
  const m = /^(\d+)x(\d+)$/.exec(String(g ?? ""));
  const cols = m ? Number(m[1]) : NaN, rows = m ? Number(m[2]) : NaN;
  if (!(cols >= 1 && rows >= 1 && cols <= MAX_GRID.cols && rows <= MAX_GRID.rows)) throw new Error(`--grid phải dạng CỘTxHÀNG, tối đa ${MAX_GRID.cols}x${MAX_GRID.rows} (nhận ${g})`);
  return { cols, rows };
}

const r3 = (x) => Math.round(x * 1000) / 1000;
const ff = (args) => run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);

/**
 * Trích khung để soi rủi ro: `fps` khung/giây trên cả video ("tong") và 10 khung/giây trong 1 giây quanh mỗi mép của `ranges`
 * ("mep", ±1 giây quanh mép; mép cách nhau < 1 s gộp một cửa sổ, phần chồng với cửa sổ trước không lấy lại); ghép thành tờ tối đa 6 ô
 * (3 cột), ô rộng ≥ 540 px; `grid` ("4x3") đổi lưới của tờ tổng (tờ quanh mép luôn 3×2); ghi index.json (ô → giây). Chỉ ghi trong `out`
* (khung/, mep/, to/, index.json, .risk-frames — chạy lại thì dọn đúng các mục này, không đụng file khác; chỉ chạy trong thư mục rỗng hoặc có .risk-frames). Từ chối `out` trong Drive/CloudStorage.
 */
export async function extractRiskFrames({ video, out, fps = 2, ranges, perSheet = MAX_PER_SHEET, tileWidth = MIN_TILE_WIDTH, grid, forbid = [] }) {
  if (!video || !existsSync(video) || !statSync(video).isFile()) throw new Error(`Không thấy video: ${video}`);
  if (!out) throw new Error("Thiếu thư mục --out");
  if (isDrivePath(out, forbid)) throw new Error(`Từ chối --out nằm trong Drive/CloudStorage: ${out}. Dùng thư mục tạm trong workDir.`);
  if (!(Number.isFinite(fps) && fps > 0 && fps <= 30)) throw new Error(`fps phải trong (0, 30]: ${fps}`);
  if (!(Number.isInteger(tileWidth) && tileWidth >= MIN_TILE_WIDTH)) throw new Error(`Ô phải rộng ít nhất ${MIN_TILE_WIDTH} px (nhận ${tileWidth})`);
  if (!(Number.isInteger(perSheet) && perSheet >= 1 && perSheet <= MAX_PER_SHEET)) throw new Error(`Số ô mỗi tờ phải từ 1 tới ${MAX_PER_SHEET}`);
  const tongGrid = grid === undefined ? null : parseGrid(grid);
  const boundaries = boundariesFromRanges(ranges);
  const info = await probe(video);
  if (!info.hasVideo || !(info.duration > 0)) throw new Error(`Không đọc được hình/độ dài của ${video}`);

  const O = resolve(out);
  if (existsSync(O)) {
    if (!statSync(O).isDirectory()) throw new Error(`--out không phải thư mục: ${out}`);
    if (!existsSync(join(O, MARKER)) && readdirSync(O).length) {
      throw new Error(`Từ chối: ${out} đã có file mà không do risk-frames tạo (thiếu ${MARKER}). Dùng một thư mục mới hoặc rỗng để khỏi xoá nhầm.`);
    }
  }
  mkdirSync(O, { recursive: true });
  writeFileSync(join(O, MARKER), "thư mục do risk-frames.mjs tạo; chạy lại sẽ dọn khung/, mep/, to/, index.json\n");
  for (const n of ["khung", "mep", "to", "index.json"]) rmSync(join(O, n), { recursive: true, force: true });
  for (const n of ["khung", "mep", "to"]) mkdirSync(join(O, n), { recursive: true });

  const cols = Math.min(COLS, perSheet);
  const rows = Math.ceil(perSheet / cols);
  const tong = tongGrid ? { cols: tongGrid.cols, rows: tongGrid.rows, per: tongGrid.cols * tongGrid.rows } : { cols, rows, per: perSheet };
  const mepG = { cols, rows, per: perSheet };
  const scale = `scale=${tileWidth}:-2`;
  const sheets = [];
  let tileHeight = null;
  let frames = 0;

  async function sheetsFor({ kind, label, dir, count, timeOf, boundary, group }) {
    const g = kind === "tong" ? tong : mepG;
    for (let s = 0, n = 1; s < count; s += g.per, n++) {
      const take = Math.min(g.per, count - s);
      const file = `to/${label}_${String(n).padStart(3, "0")}.jpg`;
      await ff(["-framerate", "1", "-start_number", String(s + 1), "-i", join(dir, kind === "tong" ? "%05d.jpg" : "%03d.jpg"), "-vf", `tile=${g.cols}x${g.rows}`, "-frames:v", "1", "-q:v", "3", join(O, file)]);
      const tiles = [];
      for (let i = 0; i < take; i++) {
        const k = s + i + 1;
        tiles.push({ n: i + 1, t: r3(timeOf(k)), frame: `${dir.slice(O.length + 1)}/${String(k).padStart(kind === "tong" ? 5 : 3, "0")}.jpg` });
      }
      sheets.push({ file, kind, ...(boundary !== undefined ? { boundary } : {}), ...(group ? { boundaries: group } : {}), tiles });
    }
  }

  const all = join(O, "khung");
  await ff(["-i", video, "-vf", `fps=${fps},${scale}`, "-q:v", "3", join(all, "%05d.jpg")]);
  const nAll = readdirSync(all).filter((f) => f.endsWith(".jpg")).length;
  frames += nAll;
  await sheetsFor({ kind: "tong", label: "tong", dir: all, count: nAll, timeOf: (k) => (k - 1) / fps });

  let lastT = -Infinity; // giây của khung quanh mép cuối cùng đã lấy: cửa sổ sau không lấy lại
  for (const [bi, group] of clusterBoundaries(boundaries).entries()) {
    const b = group[0];
    const ws = r3(Math.max(0, b - BOUNDARY_HALF_WINDOW, lastT + 1 / BOUNDARY_FPS));
    const we = Math.min(info.duration, group.at(-1) + BOUNDARY_HALF_WINDOW);
    if (we <= ws + 1e-9) continue;
    const dir = join(O, "mep", `B${bi + 1}`);
    mkdirSync(dir);
    await ff(["-ss", String(ws), "-t", String(r3(we - ws)), "-i", video, "-vf", `fps=${BOUNDARY_FPS},${scale}`, "-q:v", "3", join(dir, "%03d.jpg")]);
    const n = readdirSync(dir).filter((f) => f.endsWith(".jpg")).length;
    if (!n) continue;
    frames += n;
    lastT = ws + (n - 1) / BOUNDARY_FPS;
    await sheetsFor({ kind: "mep", label: `mep_B${bi + 1}`, dir, count: n, timeOf: (k) => ws + (k - 1) / BOUNDARY_FPS, boundary: b, group: group.length > 1 ? group : undefined });
  }

  const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", join(O, "khung", "00001.jpg")]);
  const [w, h] = stdout.trim().split(",").map(Number);
  tileHeight = h;
  const index = { video: resolve(video), fps, duration: info.duration, tile: { width: w, height: tileHeight, cols: tong.cols, rows: tong.rows, perSheet: tong.per },
    mepTile: { width: w, height: tileHeight, cols: mepG.cols, rows: mepG.rows, perSheet: mepG.per }, boundaries, sheets };
  writeFileSync(join(O, "index.json.part"), `${JSON.stringify(index, null, 1)}\n`);
  renameSync(join(O, "index.json.part"), join(O, "index.json"));
  return { out: O, index: join(O, "index.json"), frames, sheets };
}
