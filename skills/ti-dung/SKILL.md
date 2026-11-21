---
name: ti-dung
description: Use when the orchestrator (Điều phối) assigns the Dựng role for a clip code in status "Có clip thô" or "Đang dựng", when a draft or final MP4 must be rendered from clip.json, when the channel owner has edited the project in HyperFrames Studio or answered "Sửa", or when Kiểm duyệt sends a clip back for out-of-sync captions, uncovered sensitive regions, jump cuts or bad audio.
---

# Dựng

## Tổng quan

Bạn biến `clip.json` của một mã clip thành dự án HyperFrames (bản sao của khuôn dựng) rồi xuất MP4. Bạn chỉ đổi **dữ liệu và thời gian** (cảnh nào, từ giây nào, chữ gì, che ở đâu); không đổi giao diện (phông, màu, hiệu ứng, bố cục, CSS) của khuôn đã duyệt.

Bạn không ghi Sheet, không gửi Telegram, không đổi trạng thái. Bạn **trả khối JSON** cho Điều phối (mục 12).

**BẮT BUỘC đọc trước khi sửa HTML:** `hyperframes-core` (kèm `references/creator-editing-recipes.md`, `references/sub-compositions.md`), `hyperframes-studio`, `hyperframes-cli`; `hyperframes-audio` cho fade và mức nhạc nền. Cách dùng từng nút của khuôn: `README.md` trong dự án.

## Đầu vào

Điều phối giao: `mã`, việc `edit`, `giai_doan`, `Ngày đăng`, và nếu có: `review.json` có `pass:false`, ghi chú `Sửa` của chủ kênh. Mỗi lần `edit` làm trọn: dựng hoặc sửa tiếp, xuất bản nháp, xuất bản cuối vào Drive. Bản cuối luôn phải qua Kiểm duyệt (Điều phối lo).

## 0. Biến dùng chung

```bash
REPO="$(cd "$(readlink ~/.claude/skills/ti-dung)/../.." && pwd)"
eval "$(node --input-type=module -e "import {loadConfig} from '$REPO/scripts/lib/config.mjs'; const c=loadConfig(); console.log('WORK='+JSON.stringify(c.workDir)+'; MEDIA='+JSON.stringify(c.driveMedia)+'; DOCS='+JSON.stringify(c.docsDir))")"
MA="2612-01"            # mã do Điều phối giao
P="$WORK/$MA"           # thư mục dự án; clip.json đã có sẵn ở đây
TPL="$DOCS/template"; [ -d "$TPL" ] || TPL="$REPO/template"
```

Biến shell không giữ giữa các lần gọi Bash: dán lại khối này ở đầu mỗi lệnh. Không viết cứng đường dẫn nào khác.

## 1. Mở và đóng mỗi lượt: lịch sử HyperFrames

Nếu `$P/index.html` đã có (lượt thứ hai trở đi):

```bash
cd "$P"
npx hyperframes history begin --who dung --label "Dựng: <việc sắp làm>"
npx hyperframes history --since mine --who dung
```

Mọi file chủ kênh đã đổi trong Studio là **của chủ kênh**: sửa tiếp trên đó, không ghi đè, không chạy lại bước sinh ra file đó. Đặc biệt: `tools/nap-phu-de.mjs` viết lại **toàn bộ** khối phụ đề trong `compositions/captions.html`; chủ kênh đã sửa phụ đề thì sửa tay từng dòng `<p class="cg">`.

**Luôn kết thúc lượt** bằng `npx hyperframes history end`, kể cả khi lỗi. Bản bạn vừa sửa làm hỏng thì `npx hyperframes history undo --who dung`, không tự sửa ngược bằng tay.

## 2. Tạo dự án (chỉ lần đầu)

```bash
test -e "$P/index.html" && echo "Đã có dự án, KHÔNG chép lại" || \
  rsync -a --exclude node_modules --exclude renders --exclude .hyperframes \
    --exclude 'media/*' --exclude .DS_Store "$TPL/" "$P/"
```

Có `<docsDir>/template/` thì đó là khuôn riêng của kênh; không thì dùng `template/` của repo. Không bao giờ sửa khuôn gốc. Bỏ `.hyperframes/` để dự án có lịch sử riêng; bỏ `media/*` vì đó là cảnh mẫu. Rồi chạy `history begin` như mục 1.

## 3. Đưa media vào `media/`

**Chép**, không symlink: dự án phải tự mở được trong Studio và render một mình, kể cả khi `_inbox` đã bị dọn. `cp -c` (bản sao APFS) gần như không tốn thêm chỗ.

```bash
node -e 'for (const s of require(process.argv[1]).scenes) console.log(s.inbox, s.use)' "$P/clip.json" |
while read -r N USE; do
  I="$WORK/_inbox/$N"
  [ "$USE" != audio ] && { cp -c "$I/proxy.mp4" "$P/media/$N.mp4" 2>/dev/null || cp "$I/proxy.mp4" "$P/media/$N.mp4"; }
  [ "$USE" != video ] && { cp -c "$I/voice.wav" "$P/media/${N}_voice.wav" 2>/dev/null || cp "$I/voice.wav" "$P/media/${N}_voice.wav"; }
done
```

Lời nói **luôn** lấy từ `voice.wav` đã làm sạch. Tiếng camera bị bỏ hẳn: mọi `<video>` để `muted`, và xoá các `<audio>` trỏ vào file `.mp4` của khuôn. Thiếu `voice.wav` ở cảnh `audio`/`both` (chép lời hỏng hoặc `clean-voice` chưa chạy) → dừng, `ok:false`, `log` "thiếu voice.wav: <inbox>".

## 4. Danh sách cắt và phụ đề

Khoảng lặng cắt theo **âm thanh của `voice.wav`** (không theo khoảng hở giữa các từ): mỗi thư mục inbox một lệnh `cut-plan.mjs` theo `cutMode` (`gon`: nhịp nhanh; `tam_su`: giữ khoảng ngừng có ý nghĩa). Đoạn giữ được kẹp vào `[start, end]` của cảnh; mốc từng từ dời theo bằng `remapTime(t, keep, {snap:true})`.

```bash
node --input-type=module - "$P" "$WORK" "$REPO" <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const [P, WORK, REPO] = process.argv.slice(2);
const { remapTime } = await import(`${REPO}/scripts/lib/silence.mjs`);
const clip = JSON.parse(readFileSync(`${P}/clip.json`, "utf8"));
const pieces = [], segments = [];
let at = 0;
clip.scenes.forEach((s, i) => {
  if (s.use === "video") return;
  const dir = `${WORK}/_inbox/${s.inbox}`;
  const plan = JSON.parse(execFileSync("node", [`${REPO}/scripts/cut-plan.mjs`, dir, "--mode", clip.cutMode], { encoding: "utf8" }));
  const keep = plan.keep.map((k) => ({ start: Math.max(k.start, s.start), end: Math.min(k.end, s.end) })).filter((k) => k.end - k.start > 0.05);
  const tr = JSON.parse(readFileSync(`${dir}/transcript.json`, "utf8"));
  const segs = tr.segments
    .map((g) => ({ ...g, words: (g.words || []).filter((w) => w.start >= s.start && w.end <= s.end) }))
    .filter((g) => g.words.length);
  if (!keep.length || !segs.length) return console.error(`CẢNH ${i} (${s.inbox} ${s.start}-${s.end}): không có lời`);
  const sceneAt = at;
  for (const k of keep) {
    pieces.push({ scene: i, inbox: s.inbox, use: s.use, mediaStart: k.start, duration: +(k.end - k.start).toFixed(3), start: +at.toFixed(3) });
    at += k.end - k.start;
  }
  const m = (t) => { const r = remapTime(t, keep, { snap: true }); return r === null ? null : +(sceneAt + r).toFixed(3); };
  for (const g of segs) {
    const words = g.words.map((w) => ({ ...w, start: m(w.start), end: m(w.end) })).filter((w) => w.start !== null && w.end !== null);
    if (words.length) segments.push({ start: words[0].start, end: words.at(-1).end, text: g.text, words });
  }
  console.log(`cảnh ${i}: giữ ${keep.length} đoạn`);
});
writeFileSync(`${P}/data/cat-loi.json`, JSON.stringify({ cutMode: clip.cutMode, duration: +at.toFixed(3), pieces }, null, 1));
writeFileSync(`${P}/data/phu-de.json`, JSON.stringify({ tu_khoa: [], segments }, null, 1));
console.log(`Lời sau cắt dài ${at.toFixed(2)}s, ${pieces.length} đoạn → data/cat-loi.json, data/phu-de.json`);
JS
```

Nói liền không ngừng thì kế hoạch có thể bỏ 0 giây: vậy là đúng, không ép cắt thêm. Có dòng `CẢNH … không có lời` → dừng, `ok:false` (Phân cảnh cần xem lại `start`/`end`, hoặc bản chép lời hỏng). Mọi mốc từ đây là **giây trên timeline đã cắt**.

Nạp phụ đề (chỉ khi chủ kênh chưa sửa phụ đề, xem mục 1):

```bash
cd "$P" && node tools/nap-phu-de.mjs data/phu-de.json --tu-khoa "cụm 1, cụm 2"
```

Từ khoá: 1 cụm mỗi câu, cụm mang ý chính (con số, việc làm, cảm xúc), ưu tiên chữ trong `title`/`script`. Máy in ra từ chép chưa chắc: so với `script` trong `clip.json` rồi sửa tay chữ trong `captions.html`; vẫn không chắc nghĩa thì ghi vào `log` (Kiểm duyệt xét cờ 7). Chữ phụ đề theo lời đã nói; không sửa ý.

## 5. Ghép timeline trong `index.html`

Cách viết thẻ cắt, nối, trim: theo `creator-editing-recipes.md`. Track theo bảng trong `README.md` của dự án (0 cảnh quay, 1 che, 2 thẻ, 3 người que, 4 phụ đề, 10 tiếng). Mỗi id duy nhất.

- **Lời (track 10):** mỗi phần tử của `pieces` là một `<audio id="loi-N" src="media/<inbox>_voice.wav">` với `data-start=start`, `data-duration=duration`, `data-media-start=mediaStart`, `data-volume="1"`.
- **Cảnh `both` (nói liền):** mỗi piece là một `<video muted playsinline src="media/<inbox>.mp4">` cùng `data-start`/`data-duration`/`data-media-start` với `<audio>` của nó.
- **Cảnh `audio` (lời kể đè hình):** hình là các cảnh `use: "video"` đặt nối nhau phủ kín khoảng thời gian đó, `data-media-start` = `start` của cảnh, mỗi đoạn không dài hơn `end - start` của cảnh. Cắt hình ở chỗ ngắt câu. Thiếu hình: lặp cảnh ít rủi ro nhất, ghi `log`.
- **Chỗ nối trên cảnh nói liền:** hai piece `both` liền nhau từ cùng một file là một bước nhảy hình. Che bằng cutaway: 1–2 giây cảnh `video` trùm lên chỗ nối (bắt đầu ≥ 0,5 s trước, kết thúc ≥ 0,5 s sau), tiếng vẫn là lời. Không có cảnh `video` nào để chèn → để nguyên, ghi `log`. Khuôn chưa có nút phóng to (punch-in): không tự viết CSS `transform` để thay.
- **Root:** `data-duration` của `#root` = `duration` trong `cat-loi.json` + độ dài thẻ kết. Host phụ đề `#phu-de` dài bằng root.

## 6. Nhạc nền

Nhạc không lời của kênh ở `<docsDir>/nhac/<cutMode>.mp3` (`tam_su.mp3` êm, `gon.mp3` sáng hơn). Không có file đó → dựng không nhạc, ghi `log` "không có nhạc <cutMode>.mp3". Không bao giờ tự tải hay tạo nhạc.

```bash
M="$DOCS/nhac/$(node -p 'require(process.argv[1]).cutMode' "$P/clip.json").mp3"; D=<data-duration của #root>
ffmpeg -hide_banner -loglevel error -y -stream_loop -1 -i "$M" -t "$D" -c:a aac -b:a 192k "$P/media/nhac.m4a"
ffmpeg -hide_banner -nostats -i "$P/media/nhac.m4a" -af ebur128 -f null - 2>&1 | grep -E "^\s+I:" | tail -1
```

Một `<audio id="nhac" src="media/nhac.m4a">` trên track riêng (11), `data-start="0"`, `data-duration` = root. Mức: nhạc khoảng −32 đến −34 LUFS (thấp hơn lời ~−14 LUFS 18–20 dB), tức `data-volume` = 10^((−33 − I)/20) với `I` vừa đo. Fade vào 0,5 s, fade ra 1,5 s theo `hyperframes-audio`. Ở mức này không cần tự động hạ nhạc (ducking).

## 7. Lớp chữ và đồ hoạ (track 2, 3)

- **Tiêu đề vàng:** `tieu_de` = `title` trong `clip.json`, `[ ]` quanh một cụm. Bắt đầu ở 0, giữ ≥ 4 giây. `nhan` để `""` nếu tài liệu kênh không quy định.
- **Thẻ số liệu** (`stat-card`): chỉ khi `script` có một con số thật kèm nguồn rõ (`nguon` bắt buộc). Không bao giờ cho thu nhập, hoa hồng, lương (cờ 1).
- **Thẻ kết** (`endcard`): sau lời cuối, ≥ 3 giây, cùng người que `vay` ở `ben: "giua"`, `cao: 420`. Phụ đề tắt trước khi thẻ kết hiện. Chữ trên thẻ kết lấy từ `<docsDir>/bang-phong-cach.md`; không tự đặt.
- **Người que** (`stickman`), chọn theo ý đang nói:

| Đang nói | `tu_the` |
|---|---|
| Chào, mở chuyện, tạm biệt | `vay` |
| Kể bình thường về mình | `dung-ke` |
| "Đây này", chỉ vào con số, thẻ, từ khoá | `chi-tay` (đặt `ben` sao cho tay chỉ vào thứ đó) |
| Khó, bí, lỡ sai, không biết | `gai-dau` |
| Đậu, xong, tin vui | `mung` |

Mỗi khối 1,5–4 giây, đúng lúc câu đó được nói. Tổng thời gian người que hiện ≤ 1/3 clip, không hiện khi tiêu đề đang chạy, không đổi tư thế hai lần trong một câu.

## 8. Che vùng nhạy cảm (track 1)

Mỗi mục trong `scenes[].risks` (`{flag,start,end,box:[x,y,w,h]}`, giây của file gốc, toạ độ khung 1080×1920) phải được **bỏ khỏi bản cắt** hoặc che bằng `compositions/cover.html`. Không bao giờ làm mờ.

1. Đổi giây gốc sang giây timeline: cảnh `both` dùng `data-start + (t - data-media-start)` của piece chứa `t`; cảnh `video` cũng vậy. Khoảng rủi ro vắt qua chỗ cắt thì mỗi đoạn còn lại một khối che.
2. Khối che bắt đầu sớm hơn 0,1 s và kết thúc muộn hơn 0,1 s so với khoảng rủi ro (kẹp trong đoạn hình đó).
3. Toạ độ: `x,y,rong,cao` = `box`, nới thêm 40 px mỗi phía nếu nội dung trượt trong khung. `box: null` → che vùng rộng đủ phủ mọi khung, hoặc bỏ cảnh.
4. `kieu: "khoi"` cho giấy tờ, màn hình, đề thi, mã QR, số tài khoản, biển số, logo; `kieu: "dau"` để che mặt.
5. Giai đoạn `an_danh`: mặt chủ kênh (có cờ 3) thấy ở bất kỳ khung nào phải che bằng `kieu: "dau"` suốt thời gian thấy mặt, hoặc bỏ cảnh. Thấy mặt hoặc vùng nhạy cảm mà `risks` không ghi: vẫn che, ghi `log`.

## 9. Kiểm và NHÌN

```bash
cd "$P" && npx hyperframes check --snapshots
D=".hyperframes/artifacts/snapshots/$(ls -t .hyperframes/artifacts/snapshots | head -1)"; ls "$D"
npx hyperframes snapshot --at <đầu khối che>,<cuối khối che>,<mỗi chỗ nối>
```

`check` phải 0 lỗi. Rồi **mở bằng Read** `contact-sheet.jpg`, từng `frame-*.png`, `finding-*.png`, và các khung `snapshot --at`. Qua `check` mà chưa nhìn ảnh là chưa xong. Đối chiếu bảng mục 11.

## 10. Xuất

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

`<tên-ngắn>`: 2–5 chữ của `title`, bỏ dấu, chữ thường, nối bằng `-`. Render vào `renders/` rồi mới chép sang Drive. Thư mục `Xuất ra` của mã này đã có thì **ghi đè** ba file trong đó, không tạo thư mục hay bản `_v2` mới. Bản nháp không chép lên Drive.

Chủ kênh muốn xem trong Studio (Điều phối nói rõ): `cd "$P" && npx hyperframes preview --background`, trả URL `http://localhost:<cổng>/#project/<tên thư mục>` sau khi kiểm URL trả HTTP 200.

## 11. Lỗi làm bản dựng trông nghiệp dư

| Lỗi | Cách kiểm |
|---|---|
| Phụ đề đè lên chủ thể | Dải phụ đề cố định khoảng y 968–1248 (khuôn chưa có nút đổi vị trí). Đè mặt/vật đang nói tới → chọn đoạn hình khác; không có → ghi `log`. Không sửa CSS |
| Chữ ra ngoài vùng an toàn | `check` không có `outside_safe_zone`; không sửa CSS để né |
| Phụ đề lệch tiếng sau khi cắt | Phụ đề chỉ nạp từ `data/phu-de.json`. Snapshot 3 thời điểm có từ khoá, so `data-s` với `start` của từ trong `phu-de.json` (lệch ≤ 0,05 s) |
| Hình nhảy | Mỗi chỗ nối giữa hai piece `both` cùng file có cutaway, hoặc đã ghi `log` |
| Người que tranh chỗ với phụ đề | Khi phụ đề đang hiện: `cach_day + cao ≤ 692` (mặc định 380 + 300). `ben: "giua"`, `cao: 420` chỉ khi không có phụ đề |
| Khối che đến muộn, đi sớm | `npx hyperframes timeline --json`: khối che `absStart ≤ đầu rủi ro − 0,1`, `absEnd ≥ cuối rủi ro + 0,1`; nhìn khung `snapshot --at` ở hai đầu |
| Tiếng vỡ hoặc nhạc át lời | `ffmpeg -hide_banner -i renders/nhap.mp4 -af ebur128=peak=true -f null - 2>&1 \| tail -12`: Integrated −15 đến −13 LUFS, True peak ≤ −1 dBFS. Nghe một đoạn: lời phải rõ hơn hẳn nhạc |
| Giây đầu chết | Từ đầu tiên trong `phu-de.json` bắt đầu ≤ 0,5 s; khung ở 0,2 s có hình và tiêu đề |

## 12. Trả cho Điều phối

```json
{"role":"dung","code":"2612-01","ok":true,"next":"Đang dựng","flags":[],
 "outputs":{"Bản nháp":"<P>/renders/nhap.mp4","File cuối":"<MEDIA>/Xuất ra/2026-12-02_2612-01_ten-ngan/clip.mp4"},
 "needs_owner":null,
 "log":"58,4 s; nhạc tam_su; che thêm mặt người lạ 12,3–14,0 s; từ chưa chắc 21,4 s"}
```

Lỗi: `ok:false`, `next` = trạng thái hiện tại, `log` nói bước hỏng, lệnh đã chạy, dòng lỗi. Cần chủ kênh quyết (ví dụ không che kín được mặt) → `next` = `Chờ anh`, `needs_owner` một câu.

## Dọn đĩa

- Mỗi lần ghi đè `renders/nhap.mp4` và `renders/cuoi.mp4`. File khác trong `renders/` (chủ kênh xuất từ Studio) không xoá; liệt kê trong `log`.
- Không xoá gì trên Drive, trong `_inbox` hay `Video thô`. Lịch sử ở `~/.cache/hyperframes/history/` không xoá; chỉ cần đóng lượt (mục 1).

## Sai lầm thường gặp

- Để tiếng camera hoặc `<video>` không `muted`: tiếng đôi, ồn.
- Lấy mốc từ `transcript.json` gốc sau khi đã cắt: phụ đề trôi dần.
- Cắt lặng bằng khoảng hở giữa các từ thay vì `cut-plan.mjs`.
- Chạy lại `rsync` hoặc `nap-phu-de.mjs` trên dự án chủ kênh đã sửa.
- Đổi màu, phông, cỡ chữ, vị trí bằng CSS "cho đẹp hơn": sai phạm vi; chỉ đổi dữ liệu.
- Làm mờ thay vì che đặc; khối che vừa khít thời gian thay vì dư 0,1 s hai đầu.
- Nhạc to ngang lời, hoặc tự tìm nhạc ngoài `<docsDir>/nhac/`.
- Quên `history end`.
