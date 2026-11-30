import { existsSync } from "node:fs";
import { probe, parseArgs, isMain } from "./lib/media.mjs";

// Khoảng độ dài nên dùng (chiến lược 24/11/2026: 40–60 s; anh Tài chốt 30/11/2026 sàn 40 s; clip mốc tới 80 s chỉ bị cảnh báo).
export const NEN_TU = 40, NEN_DEN = 60;

export async function verifyOutput(file) {
  const errors = [];
  const warnings = [];
  if (!existsSync(file)) return { ok: false, errors: [`Không thấy file: ${file}`], warnings };
  let p;
  try { p = await probe(file); } catch (e) { return { ok: false, errors: [`Không đọc được file: ${e.message}`], warnings }; }
  if (!p.hasVideo) errors.push("Không có luồng hình");
  if (p.width !== 1080 || p.height !== 1920) errors.push(`Kích thước phải là 1080x1920, đang là ${p.width}x${p.height}`);
  if (Math.abs(p.fps - 30) > 0.01) errors.push(`Phải 30 khung/giây, đang là ${p.fps.toFixed(3)}`);
  if (!p.hasAudio) errors.push("Không có tiếng");
  if (p.duration < 15 || p.duration > 180) errors.push(`Độ dài phải 15–180 giây, đang là ${p.duration.toFixed(1)}`);
  else if (p.duration < NEN_TU || p.duration > NEN_DEN) warnings.push(`Độ dài ${p.duration.toFixed(1)} giây nằm ngoài khoảng nên dùng ${NEN_TU}–${NEN_DEN} giây`);
  return { ok: errors.length === 0, width: p.width, height: p.height, fps: p.fps, hasAudio: p.hasAudio, duration: p.duration, errors, warnings };
}

if (isMain(import.meta.url)) {
  const { positional } = parseArgs(process.argv.slice(2));
  if (!positional[0]) { console.error("Cách dùng: verify-output.mjs <file.mp4>"); process.exit(2); }
  const r = await verifyOutput(positional[0]);
  console.log(JSON.stringify(r));
  process.exit(r.ok ? 0 : 1);
}
