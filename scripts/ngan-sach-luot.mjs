#!/usr/bin/env node
// Cổng ngân sách một lượt: hỏi xem lượt này còn nhận việc mới không, hoặc in dòng Nhật ký cuối lượt.
//
//   node scripts/ngan-sach-luot.mjs con-nhan --bat-dau <ISO> --che-do hang-ngay
//   node scripts/ngan-sach-luot.mjs mo-ta --bat-dau <ISO> --so-clip 4 --sha <sha>
//
// Tham số:
//   --bat-dau  thời điểm bắt đầu lượt, dạng ISO (lấy từ dòng Nhật ký đầu lượt)
//   --bay-gio  thời điểm so sánh, dạng ISO (mặc định: lúc chạy lệnh)
//   --che-do   tên chế độ; chế độ lạ dùng trần mặc định
//   --so-clip  số clip đã làm xong trong lượt (chỉ `mo-ta`)
//   --sha      HEAD của lượt (chỉ `mo-ta`)
//
// `con-nhan` in {nhan, da_chay_phut, tran_phut, ly_do}. Mã thoát: 0 còn nhận việc mới,
// 3 hết trần (không giao thêm clip nào trong lượt này), 2 tham số sai.
// `mo-ta` in một dòng chữ để dán vào ô `Ghi chú`, thoát 0.
import { conNhanViecMoi, moTaLuot } from "./lib/ngan-sach-luot.mjs";

function co(ten) {
  const i = process.argv.indexOf(`--${ten}`);
  if (i === -1) return undefined;
  const v = process.argv[i + 1];
  if (v === undefined || v.startsWith("--")) throw new Error(`--${ten} thiếu giá trị`);
  return v;
}

try {
  const viec = process.argv[2];
  const batDauLuc = co("bat-dau");
  const bayGio = co("bay-gio");
  const cheDo = co("che-do");

  if (viec === "con-nhan") {
    const kq = conNhanViecMoi({ batDauLuc, bayGio, cheDo });
    process.stdout.write(`${JSON.stringify(kq)}\n`);
    process.exit(kq.nhan ? 0 : 3);
  }
  if (viec === "mo-ta") {
    process.stdout.write(`${moTaLuot({ batDauLuc, ketThucLuc: bayGio, soClip: co("so-clip"), sha: co("sha") })}\n`);
    process.exit(0);
  }
  throw new Error(`việc phải là con-nhan hoặc mo-ta (nhận "${viec ?? ""}")`);
} catch (e) {
  process.stderr.write(`ngan-sach-luot: ${e.message}\n`);
  process.exit(2);
}
