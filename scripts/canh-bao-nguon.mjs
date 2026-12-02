#!/usr/bin/env node
// Cổng cảnh báo thiếu nguồn: clip đã duyệt nào đăng trong ≤ 3 ngày (hoặc đã quá ngày) mà chưa có nguồn dựng.
//
//   node scripts/canh-bao-nguon.mjs --in vao.json [--hom-nay YYYY-MM-DD]
//
// --hom-nay: ngày giờ Việt Nam; thắng `hom_nay` trong file; không có cả hai thì lấy đồng hồ máy (UTC+7).
// Dạng đầu vào và đầu ra: chú thích đầu scripts/lib/canh-bao-nguon.mjs và docs/hop-dong-du-lieu.md mục "Cảnh báo thiếu nguồn".
// Mã thoát: 0 chạy xong (kể cả khi `canh_bao` rỗng), 2 đầu vào sai.
import { readFileSync } from "node:fs";
import { canhBaoNguon, homNayVN } from "./lib/canh-bao-nguon.mjs";

function co(ten) {
  const i = process.argv.indexOf(ten);
  if (i === -1) return undefined;
  const v = process.argv[i + 1];
  if (!v || v.startsWith("--")) throw new Error(`${ten} thiếu giá trị`);
  return v;
}

try {
  const f = co("--in");
  const raw = f ? readFileSync(f, "utf8") : readFileSync(0, "utf8");
  let input;
  try {
    input = JSON.parse(raw);
  } catch (e) {
    throw new Error(`đầu vào không phải JSON: ${e.message}`);
  }
  const hom_nay = co("--hom-nay") ?? input.hom_nay ?? homNayVN();
  const kq = canhBaoNguon({ ...input, hom_nay });
  for (const b of kq.bo_qua) process.stderr.write(`canh-bao-nguon: bỏ qua dòng ${b.ma}: ${b.ly_do}\n`);
  process.stdout.write(`${JSON.stringify(kq, null, 2)}\n`);
  process.exit(0);
} catch (e) {
  process.stderr.write(`canh-bao-nguon: ${e.message}\n`);
  process.exit(2);
}
