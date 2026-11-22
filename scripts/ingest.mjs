import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, existsSync, mkdirSync, rmSync, writeFileSync, renameSync } from "node:fs";
import { join, basename, extname, relative, resolve } from "node:path";
import { loadConfig } from "./lib/config.mjs";
import { run, probe, parseArgs, isMain } from "./lib/media.mjs";

export const MEDIA_EXTS = new Set([".mov", ".mp4", ".m4v", ".m4a", ".mp3", ".wav"]);
const AUDIO_EXTS = new Set([".m4a", ".mp3", ".wav"]);

export function scanMedia(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && MEDIA_EXTS.has(extname(e.name).toLowerCase())) out.push(p);
    }
  };
  walk(root);
  return out.sort();
}

function shortHash(root, f) {
  return createHash("sha1").update(relative(root, f)).digest("hex").slice(0, 8);
}

/** Chỉ mục inbox: source đã nhập (theo meta.json) và tên thư mục đang dùng (không phân biệt hoa thường). */
const key = (p) => resolve(p ?? "").normalize("NFC"); // Drive/macOS có thể trả NFD, meta cũ có thể NFC

export function indexInbox(inbox) {
  const sources = new Set();
  const used = new Set();
  const metas = new Map(); // tên thư mục (chữ thường) -> {dir, meta}
  if (!existsSync(inbox)) return { sources, used, metas };
  for (const e of readdirSync(inbox, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const mp = join(inbox, e.name, "meta.json");
    if (!existsSync(mp)) continue; // thư mục dang dở: sẽ được làm lại
    used.add(e.name.toLowerCase());
    try { const m = JSON.parse(readFileSync(mp, "utf8")); metas.set(e.name.toLowerCase(), { name: e.name, mp, meta: m }); if (m.source) sources.add(key(m.source)); } catch { /* bỏ qua */ }
  }
  return { sources, used, metas };
}

async function encodeProxy(src, dst, hasAudio, log = () => {}, runner = run) {
  const vf = "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p";
  const common = ["-hide_banner", "-loglevel", "error", "-y", "-i", src, "-vf", vf];
  const audio = hasAudio ? ["-c:a", "aac", "-b:a", "128k"] : ["-an"];
  const tail = [...audio, "-movflags", "+faststart", dst];
  try {
    await runner("ffmpeg", [...common, "-c:v", "h264_videotoolbox", "-b:v", "6M", ...tail]);
  } catch (e) {
    log(`h264_videotoolbox lỗi, chuyển sang libx264: ${String(e.message).split("\n")[0]}`);
    await runner("ffmpeg", [...common, "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", ...tail]);
  }
}

export function writeMetaAtomic(mp, meta) {
  const part = mp + ".part";
  writeFileSync(part, JSON.stringify(meta, null, 2) + "\n");
  renameSync(part, mp);
}

const nfcLower = (s) => String(s).normalize("NFC").toLowerCase();

/** Tìm thư mục inbox mà file `f` (nguồn mới) thực sự là bản đã bị chuyển chỗ của nó. Chỉ khi có đúng một ứng viên khớp mọi điều kiện. */
async function findMoved(f, st, metas, claimed, probeFn) {
  const b = nfcLower(basename(f, extname(f)));
  const cands = [];
  for (const [lname, { name, mp, meta }] of metas) {
    if (claimed.has(lname)) continue;
    if (typeof meta.source !== "string" || !meta.source) continue;
    if (nfcLower(basename(meta.source, extname(meta.source))) !== b) continue;
    if (existsSync(meta.source)) continue;
    if (meta.sizeBytes !== st.size) continue;
    if (typeof meta.mtimeMs === "number" && Math.abs(meta.mtimeMs - st.mtimeMs) >= 1) continue;
    cands.push({ name, mp, meta });
  }
  if (cands.length !== 1) return null;
  let info;
  try { info = await probeFn(f); } catch { return null; } // không đọc được: coi như không phải bản chuyển, để đường nhập thường ghi lỗi
  if (typeof cands[0].meta.duration !== "number" || Math.abs(info.duration - cands[0].meta.duration) > 0.05) return null;
  return cands[0];
}

export async function ingestOne(file, dir, info, log = () => {}, runner = run) {
  rmSync(dir, { recursive: true, force: true }); // làm lại từ đầu nếu lần trước dang dở (chưa có meta.json)
  mkdirSync(dir, { recursive: true });
  const st = statSync(file);
  const audioOnly = AUDIO_EXTS.has(extname(file).toLowerCase()) || !info.hasVideo;
  if (audioOnly) {
    await runner("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-vn", "-ac", "1", "-ar", "16000", join(dir, "audio.wav")]);
  } else {
    await encodeProxy(file, join(dir, "proxy.mp4"), info.hasAudio, log, runner);
    mkdirSync(join(dir, "frames"));
    await runner("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", "../proxy.mp4",
      "-vf", "fps=1/3,scale=-2:640", "-q:v", "4", "%03d.jpg"], { cwd: join(dir, "frames") });
  }
  const meta = {
    source: resolve(file),
    duration: Math.round(info.duration * 1000) / 1000,
    width: info.width,
    height: info.height,
    hasAudio: info.hasAudio,
    createdAt: new Date(info.creationTime && !Number.isNaN(Date.parse(info.creationTime)) ? info.creationTime : st.mtimeMs).toISOString(),
    sizeBytes: st.size,
    mtimeMs: st.mtimeMs,
  };
  writeMetaAtomic(join(dir, "meta.json"), meta); // ghi cuối cùng
  return meta;
}

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

/** E5: tên thư mục inbox do người gọi đặt (--name) phải là một tên thư mục an toàn: không rỗng, không "/" "\\", không bắt đầu bằng "." hay "_". */
const okName = (n) => typeof n === "string" && n.trim() === n && n !== "" && !/[\/\\\0]/.test(n) && !/^[._]/.test(n);

export async function ingest({ config, file, name: fixedName, stabilityMs = 3000, sleep = sleepMs, log = () => {}, runner = run, probeFn = probe } = {}) {
  if (fixedName !== undefined) {
    if (!file) throw new Error("--name chỉ dùng cùng --file (một file một tên thư mục)");
    if (!okName(fixedName)) throw new Error(`Tên thư mục inbox không hợp lệ: ${JSON.stringify(fixedName)} (không rỗng, không "/", không bắt đầu bằng "." hay "_")`);
  }
  const root = join(config.driveMedia, "Video thô");
  const all = scanMedia(root);
  const target = file ? resolve(file) : null;
  if (target && !all.includes(target)) all.push(target);
  const inbox = join(config.workDir, "_inbox");
  const { sources, used, metas } = indexInbox(inbox);
  if (fixedName !== undefined && (used.has(fixedName.toLowerCase()) || existsSync(join(inbox, fixedName)))) throw new Error(`Thư mục inbox "${fixedName}" đã có: chọn tên khác`);
  const candidates = [];
  const skipped = [];
  const moved = [];
  const claimed = new Set();
  for (const f of target ? [target] : all) {
    if (sources.has(key(f))) continue;
    let st;
    try { st = statSync(f); } catch { skipped.push({ file: f, reason: "không đọc được" }); continue; }
    const size = st.size;
    if (size === 0) { skipped.push({ file: f, reason: "file 0 byte" }); continue; }
    const b = basename(f, extname(f));
    // File bị chuyển thư mục: chỉ khi MỌI điều kiện khớp (tên, kích thước, thời lượng, mtime nếu có, source cũ không còn).
    const prev = await findMoved(f, st, metas, claimed, probeFn);
    if (prev) {
      claimed.add(prev.name.toLowerCase());
      writeMetaAtomic(prev.mp, { ...prev.meta, source: resolve(f) });
      moved.push({ inbox: prev.name, from: prev.meta.source, to: resolve(f) });
      log(`file được chuyển thư mục: ${prev.meta.source} -> ${resolve(f)} (inbox ${prev.name})`);
      continue;
    }
    const name = fixedName ?? (used.has(b.toLowerCase()) ? `${b}-${shortHash(root, f)}` : b);
    used.add(name.toLowerCase());
    candidates.push({ f, dir: join(inbox, name), size });
  }
  if (candidates.length) await sleep(stabilityMs);
  const clips = [];
  const errors = [];
  for (const c of candidates) {
    let size2;
    try { size2 = statSync(c.f).size; } catch { size2 = -1; }
    if (size2 !== c.size) { skipped.push({ file: c.f, reason: "kích thước đang thay đổi" }); continue; }
    try {
      log(`nhập ${c.f}`);
      const info = await probeFn(c.f);
      const meta = await ingestOne(c.f, c.dir, info, log, runner);
      let size3;
      try { size3 = statSync(c.f).size; } catch { size3 = -1; }
      if (size3 !== c.size) {
        rmSync(c.dir, { recursive: true, force: true });
        skipped.push({ file: c.f, reason: "kích thước đổi trong lúc nhập, sẽ thử lại lần sau" });
        continue;
      }
      clips.push({ name: basename(c.dir), dir: c.dir, ...meta });
    } catch (e) {
      errors.push({ file: c.f, error: e.message });
    }
  }
  return { clips, skipped, errors, moved };
}

if (isMain(import.meta.url)) {
  const { flags } = parseArgs(process.argv.slice(2));
  const config = loadConfig(typeof flags.config === "string" ? flags.config : undefined);
  let res;
  try {
    res = await ingest({ config, file: typeof flags.file === "string" ? flags.file : undefined, name: typeof flags.name === "string" ? flags.name : undefined, log: (m) => console.error(m) });
  } catch (e) { console.error(`Lỗi: ${e.message}`); process.exit(1); }
  for (const s of res.skipped) console.error(`bỏ qua ${s.file}: ${s.reason}`);
  for (const e of res.errors) console.error(`LỖI ${e.file}: ${e.error}`);
  console.log(JSON.stringify(res.clips, null, 2));
  process.exit(res.errors.length ? 1 : 0);
}
