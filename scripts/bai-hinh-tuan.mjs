#!/usr/bin/env node
// Cổng bài hình: nhận ứng viên bài hình (JSON), in ra tuần sau đăng bài nào, ngày nào, chuỗi nào lên TikTok.
//
//   node scripts/bai-hinh-tuan.mjs --in ung-vien.json
//   cat ung-vien.json | node scripts/bai-hinh-tuan.mjs
//
// Vào (một object):
//   hom_nay      "YYYY-MM-DD" (bắt buộc)
//   ngay_0       "YYYY-MM-DD" ngày 0 của kênh (kenh.json.moc_ngay.ngay_0), để tính giai đoạn
//   giai_doan_3  true khi chủ kênh đã bật bài từ bình luận
//   gio          "HH:MM" giờ đăng bài hình (mặc định 08:00, không chen giờ clip)
//   ngay_nghi    ["YYYY-MM-DD"]
//   ung_vien     [{cau, nguon, ma_clip, binh_luan, chuoi, rui_ro:[chuỗi], ghi_chu}]
//   da_dang      [{cau}] các câu đã đăng, để không đăng lại
//
// Ra: {hom_nay, tuan:{tu,den}, giai_doan, thieu, dat:[...+ngay,dang_luc,len_tiktok], bo:[...+ly_do], chuoi, chuoi_bo}
// Mã thoát: 0 chạy xong (kể cả khi `dat` rỗng), 2 đầu vào sai.
import { readFileSync } from "node:fs";
import { chonTuan, LY_DO } from "./lib/bai-hinh.mjs";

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
  const kq = chonTuan(input);
  for (const b of kq.bo) b.ly_do_chu = LY_DO[b.ly_do] ?? b.ly_do;
  for (const c of kq.chuoi_bo) c.ly_do_chu = LY_DO[c.ly_do] ?? c.ly_do;
  process.stdout.write(`${JSON.stringify(kq, null, 2)}\n`);
  process.exit(0);
} catch (e) {
  process.stderr.write(`bai-hinh-tuan: ${e.message}\n`);
  process.exit(2);
}
