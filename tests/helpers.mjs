import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

export function makeEnv() {
  const root = mkdtempSync(join(tmpdir(), "va-test-"));
  roots.push(root);
  const driveMedia = join(root, "Drive của tôi", "Media");
  const raw = join(driveMedia, "Video thô");
  const workDir = join(root, "work");
  mkdirSync(raw, { recursive: true });
  mkdirSync(workDir, { recursive: true });
  const configPath = join(root, "config.json");
  writeFileSync(configPath, JSON.stringify({ driveMedia, workDir, modelPath: join(root, "model.bin"), sheetId: "" }));
  return { root, driveMedia, raw, workDir, configPath };
}

function ff(args) {
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
}

/** Video có tiếng sine (mặc định 2 giây, 320x240 30fps). */
export function makeVideo(out, { seconds = 2, size = "320x240", rate = 30, audio = "sine" } = {}) {
  const args = ["-f", "lavfi", "-i", `testsrc=duration=${seconds}:size=${size}:rate=${rate}`];
  if (audio === "sine") args.push("-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`);
  if (audio === "silent") args.push("-f", "lavfi", "-i", `anullsrc=r=44100:cl=mono`, "-t", String(seconds));
  args.push("-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p");
  if (audio !== "none") args.push("-c:a", "aac", "-shortest");
  ff([...args, out]);
}

export function makeAudio(out, seconds = 2) {
  ff(["-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`, out]);
}
