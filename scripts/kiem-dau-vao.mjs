#!/usr/bin/env node
// Kiểm mọi thứ chủ kênh phải khai trước khi lên kế hoạch. Chỉ đọc, không ghi gì.
//   node scripts/kiem-dau-vao.mjs [--config <config.json>] [--json | --cau-hoi]
// --cau-hoi: chỉ in danh sách câu cần hỏi chủ kênh (luôn mã 0).
// Mã thoát: 0 đủ mục bắt buộc; 1 còn thiếu mục bắt buộc; 2 không đọc được file cấu hình.
import { kiemDauVao, inBaoCao, inCauHoi, LoiCauHinh } from "./lib/dau-vao.mjs";

const args = process.argv.slice(2);
const i = args.indexOf("--config");
try {
  const r = kiemDauVao({ configPath: i >= 0 ? args[i + 1] : undefined });
  if (args.includes("--cau-hoi")) { console.log(inCauHoi(r)); process.exit(0); }
  console.log(args.includes("--json") ? JSON.stringify(r, null, 2) : inBaoCao(r));
  process.exit(r.ok ? 0 : 1);
} catch (e) {
  if (!(e instanceof LoiCauHinh)) throw e;
  console.error(e.message);
  process.exit(2);
}
