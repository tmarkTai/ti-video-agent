/**
 * Kiểm hộp che (box [x, y, rộng, cao]) nằm trong khung 1080×1920.
 *
 *   node scripts/hop-che.mjs <file.json> [file.json …] [--kep]
 *   node scripts/hop-che.mjs --toa-do x0,x1,y0,y1          (in box đã kẹp từ toạ độ hai góc)
 *
 * Quét `covers[].box` (data/cat.json) và `scenes[].risks[].box` (clip.json, canh.json). In một dòng JSON {ok, loi:[{file, cho, box, loi}],
 * kep?:[{file, cho, truoc, sau}]}. --kep: kẹp tại chỗ box vượt khung (ghi lại file) rồi kiểm lại. Thoát 0 khi mọi box nằm trong khung,
 * 3 khi còn box sai, 1 khi lỗi đối số hay đọc file.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs, isMain } from "./lib/media.mjs";
import { kepHop, hopTuToaDo, kiemHop, kiemFile, kepFile } from "./lib/hop-che.mjs";

export { kepHop, hopTuToaDo, kiemHop, kiemFile, kepFile };

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  try {
    if (typeof flags["toa-do"] === "string") {
      const [x0, x1, y0, y1] = flags["toa-do"].split(",").map(Number);
      if (![x0, x1, y0, y1].every(Number.isFinite)) throw new Error("--toa-do cần 4 số x0,x1,y0,y1");
      process.stdout.write(`${JSON.stringify({ box: hopTuToaDo({ x0, x1, y0, y1 }) })}\n`);
      process.exit(0);
    }
    if (!positional.length) { console.error("Cách dùng: hop-che.mjs <file.json> [file.json …] [--kep]  |  --toa-do x0,x1,y0,y1"); process.exit(1); }
    const loi = [], kep = [];
    for (const f of positional) {
      const doc = JSON.parse(readFileSync(f, "utf8"));
      if (flags.kep === true) {
        const sua = kepFile(doc);
        if (sua.length) { writeFileSync(f, `${JSON.stringify(doc, null, 1)}\n`); kep.push(...sua.map((s) => ({ file: f, ...s }))); }
      }
      loi.push(...kiemFile(doc).map((x) => ({ file: f, ...x })));
    }
    const ok = loi.length === 0;
    if (!ok) for (const x of loi) console.error(`${x.file} ${x.cho}: ${x.loi.join("; ")}`);
    process.stdout.write(`${JSON.stringify({ ok, loi, ...(kep.length ? { kep } : {}) })}\n`);
    process.exit(ok ? 0 : 3);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
}
