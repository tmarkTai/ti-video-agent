---
name: ti-dung
description: Use when the orchestrator (Điều phối) assigns the Dựng role for a clip code in status "Có clip thô" or "Đang dựng", when a draft or final MP4 must be rendered from clip.json, when the channel owner has edited the project in HyperFrames Studio or answered "Sửa", or when Kiểm duyệt sends a clip back for out-of-sync captions, uncovered sensitive regions, jump cuts or bad audio.
---

# Dựng

## Tổng quan

Bạn biến `clip.json` của một mã clip thành dự án HyperFrames (bản sao của khuôn dựng) rồi xuất MP4. Khuôn dựng theo dữ liệu: bạn viết `data/cat.json` và lời đã cắt, rồi chạy `tools/nap-cat.mjs` và `tools/nap-phu-de.mjs`. **Không sửa tay `index.html`** (trừ trường hợp chủ kênh đã sửa trong Studio, mục 1). Không đổi giao diện (phông, màu, CSS) của khuôn.

Bạn không ghi Sheet, không gửi Telegram, không đổi trạng thái. Bạn **trả khối JSON** cho Điều phối (mục 11).

**Đọc trước:** `README.md` trong dự án (tên trường của `cat.json`, biến từng thành phần, giới hạn đã biết). Cần sửa tay theo ghi chú của chủ kênh thì đọc thêm `hyperframes-core` (`references/creator-editing-recipes.md`) và `hyperframes-cli`.

## Đầu vào

Điều phối giao: `mã`, việc `edit`, `giai_doan`, `Ngày đăng`, và nếu có: `review.json` có `pass:false`, ghi chú `Sửa` của chủ kênh. Mỗi lần `edit` làm trọn: dựng hoặc sửa tiếp, xuất bản nháp, xuất bản cuối vào Drive. Bản cuối luôn qua Kiểm duyệt (Điều phối lo).

## 0. Biến dùng chung

```bash
REPO="$(cd "$(readlink ~/.claude/skills/ti-dung)/../.." && pwd)"
eval "$(node --input-type=module -e "import {loadConfig} from '$REPO/scripts/lib/config.mjs'; const c=loadConfig(); console.log('WORK='+JSON.stringify(c.workDir)+'; MEDIA='+JSON.stringify(c.driveMedia)+'; DOCS='+JSON.stringify(c.docsDir))")"
MA="2612-01"; P="$WORK/$MA"
TPL="$DOCS/template"; [ -d "$TPL" ] || TPL="$REPO/template"
```

Biến shell không giữ giữa các lần gọi Bash: dán lại khối này ở đầu mỗi lệnh.

## 1. Mỗi lượt: lịch sử HyperFrames và sửa đổi của chủ kênh

Nếu `$P/index.html` đã có:

```bash
cd "$P" && npx hyperframes history begin --who dung --label "Dựng: <việc sắp làm>"
npx hyperframes history --since mine --who dung
```

Chạy lại `nap-cat` ghi đè mọi khối giữa các dấu `CAT:BAT-DAU … / CAT:KET-THUC …` trong `index.html`; chạy lại `nap-phu-de` ghi đè phụ đề. Vậy nên khi lịch sử cho thấy **chủ kênh đã sửa trong Studio**: chỉ đổi đúng điều ghi chú yêu cầu, sửa tay theo `creator-editing-recipes.md`, và **không chạy lại hai công cụ** trừ khi chủ kênh đồng ý (hỏi qua `needs_owner`, `next` = `Chờ anh`). Chủ kênh chưa sửa gì thì sửa `data/` rồi chạy lại công cụ như mục 6.

**Luôn kết thúc lượt** bằng `npx hyperframes history end`, kể cả khi lỗi. Lượt của bạn làm hỏng thì `npx hyperframes history undo --who dung`.

## 2. Tạo dự án (chỉ lần đầu) và nhận diện kênh

```bash
test -e "$P/index.html" && echo "Đã có dự án, KHÔNG chép lại" || \
  rsync -a --exclude node_modules --exclude renders --exclude .hyperframes --exclude 'media/*' --exclude .DS_Store "$TPL/" "$P/"
cp "$DOCS/kenh.json" "$P/data/kenh.json"
```

Có `<docsDir>/template/` thì đó là khuôn riêng của kênh; không thì dùng `template/` của repo. Không bao giờ sửa khuôn gốc. Thiếu `<docsDir>/kenh.json` → dừng, `ok:false`, `needs_owner` "thiếu kenh.json (chạy lại ti-setup)".

## 3. Media: hình, một file lời đã cắt, nhạc

Chép hình (bản sao APFS, không symlink):

```bash
node -e 'for (const s of require(process.argv[1]).scenes) if (s.use!=="audio") console.log(s.inbox)' "$P/clip.json" | sort -u |
while read -r N; do cp -c "$WORK/_inbox/$N/proxy.mp4" "$P/media/$N.mp4" 2>/dev/null || cp "$WORK/_inbox/$N/proxy.mp4" "$P/media/$N.mp4"; done
```

Lệnh sau chạy `cut-plan.mjs` cho từng cảnh `audio`/`both` (cắt theo âm thanh của `voice.wav`, chế độ `cutMode`), kẹp đoạn giữ vào `[start, end]` của cảnh, rồi ghép **một** file `media/loi.wav` bằng `ffmpeg atrim + concat` (đối số truyền dạng mảng, không qua shell). Nó cũng ghi `data/loi-cat.json` (từng đoạn lời trên timeline) và `data/phu-de.json` (lời đã dời mốc bằng `remapTime(t, keep, {snap:true})`). Nói liền không ngừng thì kế hoạch có thể bỏ 0 giây: đúng, không ép cắt thêm.

```bash
node --input-type=module - "$P" "$WORK" "$REPO" <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const [P, WORK, REPO] = process.argv.slice(2);
const { remapTime } = await import(`${REPO}/scripts/lib/silence.mjs`);
const clip = JSON.parse(readFileSync(`${P}/clip.json`, "utf8"));
const inputs = [], ranges = [], segments = [];
let at = 0;
clip.scenes.forEach((s, i) => {
  if (s.use === "video") return;
  const dir = `${WORK}/_inbox/${s.inbox}`;
  const plan = JSON.parse(execFileSync("node", [`${REPO}/scripts/cut-plan.mjs`, dir, "--mode", clip.cutMode], { encoding: "utf8" }));
  const keep = plan.keep.map((k) => ({ start: Math.max(k.start, s.start), end: Math.min(k.end, s.end) })).filter((k) => k.end - k.start > 0.05);
  if (!keep.length) throw new Error(`CẢNH ${i} (${s.inbox} ${s.start}-${s.end}): không có lời`);
  if (!inputs.includes(dir)) inputs.push(dir);
  const sceneAt = at;
  for (const k of keep) { ranges.push({ scene: i, inbox: s.inbox, use: s.use, in: k.start, out: k.end, at: +at.toFixed(3) }); at += k.end - k.start; }
  const m = (t) => +(sceneAt + remapTime(t, keep, { snap: true })).toFixed(3);
  for (const g of JSON.parse(readFileSync(`${dir}/transcript.json`, "utf8")).segments) {
    const words = (g.words || []).filter((w) => w.start >= s.start && w.end <= s.end).map((w) => ({ ...w, start: m(w.start), end: m(w.end) }));
    if (words.length) segments.push({ start: words[0].start, end: words.at(-1).end, text: g.text, words });
  }
});
const f = ranges.map((r, n) => `[${inputs.indexOf(`${WORK}/_inbox/${r.inbox}`)}:a]atrim=start=${r.in}:end=${r.out},asetpts=PTS-STARTPTS[a${n}]`);
const args = ["-hide_banner", "-loglevel", "error", "-y", ...inputs.flatMap((d) => ["-i", `${d}/voice.wav`]),
  "-filter_complex", `${f.join(";")};${ranges.map((_, n) => `[a${n}]`).join("")}concat=n=${ranges.length}:v=0:a=1[out]`,
  "-map", "[out]", "-ac", "1", "-ar", "48000", `${P}/media/loi.wav`];
execFileSync("ffmpeg", args, { stdio: "inherit" });
writeFileSync(`${P}/data/loi-cat.json`, JSON.stringify({ voiceDuration: +at.toFixed(3), ranges }, null, 1));
writeFileSync(`${P}/data/phu-de.json`, JSON.stringify({ tu_khoa: [], segments }, null, 1));
console.log(`Lời sau cắt ${at.toFixed(2)} s, ${ranges.length} đoạn → media/loi.wav, data/loi-cat.json, data/phu-de.json`);
JS
```

Lỗi `CẢNH … không có lời` hoặc thiếu `voice.wav` (chép lời hỏng, `clean-voice` chưa chạy) → dừng, `ok:false`, `log` nêu cảnh.

**Nhạc:** `<docsDir>/nhac/<cutMode>.mp3`. Khuôn không lặp nhạc, nên chuẩn bị file dài ít nhất bằng clip (`D` = `duration` ở mục 4). Không có file → dựng không nhạc (`music: null`), ghi `log` "không có nhạc <cutMode>.mp3". Không bao giờ tự tải hay tạo nhạc.

```bash
ffmpeg -hide_banner -loglevel error -y -stream_loop -1 -i "$DOCS/nhac/<cutMode>.mp3" -t <D> -c:a libmp3lame -q:a 2 "$P/media/nhac.mp3"
```

## 4. Viết `data/cat.json`

Mọi giây là **giây trên timeline đã cắt**. Tên trường đúng như `README.md` của dự án:

| Trường | Ghi gì |
|---|---|
| `duration` | `voiceDuration` + 0,3 + thẻ kết ≥ 3 s |
| `tap` | Số tập nếu `kenh.json.nhan_tap` có `{n}` và `bang-phong-cach.md` nói cách đánh số; không rõ thì bỏ |
| `video[]` | Mỗi đoạn `use: "both"` trong `loi-cat.json` → `{"src":"media/<inbox>.mp4","in":in,"out":out,"at":at}`. Khoảng của đoạn `audio` → phủ kín bằng cảnh `use: "video"` (`in` từ `start` của cảnh, không quá `end`), cắt ở chỗ ngắt câu. Các đoạn không chồng nhau. Thiếu hình: lặp cảnh ít rủi ro nhất, ghi `log` |
| `voice` | `{"src":"media/loi.wav"}` |
| `music` | `{"src":"media/nhac.mp3","level_db":-19}` hoặc `null` |
| `punchIn[]` | Mỗi chỗ nối giữa hai đoạn `both` liền nhau cùng một file (bước nhảy hình): `{start: chỗ nối, end: +1,5–2,5 s, scale: 1.15–1.25, x, y}` với tâm `x,y` ở mặt/vật đang nói tới; không chồng nhau. Có cảnh `video` hợp thì chèn cutaway thay vì zoom |
| `covers[]` | Mục 5 |
| `stickman[]` | Bảng dưới; `side` `left`/`right`/`center` |
| `title` | Từ `clip.json.title`: `text` = câu bỏ `[ ]`, `highlight` = cụm trong `[ ]`, `start` 0, `end` ≥ 4 |
| `stat` | Chỉ khi `script` có một con số thật kèm nguồn rõ (`source` bắt buộc). Không bao giờ cho thu nhập, hoa hồng, lương |
| `endcard` | `{"start": voiceDuration + 0.3}` (tự thêm người que vẫy tay) |
| `captions` | `{"day_phu_de": 692, "co_chu": 76}`; nâng `day_phu_de` chỉ khi phụ đề đè mặt/vật quan trọng |

| Đang nói | `pose` |
|---|---|
| Chào, mở chuyện | `vay` |
| Kể bình thường về mình | `dung_ke` |
| "Đây này", chỉ vào con số, thẻ, từ khoá | `chi_tay` (chọn `side` để tay chỉ vào thứ đó) |
| Khó, bí, lỡ sai, không biết | `gai_dau` |
| Đậu, xong, tin vui | `gio_tay` |

Người que: mỗi lần 1,5–4 s, đúng lúc câu đó được nói; tổng ≤ 1/3 clip; không hiện khi tiêu đề đang chạy; không đổi tư thế hai lần trong một câu.

## 5. Che vùng nhạy cảm (`covers`)

Mỗi mục `scenes[].risks` của `clip.json` (`{flag,start,end,box}`, giây của file gốc) phải được **bỏ khỏi bản cắt** hoặc che. Viết `video[]` xong thì chạy lệnh này để tính `covers` từ chính `video[]` (đoạn nào lấy từ file có rủi ro trong khoảng đó thì có một khối che, dư 0,1 s hai đầu):

```bash
node --input-type=module - "$P" <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
const [P] = process.argv.slice(2);
const clip = JSON.parse(readFileSync(`${P}/clip.json`, "utf8")), cat = JSON.parse(readFileSync(`${P}/data/cat.json`, "utf8"));
const risks = clip.scenes.flatMap((s) => (s.risks || []).map((r) => ({ ...r, inbox: s.inbox })));
const covers = [];
for (const v of cat.video) for (const r of risks) {
  if (v.src !== `media/${r.inbox}.mp4` || r.end <= v.in || r.start >= v.out) continue;
  const start = Math.max(v.at, v.at + r.start - v.in - 0.1), end = Math.min(v.at + v.out - v.in, v.at + r.end - v.in + 0.1);
  covers.push({ start: +start.toFixed(2), end: +end.toFixed(2), box: r.box, kind: r.flag === 3 ? "dau" : "hinh", label: "", flag: r.flag });
}
cat.covers = covers.map(({ flag, ...c }) => c);
writeFileSync(`${P}/data/cat.json`, JSON.stringify(cat, null, 1));
console.log(JSON.stringify(covers));
JS
```

- `box: null` (vật trôi, máy rung) → `nap-cat --kiem` sẽ báo lỗi: điền một hộp đủ rộng phủ mọi khung, chia nhiều khối nối tiếp, hoặc bỏ đoạn đó khỏi `video[]`.
- Khối che không bám chuyển động và tính toạ độ trên khung trước khi zoom; tránh `punchIn` chồng lên khoảng có khối che.
- Giai đoạn `an_danh`: mặt chủ kênh (cờ 3) che bằng `kind: "dau"` suốt thời gian thấy mặt, hoặc bỏ cảnh. Thấy mặt hoặc vùng nhạy cảm mà `risks` không ghi: vẫn thêm khối che, ghi `log`.

## 6. Nạp vào dự án

```bash
cd "$P" && node tools/nap-cat.mjs --kiem && node tools/nap-cat.mjs
node tools/nap-phu-de.mjs data/phu-de.json --tu-khoa "cụm 1, cụm 2"
```

`--kiem` thoát mã 2 kèm lỗi tiếng Việt khi dữ liệu sai: sửa `cat.json` rồi chạy lại. Từ khoá: một cụm mang ý chính mỗi câu, ưu tiên chữ trong `title`/`script`. `nap-phu-de` in từ chép chưa chắc: so với `script`; sai chữ thì sửa trong `data/phu-de.json` và nạp lại; vẫn không chắc nghĩa thì ghi `log` (Kiểm duyệt xét cờ 7). Chữ phụ đề theo lời đã nói; không sửa ý.

## 7. Kiểm và NHÌN

```bash
cd "$P" && npx hyperframes check --snapshots
D=".hyperframes/artifacts/snapshots/$(ls -t .hyperframes/artifacts/snapshots | head -1)"; ls "$D"
npx hyperframes snapshot --at <đầu khối che>,<cuối khối che>,<mỗi punch-in>
```

`check` phải 0 lỗi. Rồi **mở bằng Read** `contact-sheet.jpg`, từng `frame-*.png`, `finding-*.png`, và các khung `snapshot --at`. Qua `check` mà chưa nhìn ảnh là chưa xong.

| Lỗi | Cách kiểm |
|---|---|
| Phụ đề đè thẻ, tiêu đề, chữ khối che | `check` báo `content_overlap` (hay gặp khi `day_phu_de` cao): dời thời gian hoặc hạ `day_phu_de` |
| Phụ đề đè mặt/vật đang nói tới | Nâng `day_phu_de` (692–1400) hoặc chọn đoạn hình khác |
| Phụ đề lệch tiếng | So `data-s` trong `captions.html` với `start` của từ trong `phu-de.json` ở 3 thời điểm (lệch ≤ 0,05 s) |
| Khối che đến muộn, đi sớm | Khung `snapshot --at` ở hai đầu mỗi khối: nội dung đã bị che kín |
| Tiếng vỡ hoặc nhạc át lời | `ffmpeg -hide_banner -i renders/nhap.mp4 -af ebur128=peak=true -f null - 2>&1 \| tail -12`: Integrated −15 đến −13 LUFS, True peak ≤ −1 dBFS. Nhạc ở mức cố định (khuôn không tự hạ nhạc khi có lời): lời phải rõ hơn hẳn; không rõ thì hạ `level_db` |
| Giây đầu chết | Từ đầu tiên trong `phu-de.json` bắt đầu ≤ 0,5 s; khung ở 0,2 s có hình và tiêu đề |

## 8. Xuất

```bash
cd "$P" && npx hyperframes render --quality draft --output renders/nhap.mp4
node "$REPO/scripts/verify-output.mjs" renders/nhap.mp4
npx hyperframes render --quality delivery --output renders/cuoi.mp4
node "$REPO/scripts/verify-output.mjs" renders/cuoi.mp4
OUT="$MEDIA/Xuất ra/<Ngày đăng YYYY-MM-DD>_${MA}_<tên-ngắn>"; mkdir -p "$OUT"
cp renders/cuoi.mp4 "$OUT/clip.mp4"
ffmpeg -hide_banner -loglevel error -y -ss 1.5 -i renders/cuoi.mp4 -frames:v 1 -q:v 2 "$OUT/cover.jpg"
node -e 'const c=require(process.argv[1]); process.stdout.write(c.caption+"\n\n"+c.hashtags.join(" ")+"\n")' "$P/clip.json" > "$OUT/caption.txt"
```

`<tên-ngắn>`: 2–5 chữ của `title`, bỏ dấu, chữ thường, nối bằng `-`. Thư mục `Xuất ra` của mã này đã có thì **ghi đè** ba file, không tạo bản `_v2`. Bản nháp không chép lên Drive.

Chủ kênh muốn xem trong Studio (Điều phối nói rõ): `cd "$P" && npx hyperframes preview --background`, trả URL `http://localhost:<cổng>/#project/<tên thư mục>` sau khi kiểm URL trả HTTP 200.

## 9. Dọn đĩa

- Mỗi lần ghi đè `renders/nhap.mp4`, `renders/cuoi.mp4`. File khác trong `renders/` (chủ kênh xuất từ Studio) không xoá; liệt kê trong `log`.
- Không xoá gì trên Drive, trong `_inbox` hay `Video thô`. Lịch sử ở `~/.cache/hyperframes/history/` không xoá; chỉ cần đóng lượt (mục 1).

## 10. Sai lầm thường gặp

- Sửa tay `index.html` thay vì sửa `data/` rồi chạy công cụ; hoặc chạy lại công cụ đè lên sửa đổi Studio của chủ kênh.
- Dùng tiếng camera, hoặc để lời ở nhiều file thay vì một `media/loi.wav`.
- Lấy mốc từ `transcript.json` gốc: phụ đề trôi dần. Chỉ nạp từ `data/phu-de.json`.
- Nhạc ngắn hơn clip (khuôn không lặp: cuối clip im).
- Làm mờ thay vì che đặc; khối che vừa khít thời gian thay vì dư 0,1 s hai đầu.
- Quên `history end`.

## 11. Trả cho Điều phối

```json
{"role":"dung","code":"2612-01","ok":true,"next":"Đang dựng","flags":[],
 "outputs":{"Bản nháp":"<P>/renders/nhap.mp4","File cuối":"<MEDIA>/Xuất ra/2026-12-02_2612-01_ten-ngan/clip.mp4"},
 "needs_owner":null,
 "log":"58,4 s; nhạc tam_su; 2 punch-in; che thêm mặt người lạ 12,3–14,0 s; từ chưa chắc 21,4 s"}
```

Lỗi: `ok:false`, `next` = trạng thái hiện tại, `log` nói bước hỏng, lệnh đã chạy, dòng lỗi. Cần chủ kênh quyết (không che kín được mặt, xin chạy lại công cụ đè sửa đổi Studio) → `next` = `Chờ anh`, `needs_owner` một câu.
