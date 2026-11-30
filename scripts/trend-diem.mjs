#!/usr/bin/env node
// Cổng trend: nhận các ứng viên trend (JSON), in ra trend nào được đặt thành clip lẻ.
//
//   node scripts/trend-diem.mjs --in ung-vien.json
//   cat ung-vien.json | node scripts/trend-diem.mjs
//
// Vào (một object):
//   hom_nay            "YYYY-MM-DD" (bắt buộc)
//   ung_vien           [{nguon, hashtag, chu_de, bang_chung:{clip_7_ngay, xem_trung_binh, xem_cao_nhat},
//                        ngach: 0-3, lam_duoc: 0-2, khop_so_lieu: bool, rui_ro: [chuỗi], ly_do_ngach, vi_du_link}]
//   da_quet            [{ngay, hashtag, chu_de, quyet}] các dòng tab `Trend` đã có
//   ngay_da_co_clip_le ["YYYY-MM-DD"] ngày đã có clip lẻ
//   post_days          [0-6] thứ được đăng, holidays ["YYYY-MM-DD"]
//
// Ra: {hom_nay, da_dat_30_ngay, con_lai, dat: [...+ngay_dang, han_quay], bo: [...+ly_do]}
// Mã thoát: 0 chạy xong (kể cả khi `dat` rỗng), 2 đầu vào sai.
import { readFileSync } from "node:fs";
import { chonTrend, LY_DO } from "./lib/trend.mjs";

function doc() {
  const i = process.argv.indexOf("--in");
  if (i !== -1) {
    const f = process.argv[i + 1];
    if (!f) throw new Error("--in thiếu đường dẫn");
    return readFileSync(f, "utf8");
  }
  return readFileSync(0, "utf8");
}

try {
  const raw = doc();
  let input;
  try {
    input = JSON.parse(raw);
  } catch (e) {
    throw new Error(`đầu vào không phải JSON: ${e.message}`);
  }
  const kq = chonTrend(input);
  for (const b of kq.bo) b.ly_do_chu = LY_DO[b.ly_do] ?? b.ly_do;
  process.stdout.write(`${JSON.stringify(kq, null, 2)}\n`);
  process.exit(0);
} catch (e) {
  process.stderr.write(`trend-diem: ${e.message}\n`);
  process.exit(2);
}
