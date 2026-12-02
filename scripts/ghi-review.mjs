/**
 * Ghi <thư mục dự án>/review.json cho Kiểm duyệt, tự điền giờ kiểm bằng đồng hồ máy (không gõ tay).
 *
 *   node scripts/ghi-review.mjs <thư mục dự án> --json <json|@file>
 *
 * Đặt `checkedAt` và (khi có khối `final`) `final.checkedAt` = giờ hiện tại theo múi giờ máy, dạng "2026-11-30T22:01:39+07:00",
 * đè mọi giá trị đưa vào (giờ đoán tay có thể nằm ở tương lai, và review-gate từ chối review có checkedAt ở tương lai: `review_hong`).
 * Giá trị đưa vào nằm ở tương lai thì cảnh báo ở stderr. Các trường khác giữ nguyên. Ghi qua file tạm rồi đổi tên.
 * In {ok, file, checkedAt}. Thoát 0; 1 khi sai đối số, JSON hỏng hay không ghi được.
 */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs, isMain } from "./lib/media.mjs";

const p2 = (n) => String(n).padStart(2, "0");

/** Giờ địa phương dạng ISO 8601 có múi giờ, không phần nghìn giây: "2026-11-30T22:01:39+07:00". */
export function gioDiaPhuong(d = new Date()) {
  const off = -d.getTimezoneOffset();
  const dau = off >= 0 ? "+" : "-";
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}` +
    `${dau}${p2(Math.floor(Math.abs(off) / 60))}:${p2(Math.abs(off) % 60)}`;
}

/** Điền giờ kiểm = `now` vào bản review; trả {review, tuongLai:[đường dẫn trường có giờ tương lai]}. */
export function dienGio(review, now = new Date()) {
  if (!review || typeof review !== "object" || Array.isArray(review)) throw new Error("review phải là một object JSON");
  const t = gioDiaPhuong(now), tuongLai = [];
  const xet = (v, ten) => { const ms = Date.parse(v); if (Number.isFinite(ms) && ms > now.getTime() + 60000) tuongLai.push(`${ten} = ${v}`); };
  xet(review.checkedAt, "checkedAt");
  const out = { ...review, checkedAt: t };
  if (review.final && typeof review.final === "object") { xet(review.final.checkedAt, "final.checkedAt"); out.final = { ...review.final, checkedAt: t }; }
  return { review: out, tuongLai };
}

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (!positional[0] || typeof flags.json !== "string") { console.error("Cách dùng: ghi-review.mjs <thư mục dự án> --json <json|@file>"); process.exit(1); }
  try {
    const raw = flags.json.startsWith("@") ? readFileSync(flags.json.slice(1), "utf8") : flags.json;
    const { review, tuongLai } = dienGio(JSON.parse(raw));
    for (const x of tuongLai) console.error(`Cảnh báo: ${x} nằm ở tương lai — đã thay bằng giờ máy ${review.checkedAt}.`);
    const f = join(resolve(positional[0]), "review.json");
    writeFileSync(`${f}.part`, `${JSON.stringify(review, null, 2)}\n`);
    renameSync(`${f}.part`, f);
    process.stdout.write(`${JSON.stringify({ ok: true, file: f, checkedAt: review.checkedAt })}\n`);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    process.exit(1);
  }
}
