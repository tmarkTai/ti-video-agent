#!/usr/bin/env node
// Cổng Tin Facebook: nhận danh sách Reel và các lần đã lên Tin (JSON), in ra hôm nay chia sẻ Reel nào lên Tin.
//
//   node scripts/tin-facebook.mjs --in tin.json
//   cat tin.json | node scripts/tin-facebook.mjs
//
// Vào (một object):
//   hom_nay      "YYYY-MM-DD" (bắt buộc)
//   reel         [{ma, ngay_dang, link}] Reel của kênh; ngay_dang là ngày Reel lên sóng Facebook
//   tin_da_dang  [{ma, ngay}] những lần đã chia sẻ lên Tin trước đây
//
// Ra: {hom_nay, tuan:{tu,den}, da_co, con_thieu, con_ngay, can, dat:[{ma,link,ngay}], bo:[{ma,ly_do,ly_do_chu}]}
// Mã thoát: 0 chạy xong (kể cả khi `dat` rỗng), 2 đầu vào sai.
import { readFileSync } from "node:fs";
import { chonTin, LY_DO } from "./lib/tin-facebook.mjs";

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
  const kq = chonTin(input);
  for (const b of kq.bo) b.ly_do_chu = LY_DO[b.ly_do] ?? b.ly_do;
  process.stdout.write(`${JSON.stringify(kq, null, 2)}\n`);
  process.exit(0);
} catch (e) {
  process.stderr.write(`tin-facebook: ${e.message}\n`);
  process.exit(2);
}
