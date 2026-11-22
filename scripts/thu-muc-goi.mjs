/**
 * Thư mục gói đăng của một mã (I-6): số Clip đóng băng lúc thư mục được tạo lần đầu.
 *
 *   node scripts/thu-muc-goi.mjs --xuat-ra "<driveMedia>/Xuất ra" --code <mã> --slug <tên-ngắn> --clip <P>/clip.json [--nn <NN>]
 *
 * In JSON một dòng {ok, out, so_clip, NN, moi}. Mã đã có thư mục → dùng lại (số theo tên thư mục). Chưa có → số = clip.json.so_clip
 * hay --nn; tạo thư mục và ghi clip.json.so_clip. Thoát 0 xong; 3 cần chủ kênh (số đã thuộc mã khác, mã có hai thư mục), in
 * {ok:false, ly_do, needs_owner}; 2 thiếu số Clip; 1 sai cách dùng hoặc lỗi.
 */
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { resolvePackageDir } from "./lib/thu-muc-goi.mjs";

if (isMain(import.meta.url)) {
  const { flags } = parseArgs(process.argv.slice(2));
  const s = (k) => (typeof flags[k] === "string" ? flags[k] : undefined);
  if (!s("xuat-ra") || !s("code") || !s("clip")) { console.error("Cách dùng: thu-muc-goi.mjs --xuat-ra <dir> --code <mã> --slug <tên-ngắn> --clip <clip.json> [--nn <NN>]"); process.exit(1); }
  try {
    const clip = JSON.parse(readFileSync(s("clip"), "utf8"));
    const r = resolvePackageDir({ xuatRa: s("xuat-ra"), code: s("code"), nn: s("nn"), slug: s("slug"), clip });
    process.stdout.write(`${JSON.stringify(r)}\n`);
    if (!r.ok) process.exit(r.ly_do === "thieu_so_clip" ? 2 : 3);
    mkdirSync(r.out, { recursive: true });
    if (r.so_clip !== null && clip.so_clip !== r.so_clip) {
      const tmp = `${s("clip")}.tmp-${process.pid}`;
      writeFileSync(tmp, `${JSON.stringify({ ...clip, so_clip: r.so_clip }, null, 2)}\n`);
      renameSync(tmp, s("clip"));
    }
  } catch (e) { console.error(`Lỗi: ${e.message}`); process.exit(1); }
}
