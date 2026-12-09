# Rủi ro nhìn thấy: để nguyên hay bỏ đoạn hình (không còn khối che)

Chủ kênh chốt 08/12/2026: **không bao giờ dùng khối che** (mặt, bảng hiệu, giấy). `cat.json.covers` luôn `[]`. Chạy sau khi đã viết `video[]` (mục 4 của SKILL.md): lệnh dưới liệt kê mọi rủi ro nhìn thấy (cờ 1, 2, 3, 4, 8) của cảnh không phải `audio` còn nằm trong một đoạn `video[]`, đổi giờ của file gốc sang giờ timeline, nới 0,1 s mỗi đầu, và đặt lại `covers` = `[]`. Nó không tự cắt: em quyết từng dòng theo mục 5.

```bash
node --input-type=module - "$P" "$REPO" <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
const [P, REPO] = process.argv.slice(2);
const { kepHop } = await import(`${REPO}/scripts/lib/hop-che.mjs`);
const clip = JSON.parse(readFileSync(`${P}/clip.json`, "utf8")), cat = JSON.parse(readFileSync(`${P}/data/cat.json`, "utf8"));
const seen = (r) => [2, 3, 4].includes(r.flag) || ([1, 8].includes(r.flag) && Array.isArray(r.box));
const risks = clip.scenes.filter((s) => s.use !== "audio").flatMap((s) => (s.risks || []).filter(seen).map((r) => ({ ...r, inbox: s.inbox })));
const con = [];
for (const [i, v] of (cat.video || []).entries()) for (const r of risks) {
  if (v.src !== `media/${r.inbox}.mp4` || r.end <= v.in || r.start >= v.out) continue;
  // box kẹp vào khung 0..1080 × 0..1920; nằm hẳn ngoài khung thì không thấy được, bỏ qua
  if (Array.isArray(r.box) && kepHop(r.box) === null) continue;
  const start = Math.max(v.at, v.at + r.start - v.in - 0.1), end = Math.min(v.at + v.out - v.in, v.at + r.end - v.in + 0.1);
  con.push({ video: i, start: +start.toFixed(2), end: +end.toFixed(2), flag: r.flag, note: r.note ?? r.what ?? "" });
}
cat.covers = [];
writeFileSync(`${P}/data/cat.json`, JSON.stringify(cat, null, 1));
console.log(JSON.stringify(con));
JS
```

Mỗi dòng in ra là một rủi ro còn thấy trên timeline. Theo mục 5 của SKILL.md: để nguyên (ghi `log`), hoặc bỏ khoảng `start`–`end` khỏi đoạn `video[video]` (tách đoạn, lấp khoảng hở bằng cảnh khác hoặc cảnh người que), rồi chạy lại lệnh: dòng đã cắt không còn in ra. Toạ độ (khi cần nêu vùng trong `log`) kẹp bằng `node "$REPO/scripts/hop-che.mjs" --toa-do x0,x1,y0,y1`.
