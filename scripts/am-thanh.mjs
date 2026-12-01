/**
 * Âm thanh đã duyệt của kênh: nhạc nền nghe được trên loa điện thoại + một lớp tiếng hiệu ứng ở điểm nhấn.
 *
 *   node scripts/am-thanh.mjs <P> --nhac <file nhạc nguồn> [--hieu-ung-dir <thư mục>] [--config p]   (ghi stem)
 *   node scripts/am-thanh.mjs <P> [--hieu-ung-dir <thư mục>]                                         (clip không nhạc: cat.json "music": null)
 *   node scripts/am-thanh.mjs <P> --kiem                                                             (kiểm stem còn khớp)
 *   node scripts/am-thanh.mjs <P> --kiem-index                                                       (sau nap-cat: index.html phát đúng stem)
 *   node scripts/am-thanh.mjs <P> --kiem-tieng <file xuất>                                           (Kiểm duyệt: có tiếng hiệu ứng ở mỗi mốc)
 *
 * Đường dẫn trong đối số được mở `~` thành thư mục nhà.
 * <P> = thư mục dự án (ngoài Drive/CloudStorage). Đọc data/cat.json (duration và các mốc), data/kenh.json (am_thanh), media/loi.wav.
 * Kênh chưa có am_thanh.duyet: in {"bo_qua": …}, thoát 0, không ghi gì.
 *
 * Ghi:
 *  - media/nhac.mp3 (ghi đè): nhạc lặp/cắt đúng duration, lọc trầm dưới am_thanh.nhac.loc_tram_hz, cộng g = V − khi_nghi_db − M
 *    (V, M = mean_volume dải 300 Hz–6 kHz của lời và của nhạc đã lọc), hạ khi nói (sidechaincompress, khoá = lời; nhạc và khoá
 *    được đệm lặng 1 s rồi cắt đúng duration, nên stem dài đúng và giống từng byte giữa các lần chạy). Không mờ đầu cuối (nap-cat làm). Khuôn phát stem này ở 0 dB (cat.json music.tron = true).
 *  - media/hieu-ung.wav: stereo 48 kHz dài đúng duration; tiếng luot/bup/chuong/chuong_ket lấy từ <thư mục>/{luot,bup,chuong,chuong-ket}.wav
 *    đặt theo mốc của cat.json, cộng am_thanh.hieu_ung.muc_db. Không có sự kiện hay không có file nào thì không ghi, sfx = null.
 *    Bụp theo luật kênh (BUP trong lib): bỏ bụp trong thẻ kết và trong khoảng nghỉ lời, mỗi bụp hạ thêm 10–13 dB (mặc định 11,
 *    nhiều hơn khi cần để lời + nhạc che được: che_db ≥ 0,5) ghi ở su_kien[].ha_muc_db, cần hạ quá 13 thì bỏ; hai bụp cách nhau
 *    ≥ 2,5 s; tối đa 7 bụp (nhiều hơn thì giữ 7 bụp rải đều). Không cần trộn tay lại.
 *  - data/am-thanh.json: số đo, sự kiện, sha của đầu vào (để --kiem).
 * Chống vỡ tiếng: riêng lời phải có đỉnh thật ≤ −1 dBFS (không thì thoát 1: chuẩn lại đỉnh media/loi.wav). File hiệu ứng nào có
 * đỉnh thật > −1 dBFS thì lệnh tự hạ riêng file đó về −1 trước khi cộng muc_db (cảnh báo nêu tên file, ghi hieu_ung.chuan_lai).
 * Nền (nhạc + hiệu ứng) được giới hạn tại chỗ — chỉ ở chỗ lời + nền vượt trần (−1,5 dBFS), xét cả đỉnh giữa hai mẫu (nội suy gấp
 * 4), nhìn trước 2 ms, nhả 50 ms, lời không đổi; mẫu không có nền thì không có gì để hạ — rồi trộn thử lời + nhạc (mờ như nap-cat)
 * + hiệu ứng; đỉnh thật còn > −1 thì hạ trần bằng phần vượt + 0,1 dB (ít nhất 0,3 dB), tối đa 6 vòng, không bao giờ dưới sàn =
 * đỉnh của riêng lời + 0,1 dB. Thoát 1, thông báo nêu nguyên nhân theo số đo: "nền bị ép quá nhiều" (nền dưới −6 dB ở quá 5% thời
 * gian có nền và quá 0,5 s; gợi ý mức hiệu ứng hay mức nhạc tuỳ chỗ bị ép), "trần đã ở sàn …" (phần vượt là đỉnh giữa hai mẫu của nền, hoặc lời
 * quá sát −1), "hết N vòng hạ trần …". Không chỗ nào chạm trần thì stem y như dựng thẳng. Số đo ở am-thanh.json gioi_han
 * {tran_dbfs, san_dbfs, so_lan_ha_tran, ha_sau_nhat_db, thoi_gian_bi_ha_s, ep_sau_s, co_nen_s, vong}.
 * Không sửa cat.json: in {ok, cat_json: {music, sfx}, …}; vai Dựng ghi đúng hai khối đó vào cat.json.
 *
 * Hai stem dựng và đo trong thư mục tạm; chỉ khi đạt mới vào media/ cùng data/am-thanh.json (thoát 1 thì dự án y như trước).
 * Lần chạy không có hiệu ứng thì xoá media/hieu-ung.wav cũ. --nhac không được là chính media/nhac.mp3.
 *
 * --kiem: khớp → {"ok":true}, thoát 0; lệch hay thiếu (kể cả cat.json chưa khai đúng music.tron / sfx) → {"ok":false,"lech":[…]},
 *   thoát 3; không đọc được nhạc nguồn hay thư mục hiệu ứng (Drive chưa đồng bộ) mà không có lệch nào khác →
 *   {"ok":false,"chua_kiem_duoc":[…]}, thoát 4.
 * --kiem-tieng: giải mã file xuất ra PCM một lần rồi so năng lượng 2–8 kHz với bản tham chiếu lời + nhạc (không hiệu ứng) ở mỗi sự
 *   kiện. Phán quyết theo mức tăng kỳ vọng: che_db = tham chiếu − riêng lớp hiệu ứng trước khi giới hạn; ky_vong_db =
 *   10·log10(1 + 10^(−che_db/10)) (mức tăng nếu tiếng có mặt đúng như đã trộn). ky_vong_db < 2 → bi_che: ghi nhận, không bao giờ
 *   tính thiếu. Còn lại, luot, chuong, chuong_ket phải tăng ≥ 0,5 × ky_vong_db (nguong_db), không thì vào "thieu" → thoát 3. Đạt
 *   → {"ok":true,…} thoát 0, kể cả khi mọi sự kiện đều bị che ("tat_ca_bi_che": true). Thoát 3 cả khi mất lớp hiệu ứng
 *   ("khong_su_kien_nao_noi": true: có sự kiện không bị che, không cái nào có, và gộp các cửa sổ đó bản xuất cao hơn tham chiếu
 *   chưa tới 0,5 dB — "tang_khong_che_db"; bắt cả clip chỉ có bup). Bụp có che_db < 0 (nổi hơn lời + nhạc) → "bup_noi", in ra
 *   stderr, thoát 3; luot/chuong/chuong_ket che_db âm không chặn (tiếng bắt buộc phải nổi). Mỗi sự kiện in ky_vong_db, ha_boi_gioi_han_db; tiếng bắt
 *   buộc bị bộ giới hạn hạ quá 6 dB thì có "canh_bao".
 * --kiem-index: index.html có <audio id="nhac"> âm lượng đỉnh 1 và <audio id="hieu-ung"> đúng khi cat.json có sfx → thoát 0; không → 3.
 * Thoát 1 khi lỗi hay sai đối số.
 */
import { homedir } from "node:os";
import { parseArgs, isMain } from "./lib/media.mjs";
import { loadConfig } from "./lib/config.mjs";
import { ghiAmThanh, kiemAmThanh, kiemIndex, kiemTieng } from "./lib/am-thanh.mjs";

export { ghiAmThanh, kiemAmThanh, kiemIndex, kiemTieng };

/** `~` hay `~/…` ở đầu đường dẫn → thư mục nhà (shell không mở khi đối số nằm trong ngoặc kép). */
export const moNha = (p) => (typeof p === "string" && (p === "~" || p.startsWith("~/")) ? homedir() + p.slice(1) : p);

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const usage = (m) => {
    console.error(`${m ? `${m}\n` : ""}Cách dùng: am-thanh.mjs <thư mục dự án> --nhac <file nhạc> [--hieu-ung-dir <thư mục>]  |  <thư mục dự án> [--hieu-ung-dir <thư mục>] (cat.json "music": null)  |  <thư mục dự án> --kiem  |  <thư mục dự án> --kiem-index  |  <thư mục dự án> --kiem-tieng <file xuất>`);
    process.exit(1);
  };
  const P = moNha(positional[0]);
  for (const k of ["nhac", "hieu-ung-dir", "kiem-tieng", "config"]) flags[k] = moNha(flags[k]);
  if (!P) usage("Thiếu thư mục dự án");
  try {
    if (flags["kiem-tieng"] !== undefined) {
      if (typeof flags["kiem-tieng"] !== "string") usage("--kiem-tieng cần đường dẫn file xuất");
      const r = kiemTieng({ P, file: flags["kiem-tieng"] });
      if (r.bup_noi?.length) console.error(`Bụp nổi hơn lời + nhạc (che_db < 0), phải hạ hoặc bỏ: ${r.bup_noi.join(", ")}`);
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
