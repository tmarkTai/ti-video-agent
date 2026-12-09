import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULT_CONFIG_PATH = join(homedir(), "VideoAgent", "config.json");

const PHASES = ["an_danh", "lo_dien"];
const TIKTOK_MODES = ["thu_cong", "trinh_duyet", "chrome"];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const DEFAULTS = {
  phase: "an_danh",
  postTimeTiktok: "20:00",
  postTimeFacebook: "12:00",
  tiktokMode: "thu_cong",
  chromeUploadMaxBytes: 10000000,
  channelHashtag: "",
  postDays: [1, 2, 3, 4, 5],
  fbDelayDays: 1,
  maxUploadsPerRun: 3,
  bannedTerms: [],
  thuongHieuChoLo: [],
  holidays: [],
  vocabulary: "",
  profileDir: "~/VideoAgent/browser-profile",
  contentHinh: { bat: false, gio: "08:00", gioTiktok: "12:00", giaiDoan3: false, tinFacebook: true },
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
      throw new Error(`${k} không hợp lệ: "${given[k]}" (cần dạng HH:MM từ 00:00 đến 23:59, ví dụ 19:30).`);
    }
  }
  if (!isInt(cfg.fbDelayDays, 0, 7)) throw new Error(`fbDelayDays không hợp lệ: ${JSON.stringify(cfg.fbDelayDays)} (số nguyên từ 0 đến 7).`);
  if (!Array.isArray(cfg.postDays) || !cfg.postDays.every((d) => isInt(d, 0, 6))) {
    throw new Error(`postDays không hợp lệ: ${JSON.stringify(cfg.postDays)} (mảng số nguyên 0-6, 0 = Chủ nhật).`);
  }
  if (!isInt(cfg.maxUploadsPerRun, 1, 10)) throw new Error(`maxUploadsPerRun không hợp lệ: ${JSON.stringify(cfg.maxUploadsPerRun)} (số nguyên từ 1 đến 10).`);
  if (!TIKTOK_MODES.includes(cfg.tiktokMode)) {
    throw new Error(`tiktokMode không hợp lệ: "${cfg.tiktokMode}" (chỉ nhận ${TIKTOK_MODES.join(" hoặc ")}).`);
  }
  if (!Number.isInteger(cfg.chromeUploadMaxBytes) || cfg.chromeUploadMaxBytes < 1) {
    throw new Error(`chromeUploadMaxBytes không hợp lệ: ${JSON.stringify(cfg.chromeUploadMaxBytes)} (số nguyên byte, lớn hơn 0; mặc định 10000000).`);
  }
  if (cfg.contentHinh === null || typeof cfg.contentHinh !== "object" || Array.isArray(cfg.contentHinh)) {
    throw new Error(`contentHinh không hợp lệ: ${JSON.stringify(cfg.contentHinh)} (object, ví dụ {"bat":true,"gio":"08:00","gioTiktok":"12:00","giaiDoan3":false}).`);
  }
  cfg.contentHinh = { ...DEFAULTS.contentHinh, ...cfg.contentHinh };
  for (const k of ["bat", "giaiDoan3", "tinFacebook"]) {
    if (typeof cfg.contentHinh[k] !== "boolean") throw new Error(`contentHinh.${k} không hợp lệ: ${JSON.stringify(cfg.contentHinh[k])} (true hoặc false).`);
  }
  for (const k of ["gio", "gioTiktok"]) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(cfg.contentHinh[k]))) {
      throw new Error(`contentHinh.${k} không hợp lệ: ${JSON.stringify(cfg.contentHinh[k])} (dạng HH:MM, ví dụ 08:00).`);
    }
  }
  if (cfg.contentHinh.gio === cfg.postTimeFacebook) {
    throw new Error(`contentHinh.gio (${cfg.contentHinh.gio}) trùng giờ đăng Reel Facebook: bài hình và clip sẽ chen nhau, chọn giờ khác.`);
  }
  if (!Array.isArray(cfg.thuongHieuChoLo) || !cfg.thuongHieuChoLo.every((t) => typeof t === "string" && t.trim())) {
    throw new Error(`thuongHieuChoLo không hợp lệ: ${JSON.stringify(cfg.thuongHieuChoLo)} (mảng tên thương hiệu được để lộ trên hình, ví dụ ["Hãng A"]).`);
  }
  if (!PHASES.includes(cfg.phase)) {
    throw new Error(`phase không hợp lệ: "${cfg.phase}" (chỉ nhận ${PHASES.join(" hoặc ")}).`);
  }
  for (const k of ["driveMedia", "workDir", "modelPath", "docsDir", "profileDir", "sensitiveList", "repoPath"]) if (cfg[k] !== undefined) cfg[k] = expandHome(cfg[k]);
  if (cfg.telegram && typeof cfg.telegram === "object") cfg.telegram = { ...cfg.telegram, tokenFile: expandHome(cfg.telegram.tokenFile) };
  return cfg;
}
