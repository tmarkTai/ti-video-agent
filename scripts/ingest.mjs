import { createHash } from "node:crypto";
import { readdirSync, statSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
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

/** Tên thư mục inbox cho mỗi file: tên gốc; nếu trùng thì thêm 8 ký tự băm của đường dẫn tương đối. */
export function inboxNames(root, files) {
  const base = (f) => basename(f, extname(f));
  const count = new Map();
  for (const f of files) count.set(base(f), (count.get(base(f)) ?? 0) + 1);
  const names = new Map();
  for (const f of files) {
    const b = base(f);
    names.set(f, count.get(b) > 1
      ? `${b}-${createHash("sha1").update(relative(root, f)).digest("hex").slice(0, 8)}`
      : b);
  }
  return names;
}

async function encodeProxy(src, dst, hasAudio) {
  const vf = "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p";
  const common = ["-hide_banner", "-loglevel", "error", "-y", "-i", src, "-vf", vf];
  const audio = hasAudio ? ["-c:a", "aac", "-b:a", "128k"] : ["-an"];
  const tail = [...audio, "-movflags", "+faststart", dst];
  try {
    await run("ffmpeg", [...common, "-c:v", "h264_videotoolbox", "-b:v", "6M", ...tail]);
  } catch {
    await run("ffmpeg", [...common, "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", ...tail]);
  }
}

export async function ingestOne(file, dir, info) {
  rmSync(dir, { recursive: true, force: true }); // làm lại từ đầu nếu lần trước dang dở (chưa có meta.json)
  mkdirSync(dir, { recursive: true });
  const st = statSync(file);
  const audioOnly = AUDIO_EXTS.has(extname(file).toLowerCase()) || !info.hasVideo;
  if (audioOnly) {
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-vn", "-ac", "1", "-ar", "16000", join(dir, "audio.wav")]);
  } else {
    await encodeProxy(file, join(dir, "proxy.mp4"), info.hasAudio);
    mkdirSync(join(dir, "frames"));
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", join(dir, "proxy.mp4"),
      "-vf", "fps=1/3,scale=-2:640", "-q:v", "4", join(dir, "frames", "%03d.jpg")]);
  }
  const meta = {
    source: resolve(file),
    duration: Math.round(info.duration * 1000) / 1000,
    width: info.width,
    height: info.height,
    hasAudio: info.hasAudio,
    createdAt: new Date(info.creationTime && !Number.isNaN(Date.parse(info.creationTime)) ? info.creationTime : st.mtimeMs).toISOString(),
    sizeBytes: st.size,
  };
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2) + "\n"); // ghi cuối cùng
  return meta;
}

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

export async function ingest({ config, file, stabilityMs = 3000, sleep = sleepMs, log = () => {} } = {}) {
  const root = join(config.driveMedia, "Video thô");
  const all = scanMedia(root);
  const target = file ? resolve(file) : null;
  if (target && !all.includes(target)) all.push(target);
  const names = inboxNames(root, all);
  const inbox = join(config.workDir, "_inbox");
  const candidates = [];
  const skipped = [];
  for (const f of target ? [target] : all) {
    const dir = join(inbox, names.get(f));
    if (existsSync(join(dir, "meta.json"))) continue;
    let size;
    try { size = statSync(f).size; } catch { skipped.push({ file: f, reason: "không đọc được" }); continue; }
    if (size === 0) { skipped.push({ file: f, reason: "file 0 byte" }); continue; }
    candidates.push({ f, dir, size });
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
      const info = await probe(c.f);
      const meta = await ingestOne(c.f, c.dir, info);
      clips.push({ name: basename(c.dir), dir: c.dir, ...meta });
    } catch (e) {
      errors.push({ file: c.f, error: e.message });
    }
  }
  return { clips, skipped, errors };
}

if (isMain(import.meta.url)) {
  const { flags } = parseArgs(process.argv.slice(2));
  const config = loadConfig(typeof flags.config === "string" ? flags.config : undefined);
  const res = await ingest({ config, file: typeof flags.file === "string" ? flags.file : undefined, log: (m) => console.error(m) });
  for (const s of res.skipped) console.error(`bỏ qua ${s.file}: ${s.reason}`);
  for (const e of res.errors) console.error(`LỖI ${e.file}: ${e.error}`);
  console.log(JSON.stringify(res.clips, null, 2));
  process.exit(res.errors.length ? 1 : 0);
}
