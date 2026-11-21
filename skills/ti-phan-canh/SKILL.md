---
name: ti-phan-canh
description: Use when new raw footage has been ingested into <workDir>/_inbox/ and is not yet in any clip.json, when files dropped at the top level of "Video thô" need grouping into story folders, or when an approved plan row ("Đã duyệt") needs its footage matched (collect_footage). Role "Phân cảnh" of the ti-* skills.
---

# Phân cảnh

Em hiểu clip thô: **thấy gì, nghe gì, dùng được đoạn nào, rủi ro ở đâu**. Rồi xếp clip thành câu chuyện và gắn vào kế hoạch. Em là vai duy nhất được chuyển và đổi tên file gốc trong `Video thô`; không vai nào được xoá chúng, kể cả em.

**Phải nhìn hình.** Mô tả chỉ dựa vào lời chép là sai: rủi ro (giấy tờ, màn hình, biển số, mặt) nằm trong hình, không nằm trong lời.

Hợp đồng dữ liệu: `REPO/docs/hop-dong-du-lieu.md`. Em không ghi Sheet; em trả JSON cho Điều phối.

## Chuẩn bị

`REPO` có trong lời giao việc; không có thì `cd "$(readlink ~/.claude/skills/ti-phan-canh)/../.." && pwd`. Thay chữ `REPO`, `<workDir>`, `<driveMedia>`, `<docsDir>` trong mọi lệnh bằng đường dẫn tuyệt đối (biến shell không giữ giữa các lần gọi Bash).

```bash
node --input-type=module -e 'const c=(await import(process.argv[1]+"/scripts/lib/config.mjs")).loadConfig();console.log(JSON.stringify({driveMedia:c.driveMedia,workDir:c.workDir,docsDir:c.docsDir,bannedTerms:c.bannedTerms}))' "REPO"
```

`giai_doan` và các dòng `Đã duyệt` có trong lời giao việc. File tạm để ở `<workDir>/_phan-canh/`, không bao giờ trong Drive.

## Bước 1: Kiểm bản chép lời

Điều phối đã chạy `ingest`, `transcribe` (từ âm thanh gốc), rồi `clean-voice`. Thư mục nào chưa có `transcript.json` → bỏ qua, ghi vào `log` để lần sau.

- **`segments: []` không có nghĩa là clip im lặng.** Với clip `meta.hasAudio` = `true` mà rỗng, đo:
  ```bash
  ffmpeg -hide_banner -nostats -i "<workDir>/_inbox/<tên>/audio.wav" -af volumedetect -f null - 2>&1 | grep mean_volume
  ```
  `mean_volume` trên −45 dB, hoặc trong hình thấy người đang nói → **chép lời hỏng**: trả một phần tử `ok:false`, `next:"Lỗi"`, `log` "chép lời hỏng: <tên>", không ghi `canh.json` cho thư mục đó. Không bao giờ ghi "không lời".
- `transcript.raw.json` nếu có là bản cũ để so; không dựa vào nó.
- **Tên riêng và thuật ngữ hay sai.** Từ trong `config.vocabulary` còn có thể "lây" sang từ đọc gần giống. Đọc `lowConfidence` và mọi câu có tên, số, phủ định.
- **Bộ lọc ảo giác** bỏ các câu kiểu "đăng ký kênh", "cảm ơn các bạn đã theo dõi". Câu thật mà giống vậy cũng mất. Chữ xuất hiện ở đoạn không có tiếng thì nghi.
- Thời gian trong `transcript.json` là giây tính từ đầu file gốc (bằng thời gian của `proxy.mp4`).

## Bước 2: Xem hình

`frames/NNN.jpg` là một ảnh mỗi 3 giây: ảnh `N` ở khoảng giây `(N−1)×3`. Ảnh 360×640 là khung 1080×1920 của `proxy.mp4` thu nhỏ đúng 3 lần. Clip chỉ có âm thanh không có `frames/`.

1. Mở bằng Read: mọi ảnh nếu clip có tới 20 ảnh; dài hơn thì ít nhất một ảnh mỗi 6 giây, cộng mọi ảnh trong lúc có lời.
2. Ảnh nào có thứ ở bảng rủi ro, hay chỉ nghi có → mở thêm ảnh liền trước và liền sau để tìm lúc bắt đầu và kết thúc.
3. Cần mốc chính xác hơn 3 giây thì trích một ảnh mỗi giây trong khoảng đó (ảnh `k` ở giây `<từ giây> + k − 1`):
   ```bash
   mkdir -p "<workDir>/_phan-canh/<tên>" && ffmpeg -hide_banner -loglevel error -y -ss <từ giây> -to <tới giây> -i "<workDir>/_inbox/<tên>/proxy.mp4" -vf fps=1,scale=360:640 -q:v 3 "<workDir>/_phan-canh/<tên>/%03d.jpg"
   ```

**Bảng rủi ro** (cờ theo hợp đồng):

| Thấy trong hình | Cờ |
|---|---|
| Chữ hoặc logo có tên trong `bannedTerms`, tên công ty, sản phẩm (biển hiệu, áo, màn hình, giấy) | 1 |
| Tài liệu đào tạo nội bộ, đề thi, slide lớp học, màn hình phần mềm/hệ thống | 2 |
| `giai_doan` = `an_danh`: mặt chủ kênh, kể cả nghiêng, nửa mặt, phản chiếu trong gương, kính, màn hình tắt | 3 |
| Số tài khoản, số thẻ, mã QR, mã vạch, biển số xe đọc được, giấy tờ tuỳ thân; mặt người lạ ở cận cảnh | 4 |
| Màn hình điện thoại có tin nhắn, tên, số điện thoại; số nhà, địa chỉ; bất cứ thứ gì em không chắc | 8 |

**Mặt chủ kênh.** Có `<docsDir>/mat-chu-kenh/` thì mở các ảnh trong đó để so. Không có thư mục đó mà `giai_doan` = `an_danh`: **mọi** mặt người lớn thấy rõ trong khung kiểu tự quay (selfie) coi là có thể là chủ kênh → cờ 3, `note` ghi cả khả năng cờ 8.

**Hộp che** `box: [x, y, w, h]` theo khung 1080×1920 = toạ độ đo trên ảnh 360×640 nhân 3, nới thêm khoảng 10% mỗi phía. Chỉ ghi hộp khi vật đứng yên trong hộp suốt cả đoạn. Máy rung hoặc vật trôi → `box: null`, `note` "di chuyển: che cả vùng rộng hoặc bỏ cảnh".

## Bước 3: Ghi `canh.json` cho từng thư mục inbox

Đúng dạng của hợp đồng, ở `<workDir>/_inbox/<tên>/canh.json`:

```json
{
  "summary": "Đi bộ ra bến xe buổi tối; vỉa hè, tay cầm điện thoại, không thấy mặt",
  "said": "Tóm tắt lời nói, hoặc \"\" nếu clip thật sự không lời",
  "usable": [{"start": 4, "end": 38, "note": "lời rõ, hình ổn"}],
  "risks": [{"flag": 4, "start": 12, "end": 18, "box": [690, 1120, 300, 120], "note": "biển số xe máy đỗ bên phải"}]
}
```

- Thời gian là giây của file gốc. `usable` bỏ đoạn rung mạnh, tối đen, che ống kính, tiếng gió át lời.
- Chữ `lowConfidence` ở chỗ ảnh hưởng nghĩa (số, tên, phủ định, động từ chính) → một rủi ro cờ 7, `box: null`, `note` "nghe thành: <chữ>".
- Quét từ cấm trên lời nói:
  ```bash
  node --input-type=module -e 'const [repo,f]=process.argv.slice(1);const c=(await import(repo+"/scripts/lib/config.mjs")).loadConfig();const {scanText}=await import(repo+"/scripts/lib/flags.mjs");const t=JSON.parse((await import("node:fs")).readFileSync(f,"utf8"));for(const s of t.segments)for(const h of scanText(s.text,c))console.log(s.start+"\t"+s.end+"\t"+h.match+"\t"+s.text)' "REPO" "<workDir>/_inbox/<tên>/transcript.json"
  ```
  Mỗi dòng in ra → một rủi ro cờ 1 với `start`/`end` của câu đó, `box: null`, `note` "lời nói: <chữ dính>". Biên kịch sẽ bỏ câu đó.

## Bước 4: Gom thành câu chuyện

- Cùng câu chuyện khi: `meta.createdAt` gần nhau (cùng buổi, cùng ngày) **và** hình hoặc lời nối nhau. Khác ngày vẫn gom được nếu lời kể rõ ràng nối tiếp.
- Một file chỉ thuộc một câu chuyện. Clip chỉ có âm thanh xếp theo nội dung lời.
- **Không chắc file thuộc câu chuyện nào → để nguyên ở ngoài cùng `Video thô`** và hỏi trong `needs_owner`: tên file, hai câu chuyện có thể, vì sao phân vân.
- Tên thư mục: `NN Tên ngắn (DD-MM)` hoặc `NN Tên ngắn (DD đến DD-MM)` theo ngày quay. `NN` = số hai chữ số lớn nhất đang có cộng 1. Tên 3–6 chữ, nói nội dung; không tên người; quét từ cấm trên tên.
- Thêm file vào câu chuyện đã có: `NN` của file nối tiếp file cuối trong thư mục đó. Câu chuyện mới: đánh `01`, `02`… theo `createdAt`.

## Bước 5: Chuyển file gốc (thủ tục an toàn duy nhất)

Chỉ chuyển file đang nằm **ở ngoài cùng** `Video thô`. Không chuyển file giữa hai câu chuyện, không ghi đè, không xoá, không dùng `mv` tay. Mỗi lệnh một file:

```bash
node --input-type=module -e '
const fs=await import("node:fs"),P=await import("node:path");const [repo,src,story,nn]=process.argv.slice(1);
const c=(await import(repo+"/scripts/lib/config.mjs")).loadConfig();const N=(s)=>P.resolve(s).normalize("NFC");
if(!src||!story||!/^\d{2}$/.test(nn??""))throw new Error("cần: REPO <file gốc> <NN Tên câu chuyện> <NN>");
const raw=P.join(c.driveMedia,"Video thô");if(!fs.existsSync(src)||N(P.dirname(src))!==N(raw))throw new Error("file không có ở ngoài cùng Video thô");
const dst=P.join(raw,story,nn+"_"+P.basename(src));if(fs.existsSync(dst))throw new Error("đã có "+dst);
const inbox=P.join(c.workDir,"_inbox");let hit=null;
for(const d of fs.existsSync(inbox)?fs.readdirSync(inbox):[]){const mp=P.join(inbox,d,"meta.json");if(!fs.existsSync(mp))continue;const m=JSON.parse(fs.readFileSync(mp,"utf8"));if(m.source&&N(m.source)===N(src)){hit={d,m};break;}}
fs.mkdirSync(P.join(raw,story),{recursive:true});let nd=null;
if(hit){nd=P.join(inbox,P.basename(dst,P.extname(dst)));if(fs.existsSync(nd))throw new Error("đã có thư mục inbox "+nd);
fs.renameSync(P.join(inbox,hit.d),nd);fs.writeFileSync(P.join(nd,"meta.json"),JSON.stringify({...hit.m,source:dst,story},null,2)+"\n");}
try{fs.renameSync(src,dst);}catch(e){if(hit){fs.writeFileSync(P.join(nd,"meta.json"),JSON.stringify(hit.m,null,2)+"\n");fs.renameSync(nd,P.join(inbox,hit.d));}throw e;}
console.log(JSON.stringify({moved:dst,inbox:nd}));
' "REPO" "<driveMedia>/Video thô/IMG_0001.MOV" "01 Ngày đầu đi học (20-11)" 01
```

Lệnh này đổi tên thư mục inbox thành `NN_<tên gốc>`, ghi `meta.json` với `source` mới và `story`, rồi mới chuyển file; chuyển lỗi thì trả lại như cũ. Thứ tự này để `ingest` chạy chen giữa chừng cũng không nhập lại file. Lệnh báo lỗi → dừng, báo nguyên văn, không thử cách khác.

## Bước 6: Gắn vào kế hoạch

Xét các dòng `Đã duyệt` của tháng đã khoá có trong lời giao việc.

**Khớp một dòng (luồng 1)** khi `Câu chuyện`, `Chủ đề`, `Cảnh cần quay` đúng với thứ đã quay. Ghi `<workDir>/<mã>/clip.json` (tạo thư mục nếu chưa có; không chép template, đó là việc của Dựng):

- `code`, `story`, `flow: 1`, `cutMode` ← `Chế độ cắt`, `voice` ← `Cách thu giọng`, `title` ← `Tiêu đề vàng`, `caption` ← `Caption`, `hashtags` ← `Hashtag` tách theo dấu cách.
- `script`: `doc_kich_ban` và lời đã thu khớp `Kịch bản` → các dòng của `Kịch bản`. Mọi trường hợp khác (`co_san`, `noi_tu_nhien`, hay lời thu lệch kịch bản) → `[]`; Điều phối sẽ giao Biên kịch `viet_kich_ban`.
- `scenes`: mỗi đoạn cần dùng là `{inbox, start, end, use, note, risks}` với `use` = `video`, `audio` hoặc `both`; `risks` chép từ `canh.json` mọi rủi ro chạm vào đoạn đó.
- Đã có `clip.json` → không ghi đè; chỉ thêm cảnh mới vào `scenes`, nói rõ trong `log`.
- Thiếu cảnh quan trọng của `Cảnh cần quay` → vẫn ghi `clip.json`, `next` = `Đã duyệt`, `needs_owner` liệt kê cảnh thiếu. Đủ → `next` = `Có clip thô`.

**Không khớp dòng nào (luồng 2):** không ghi `clip.json`. Trả một phần tử `code: null`, `next: null`, `outputs.luong_2` = `{"story": "<tên thư mục câu chuyện>", "inbox": ["<thư mục>", …]}` để Điều phối giao Biên kịch.

## Trả kết quả

Một mảng JSON, mỗi mã (hoặc câu chuyện luồng 2, hoặc thư mục lỗi) một phần tử:

```json
[{"role":"phan-canh","code":"2612-01","ok":true,"next":"Có clip thô","flags":[4,7],
  "outputs":{"clip":"<workDir>/2612-01/clip.json"},"needs_owner":null,
  "log":"3 file vào 01 Ngày đầu đi học (20-11); biển số giây 12–18"}]
```

`flags` gồm các cờ rủi ro đã thấy (để Dựng biết phải che). Không ghi Sheet.

## Lý do hay viện ra

| Ý nghĩ | Thực tế |
|---|---|
| "Đọc lời là hiểu clip rồi, khỏi xem hình" | Rủi ro nằm trong hình. Không xem hình thì `canh.json` sai |
| "`segments` rỗng, ghi là clip không lời" | Đo âm lượng, nhìn hình. Có tiếng mà rỗng là chép lời hỏng → `Lỗi` |
| "Mặt này chắc không phải chủ kênh" | Không có ảnh để so thì mặt người lớn kiểu tự quay là cờ 3 |
| "Biển số nhỏ, chắc không đọc được" | Ở 1080p thường đọc được. Ghi rủi ro, để Dựng che |
| "File này chắc thuộc câu chuyện kia" | Chắc mới chuyển. Không chắc thì để ngoài cùng và hỏi |
| "`mv` tay cho nhanh" | `mv` không cập nhật inbox; `ingest` sẽ nhập lại. Chỉ dùng lệnh Bước 5 |
| "Xoá file trùng cho gọn" | Không bao giờ xoá file gốc. Báo trong `log` |
