/**
 * Trích khung để soi rủi ro (Phân cảnh, Kiểm duyệt) và ghép thành tờ: ô rộng ≥ 540 px, tối đa 6 ô một tờ (3 cột × 2 hàng).
 *
 *   node scripts/risk-frames.mjs <proxy.mp4 | mp4> --out <thư mục> [--fps 2] [--ranges <json|@file>] [--per-sheet 6] [--tile-width 540] [--grid 4x3] [--config p]
 *
 * Mặc định 2 khung/giây trên cả video ("tong"); với --ranges ([{start,end}] hoặc số giây trần, tính theo giây của video)
 * thêm 10 khung/giây trong 1 giây MỖI PHÍA quanh MỖI mép ("mep", ±1 s). Mép cách nhau < 1 s gộp thành một nhóm (một cửa sổ từ mép
 * đầu − 1 s tới mép cuối + 1 s, tờ có `boundaries`); phần cửa sổ chồng lên cửa sổ trước không lấy lại (không có khung trùng).
 * --grid CỘTxHÀNG (tối đa 4x3) đổi lưới của tờ tổng để bớt số tờ; tờ quanh mép luôn 3×2. Mặc định 3×2. Ghi khung/, mep/, to/, index.json, .risk-frames trong --out
 * (chạy lại dọn đúng các mục này; --out phải rỗng, chưa có, hoặc đã có .risk-frames, nếu không thì từ chối) và không bao giờ ghi ra ngoài --out. Từ chối --out trong Drive/CloudStorage hay driveMedia/docsDir.
 * In {out, index, frames, sheets:[{file, kind, boundary?, boundaries?, tiles:[{n, t, frame}]}]}; index.json có thêm tile (tờ tổng) và
 * mepTile (tờ quanh mép) {width,height,cols,rows,perSheet}.
 * Ô thứ n (đếm trái→phải, trên→dưới, từ 1) của tờ ứng với tiles[n-1].t (giây). Thoát 0; 1 khi lỗi/sai đối số.
 */
import { readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { loadConfig } from "./lib/config.mjs";
import { extractRiskFrames } from "./lib/risk-frames.mjs";

export { extractRiskFrames };

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const usage = (m) => { console.error(`${m ? `${m}\n` : ""}Cách dùng: risk-frames.mjs <video> --out <thư mục> [--fps 2] [--ranges <json|@file>] [--per-sheet 6] [--tile-width 540] [--grid 4x3]`); process.exit(1); };
  if (!positional[0] || typeof flags.out !== "string") usage();
  try {
    let forbid = [];
    try { const c = loadConfig(typeof flags.config === "string" ? flags.config : undefined); forbid = [c.driveMedia, c.docsDir].filter((x) => typeof x === "string" && !x.includes("PLACEHOLDER")); } catch {}
    const num = (v, d) => (v === undefined ? d : Number(v));
    const ranges = typeof flags.ranges === "string" ? JSON.parse(flags.ranges.startsWith("@") ? readFileSync(flags.ranges.slice(1), "utf8") : flags.ranges) : undefined;
    const r = await extractRiskFrames({ video: positional[0], out: flags.out, fps: num(flags.fps, 2), ranges, perSheet: num(flags["per-sheet"], 6), tileWidth: num(flags["tile-width"], 540), ...(typeof flags.grid === "string" ? { grid: flags.grid } : {}), forbid });
    process.stdout.write(`${JSON.stringify(r)}\n`);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
}
