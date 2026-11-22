import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULT_CONFIG_PATH = join(homedir(), "VideoAgent", "config.json");

const PHASES = ["an_danh", "lo_dien"];
const TIKTOK_MODES = ["thu_cong", "trinh_duyet"];
const HHMM = /^\d{2}:\d{2}$/;
const DEFAULTS = {
  phase: "an_danh",
  postTimeTiktok: "20:00",
  postTimeFacebook: "12:00",
  tiktokMode: "thu_cong",
  channelHashtag: "",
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
  const given = {};
  for (const [k, v] of Object.entries(raw ?? {})) if (v !== null && v !== undefined) given[k] = v;
  // postTime cũ là giá trị dự phòng cho cả hai giờ đăng nếu giờ riêng không được đặt.
  if (given.postTime !== undefined) {
    if (given.postTimeTiktok === undefined) given.postTimeTiktok = given.postTime;
    if (given.postTimeFacebook === undefined) given.postTimeFacebook = given.postTime;
  }
  Object.assign(cfg, given);
  for (const k of ["postTime", "postTimeTiktok", "postTimeFacebook"]) {
    if (given[k] !== undefined && !HHMM.test(given[k])) {
      throw new Error(`${k} không hợp lệ: "${given[k]}" (cần dạng HH:MM, ví dụ 19:30).`);
    }
  }
  if (!TIKTOK_MODES.includes(cfg.tiktokMode)) {
    throw new Error(`tiktokMode không hợp lệ: "${cfg.tiktokMode}" (chỉ nhận ${TIKTOK_MODES.join(" hoặc ")}).`);
  }
  if (!PHASES.includes(cfg.phase)) {
    throw new Error(`phase không hợp lệ: "${cfg.phase}" (chỉ nhận ${PHASES.join(" hoặc ")}).`);
  }
  for (const k of ["driveMedia", "workDir", "modelPath", "docsDir", "profileDir"]) cfg[k] = expandHome(cfg[k]);
  if (cfg.telegram && typeof cfg.telegram === "object") cfg.telegram = { ...cfg.telegram, tokenFile: expandHome(cfg.telegram.tokenFile) };
  return cfg;
}
