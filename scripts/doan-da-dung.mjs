/**
 * Sổ đoạn nguồn đã dùng (A10): <workDir>/_doan-da-dung.json = [{inbox, start, end, code, cho_phep?}].
 *
 *   node scripts/doan-da-dung.mjs --nap [--tru <mã>] [--config p]            nạp sẵn từ clip.json của các dự án ĐÃ DỰNG trong workDir
 *                                                                            (có renders/nhap.json hay cuoi.json); --tru loại mã đang viết
 *   node scripts/doan-da-dung.mjs --kiem <clip.json> [--config p]            liệt kê đoạn chồng lên đoạn của mã khác (không ghi)
 *   node scripts/doan-da-dung.mjs --ghi <clip.json> [--cho-phep "<ghi chú của chủ kênh>"] [--config p]
 *
 * --ghi thay mọi mục của mã đó bằng các cảnh hiện có trong clip.json. Chồng **lời** lên lời của mã khác (> 0,05 s, cùng inbox, chưa
 * được phép) → thoát 3, không ghi, trừ khi có --cho-phep (mục chồng ghi kèm lý do). Dùng lại hình (`use: video` ở một phía) chỉ in trong
 * `canh_bao`, thoát 0. --kiem thoát 3 khi có chỗ chồng lời. --nap đánh dấu chồng lời có sẵn giữa các clip đã dựng là được phép,
 * theo đúng khoảng chồng (`cho_phep_doan`); giấy phép không lan sang đoạn lời khác của cùng mã. --cho-phep chỉ phủ đúng chỗ chồng đó.
 * `<mã>-fb` tính là cùng mã với `<mã>`.
 * In JSON một dòng. Thoát 0 xong; 3 có chỗ chồng; 1 sai cách dùng hoặc lỗi.
 */
import { readFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { loadConfig } from "./lib/config.mjs";
import { docSo, chongLan, canhBao, doanCuaClip, ghiDoan, napTuDuAn, maGoc } from "./lib/doan-da-dung.mjs";

if (isMain(import.meta.url)) {
  const { flags } = parseArgs(process.argv.slice(2));
  const usage = (m) => { console.error(`${m ? `${m}\n` : ""}Cách dùng: doan-da-dung.mjs --nap [--tru <mã>] | --kiem <clip.json> | --ghi <clip.json> [--cho-phep "<ghi chú>"] [--config p]`); process.exit(1); };
  try {
    const work = loadConfig(typeof flags.config === "string" ? flags.config : undefined).workDir;
    const clipOf = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch (e) { throw new Error(`Không đọc được ${f}: ${e.message}`); } };
    if (flags.nap === true) {
      if (flags.tru === true) usage("--tru cần mã clip");
      const r = napTuDuAn(work, { tru: typeof flags.tru === "string" ? [flags.tru] : [] });
      process.stdout.write(`${JSON.stringify({ ok: true, muc: r.so.length, du_an: r.du_an, chua_dung: r.chua_dung, chong: r.chong })}\n`);
    } else if (typeof flags.kiem === "string") {
      const clip = clipOf(flags.kiem);
      const so = docSo(work), ma = clip.goc ?? clip.code, doan = doanCuaClip(clip, maGoc(ma));
      const chong = chongLan(so, ma, doan), canh_bao = canhBao(so, ma, doan);
      process.stdout.write(`${JSON.stringify({ ok: !chong.length, chong, canh_bao })}\n`);
      process.exit(chong.length ? 3 : 0);
    } else if (typeof flags.ghi === "string") {
      const clip = clipOf(flags.ghi);
      const r = ghiDoan(work, clip, { code: clip.goc ?? clip.code, choPhep: typeof flags["cho-phep"] === "string" ? flags["cho-phep"] : undefined });
      process.stdout.write(`${JSON.stringify({ ok: true, ...r })}\n`);
    } else usage();
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.stdout.write(`${JSON.stringify({ ok: false, message: e.message, ...(e.chong ? { chong: e.chong } : {}) })}\n`);
    process.exit(e.exitCode === 3 ? 3 : 1);
  }
}
