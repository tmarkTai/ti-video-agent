import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULT_CONFIG_PATH = join(homedir(), "VideoAgent", "config.json");

const PHASES = ["an_danh", "lo_dien"];
const DEFAULTS = {
  phase: "an_danh",
  postTime: "19:30",
  postDays: [1, 2, 3, 4, 5],
  fbDelayDays: 1,
  maxUploadsPerRun: 3,
  bannedTerms: [],
  holidays: [],
  vocabulary: "",
  profileDir: "~/VideoAgent/browser-profile",
};

function expandHome(p) {
  if (typeof p !== "string") return p;
  if (p === "~") return homedir();
  if (p.startsWith("~/")) return join(homedir(), p.slice(2));
  return p;
}

export function loadConfig(path = DEFAULT_CONFIG_PATH) {
  if (!existsSync(path)) {
    throw new Error(`Không tìm thấy file cấu hình: ${path}. Hãy tạo từ config.example.json.`);
  }
  let raw;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new Error(`File cấu hình không đọc được (${path}): ${e.message}`);
  }
  const cfg = structuredClone(DEFAULTS);
  for (const [k, v] of Object.entries(raw ?? {})) if (v !== null && v !== undefined) cfg[k] = v;
  if (!PHASES.includes(cfg.phase)) {
    throw new Error(`phase không hợp lệ: "${cfg.phase}" (chỉ nhận ${PHASES.join(" hoặc ")}).`);
  }
  for (const k of ["driveMedia", "workDir", "modelPath", "docsDir", "profileDir"]) cfg[k] = expandHome(cfg[k]);
  if (cfg.telegram && typeof cfg.telegram === "object") cfg.telegram = { ...cfg.telegram, tokenFile: expandHome(cfg.telegram.tokenFile) };
  return cfg;
}
