# Dựng `cat.json.covers` từ rủi ro của `clip.json`

Chạy sau khi đã viết `video[]` (mục 4 của SKILL.md). Lệnh chỉ lấy rủi ro **nhìn thấy** (cờ 2, 3, 4; cờ 1, 8 khi có `box`) của cảnh không phải `audio`, đổi giờ của file gốc sang giờ timeline theo từng đoạn `video[]`, và nới 0,1 s mỗi đầu (trong phạm vi đoạn đó). Nó ghi đè `cat.covers`; khối che em thêm tay (rủi ro Phân cảnh bỏ sót) thì thêm lại sau lệnh này và ghi `log`.

```bash
node --input-type=module - "$P" <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
const [P] = process.argv.slice(2);
const clip = JSON.parse(readFileSync(`${P}/clip.json`, "utf8")), cat = JSON.parse(readFileSync(`${P}/data/cat.json`, "utf8"));
const seen = (r) => [2, 3, 4].includes(r.flag) || ([1, 8].includes(r.flag) && Array.isArray(r.box));
const risks = clip.scenes.filter((s) => s.use !== "audio").flatMap((s) => (s.risks || []).filter(seen).map((r) => ({ ...r, inbox: s.inbox })));
const covers = [];
for (const v of cat.video || []) for (const r of risks) {
  if (v.src !== `media/${r.inbox}.mp4` || r.end <= v.in || r.start >= v.out) continue;
  const start = Math.max(v.at, v.at + r.start - v.in - 0.1), end = Math.min(v.at + v.out - v.in, v.at + r.end - v.in + 0.1);
  covers.push({ start: +start.toFixed(2), end: +end.toFixed(2), box: r.box ?? null, kind: r.flag === 3 ? "dau" : "hinh", label: "" });
}
cat.covers = covers;
writeFileSync(`${P}/data/cat.json`, JSON.stringify(cat, null, 1));
console.log(JSON.stringify(covers));
JS
```

Đọc kết quả: mỗi rủi ro nhìn thấy nằm trong một đoạn `video[]` phải có ít nhất một khối. Rủi ro có `box: null` mà cờ không phải 2, 3, 4 không thành khối (che cả khung chỉ cho ba cờ đó): bỏ đoạn hình đó khỏi `video[]` thay vì che.
