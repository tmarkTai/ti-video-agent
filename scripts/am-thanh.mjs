/**
 * Âm thanh đã duyệt của kênh: nhạc nền nghe được trên loa điện thoại + một lớp tiếng hiệu ứng ở điểm nhấn.
 *
 *   node scripts/am-thanh.mjs <P> --nhac <file nhạc nguồn> [--hieu-ung-dir <thư mục>] [--config p]   (ghi stem)
 *   node scripts/am-thanh.mjs <P> --kiem                                                             (kiểm stem còn khớp)
 *   node scripts/am-thanh.mjs <P> --kiem-index                                                       (sau nap-cat: index.html phát đúng stem)
 *   node scripts/am-thanh.mjs <P> --kiem-tieng <file xuất>                                           (Kiểm duyệt: có tiếng hiệu ứng ở mỗi mốc)
 *
 * <P> = thư mục dự án (ngoài Drive/CloudStorage). Đọc data/cat.json (duration và các mốc), data/kenh.json (am_thanh), media/loi.wav.
 * Kênh chưa có am_thanh.duyet: in {"bo_qua": …}, thoát 0, không ghi gì.
 *
 * Ghi:
 *  - media/nhac.mp3 (ghi đè): nhạc lặp/cắt đúng duration, lọc trầm dưới am_thanh.nhac.loc_tram_hz, cộng g = V − khi_nghi_db − M
 *    (V, M = mean_volume dải 300 Hz–6 kHz của lời và của nhạc đã lọc), hạ khi nói (sidechaincompress, khoá = lời). Không mờ đầu
 *    cuối (nap-cat làm). Khuôn phát stem này ở 0 dB (cat.json music.tron = true).
 *  - media/hieu-ung.wav: stereo 48 kHz dài đúng duration; tiếng luot/bup/chuong/chuong_ket lấy từ <thư mục>/{luot,bup,chuong,chuong-ket}.wav
 *    đặt theo mốc của cat.json, cộng am_thanh.hieu_ung.muc_db. Không có sự kiện hay không có file nào thì không ghi, sfx = null.
 *  - data/am-thanh.json: số đo, sự kiện, sha của đầu vào (để --kiem).
 * Chống vỡ tiếng: trộn thử lời + nhạc (mờ như nap-cat) + hiệu ứng; đỉnh thật > −1 dBFS thì hạ hiệu ứng (≤ 6 dB) rồi nhạc (≤ 3 dB);
 * vẫn vượt thì thoát 1.
 * Không sửa cat.json: in {ok, cat_json: {music, sfx}, …}; vai Dựng ghi đúng hai khối đó vào cat.json.
 *
 * Hai stem dựng và đo trong thư mục tạm; chỉ khi đạt mới vào media/ cùng data/am-thanh.json (thoát 1 thì dự án y như trước).
 * Lần chạy không có hiệu ứng thì xoá media/hieu-ung.wav cũ. --nhac không được là chính media/nhac.mp3.
 *
 * --kiem: khớp → {"ok":true}, thoát 0; lệch hay thiếu (kể cả cat.json chưa khai đúng music.tron / sfx) → {"ok":false,"lech":[…]},
 *   thoát 3; không đọc được nhạc nguồn hay thư mục hiệu ứng (Drive chưa đồng bộ) mà không có lệch nào khác →
 *   {"ok":false,"chua_kiem_duoc":[…]}, thoát 4.
 * --kiem-tieng: so năng lượng 2–8 kHz của file xuất với bản tham chiếu lời + nhạc (không hiệu ứng) ở mỗi sự kiện; luot, chuong
 *   phải cao hơn ≥ 2 dB → {"ok":true,…} thoát 0; thiếu → {"ok":false,"thieu":[…],…} thoát 3.
 * --kiem-index: index.html có <audio id="nhac"> âm lượng đỉnh 1 và <audio id="hieu-ung"> đúng khi cat.json có sfx → thoát 0; không → 3.
 * Thoát 1 khi lỗi hay sai đối số.
 */
import { parseArgs, isMain } from "./lib/media.mjs";
import { loadConfig } from "./lib/config.mjs";
import { ghiAmThanh, kiemAmThanh, kiemIndex, kiemTieng } from "./lib/am-thanh.mjs";

export { ghiAmThanh, kiemAmThanh, kiemIndex, kiemTieng };

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const usage = (m) => {
    console.error(`${m ? `${m}\n` : ""}Cách dùng: am-thanh.mjs <thư mục dự án> --nhac <file nhạc> [--hieu-ung-dir <thư mục>]  |  am-thanh.mjs <thư mục dự án> --kiem`);
    process.exit(1);
  };
  const P = positional[0];
  if (!P) usage("Thiếu thư mục dự án");
  try {
    if (flags["kiem-tieng"] !== undefined) {
      if (typeof flags["kiem-tieng"] !== "string") usage("--kiem-tieng cần đường dẫn file xuất");
      const r = kiemTieng({ P, file: flags["kiem-tieng"] });
      process.stdout.write(`${JSON.stringify(r)}\n`);
      process.exit(r.ok === false ? 3 : 0);
    }
    if (flags.kiem === true || flags["kiem-index"] === true) {
      const r = flags.kiem === true ? kiemAmThanh({ P }) : kiemIndex({ P });
      process.stdout.write(`${JSON.stringify(r)}\n`);
      process.exit(r.ok !== false ? 0 : r.chua_kiem_duoc ? 4 : 3);
    }
    let forbid = [];
    try { const c = loadConfig(typeof flags.config === "string" ? flags.config : undefined); forbid = [c.driveMedia, c.docsDir].filter((x) => typeof x === "string" && !x.includes("PLACEHOLDER")); } catch {}
    const r = ghiAmThanh({
      P, forbid,
      nhac: typeof flags.nhac === "string" ? flags.nhac : undefined,
      hieuUngDir: typeof flags["hieu-ung-dir"] === "string" ? flags["hieu-ung-dir"] : undefined,
      warn: (m) => console.error(`Cảnh báo: ${m}`),
    });
    process.stdout.write(`${JSON.stringify(r)}\n`);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
}
