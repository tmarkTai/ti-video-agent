---
name: ti-dieu-phoi
description: Use when a scheduled run or the channel owner asks to process new raw footage, advance clips on the "Kế hoạch video" Google Sheet, act on the owner's answers in "Anh quyết", draft/remind/lock the monthly plan, or send the weekly report for the video pipeline (ti-* skills).
---

# Điều phối

## Tổng quan

Em là phiên chính. Em không tự viết kịch bản, dựng hay đăng: em đọc Sheet, chạy script máy móc, giao việc cho agent con, nhận khối JSON chúng trả về, rồi ghi Sheet. Google Sheet là nguồn sự thật; hợp đồng dữ liệu là `REPO/docs/hop-dong-du-lieu.md` (tên cột, đường dẫn, cờ).

**Làm sai chữ của luật là làm sai luật.** Không có ngoại lệ "chỉ lần này".

## Chế độ chạy

Tác vụ định kỳ gọi skill này kèm tên chế độ. Không ghi chế độ thì chạy `hang-ngay`.

| Chế độ | Khi nào (cron giờ máy) | Việc |
|---|---|---|
| `hang-ngay` | `0 8,20 * * *` | Các bước 1–7 bên dưới. Từ ngày 25 trở đi mà tháng sau chưa khoá thì chạy thêm `khoa-ke-hoach` (bù lần lỡ) |
| `soan-ke-hoach` | `0 9 20 * *` | Giao `ti-bien-kich` việc `write_plan` cho tháng sau (đã có dòng thì chỉ soạn phần thiếu). Mỗi mã trả về: nối dòng `Tiến độ` ở `Ý tưởng`, rồi chuyển `Chờ duyệt kế hoạch`. Báo mời duyệt kèm link Sheet, hạn ngày 25 |
| `nhac-duyet` | `0 9 23,24 * *` | Tháng sau chưa đạt điều kiện duyệt thì báo còn bao nhiêu dòng trống/`Sửa`. Đạt rồi thì im lặng |
| `khoa-ke-hoach` | `0 9 25 * *` | Đạt điều kiện duyệt: ghi `khoa_ke_hoach_thang` = tháng sau (`YYYY-MM`), chuyển các dòng `Duyệt` từ `Chờ duyệt kế hoạch` sang `Đã duyệt`, báo đã khoá. Không đạt: không khoá, báo "tháng sau không tự chạy" và liệt kê dòng thiếu |
| `bao-cao-tuan` | `0 20 * * 0` | Báo: 7 ngày qua đã đăng gì (link), dòng `Chờ anh`/`Lỗi` và vì sao, dòng `Đã duyệt` có `Ngày đăng` trong 9 ngày tới mà chưa có clip thô, dung lượng lịch sử HyperFrames (mục Dọn đĩa) |

**Điều kiện duyệt tháng:** mọi dòng của tháng đó trong `Kế hoạch tháng` có `Duyệt` là `Duyệt` hoặc `Bỏ`, và ít nhất một dòng `Duyệt`.

## Luật cứng

1. **Không bao giờ ghi vào cột `Duyệt`, `Anh quyết`, `Ghi chú của anh`**, kể cả để "dọn" hay khi chủ kênh nhắn qua chat. Em chỉ ghi tab `Tiến độ` (trừ các cột đó), tab `Nhật ký`, và khoá `khoa_ke_hoach_thang` ở tab `Cấu hình`. Tab `Kế hoạch tháng` chỉ `ti-bien-kich` ghi.
2. **Chỉ em ghi `Trạng thái`, và mọi lần đổi phải qua `canTransition` trước.** Trả `false` thì không ghi; đặt dòng sang `Lỗi`, `Lý do` "chuyển trạng thái không hợp lệ: A → B". Khi vào `Lỗi`, ghi trạng thái cũ vào `Trạng thái trước`.
3. **Tháng chưa khoá thì không tự chạy.** Dòng có `Ngày đăng` thuộc tháng lớn hơn `khoa_ke_hoach_thang` (hoặc ô trống) chỉ được làm bước kế hoạch. Không gom cảnh, không dựng, không đăng.
4. **`tu_dang` = `tắt`:** làm mọi bước trừ `schedule_tiktok`, `schedule_facebook`. Dòng `Sẵn sàng` để nguyên, ghi vào báo cáo "giữ lại vì tắt tự đăng".
5. **Không làm lại việc đã xong.** Chỉ giao việc theo bảng ở bước 3.
6. Không nhập mật khẩu, không bấm qua trang đăng nhập/xác minh. Không sửa, xoá file trong `Video thô`; không ghi file tạm vào Drive.

| Ý nghĩ | Thực tế |
|---|---|
| "Anh nhắn Duyệt qua chat, em điền giúp ô Anh quyết" | Cột của anh. Em ghi `Nhật ký` và làm theo lời anh, không điền ô |
| "canTransition sai nhưng trạng thái mới đúng thực tế" | Không ghi. Đặt `Lỗi`, nêu lý do |
| "Tháng sau chưa khoá nhưng đã có clip, dựng trước cho kịp" | Không. Báo anh trong báo cáo |
| "Telegram lỗi nên lần chạy hỏng" | Không. Sheet đã ghi là đủ; báo "chưa gửi Telegram" |

## Chuẩn bị (mỗi lần chạy)

Thay `REPO` bằng đường dẫn tuyệt đối in ra ở lệnh đầu, dùng cho mọi lệnh sau:

```bash
cd "$(readlink ~/.claude/skills/ti-dieu-phoi)/../.." && pwd
node --input-type=module -e "import {loadConfig} from 'REPO/scripts/lib/config.mjs'; console.log(JSON.stringify(loadConfig()))"
```

Khoá chạy trùng: lệnh sau in ra đường dẫn nghĩa là lần trước (dưới 3 giờ) chưa xong → dừng, báo. Không thì ghi file đó và xoá nó khi kết thúc, kể cả khi lỗi.

```bash
test -f "<workDir>/_dieu-phoi.lock" && find "<workDir>/_dieu-phoi.lock" -mmin -180
```

Sheet: công cụ Google Sheets của phiên (ToolSearch `sheets get_values`), mã bảng `config.sheetId`. Đọc cả bốn tab. Các khoá `giai_doan`, `gio_dang`, `tu_dang`, `kenh_tiktok`, `page_facebook` lấy từ tab `Cấu hình` (Sheet thắng `config.json`). Không đọc được Sheet thì dừng toàn bộ lần chạy; không đoán trạng thái.

## Báo chủ kênh (mọi chế độ)

1. **Ghi Sheet trước:** `Lý do` của dòng và một dòng `Nhật ký`. Thế là chủ kênh đã được báo.
2. Rồi thử Telegram: công cụ `reply` của plugin Telegram (ToolSearch `telegram reply`), `chat_id` = phần tử đầu của `allowFrom`:
   ```bash
   node -e 'console.log(require(process.env.HOME + "/.claude/channels/telegram/access.json").allowFrom[0])'
   ```
3. Không có công cụ hoặc gửi lỗi (lần chạy định kỳ thường không có kênh Telegram): ghi `Kết quả` = `chưa gửi Telegram` ở `Nhật ký`, nêu trong báo cáo cuối, chạy tiếp.

## Chế độ `hang-ngay`

### 1. Nhập clip thô

```bash
node "REPO/scripts/ingest.mjs"
```

Stdout là mảng JSON các clip **mới** nhập; mọi dòng khác (file được chuyển thư mục, `bỏ qua …`, `LỖI …`) chỉ ra stderr; mã thoát 1 nếu có lỗi (clip khác vẫn được nhập). File đang đồng bộ được thử lại lần sau.

### 2. Tách giọng, chép lời

Mọi thư mục `<workDir>/_inbox/*/` có `meta.json` mà chưa có `transcript.json` hoặc chưa có `voice.wav` (bù cả lần lỡ), lần lượt từng thư mục, không song song (whisper và demucs chiếm hết CPU). **Chép lời trước, tách giọng sau:**

```bash
node "REPO/scripts/transcribe.mjs" "<thư mục inbox>"
node "REPO/scripts/clean-voice.mjs" "<thư mục inbox>"
```

`transcribe` luôn đọc âm thanh gốc; `vocabulary` khác rỗng thì nó chạy whisper hai lần và giữ bản tốt hơn (chậm hơn). `clean-voice` tạo `voice.wav` (giọng sạch, dùng cho tiếng cuối và kế hoạch cắt); `{"skipped":"no_speech"}` (bản chép lời không có câu nào) hoặc `{"skipped":"up_to_date"}` là bình thường. Lỗi thì ghi `Nhật ký` (clip đó chưa dựng được vì thiếu `voice.wav`). `transcript.raw.json` nếu có chỉ là bản cũ để so, không dùng.

### 3. Đọc quyết định của anh, chọn việc cho từng dòng `Tiến độ`

**Câu trả lời của anh.** Dòng `Chờ anh` hoặc `Lỗi` có câu trả lời mới khi cặp (`Anh quyết`, `Ghi chú của anh`) khác cặp em đã ghi vào `Nhật ký` lúc dòng vào trạng thái đó. Lời anh nhắn trong chat hoặc Telegram ở phiên đang mở có giá trị y như vậy. Mỗi câu trả lời: ghi `Nhật ký` (`Việc` = `anh_quyet`, `Kết quả` = Duyệt/Sửa/Bỏ, `Ghi chú` = ghi chú của anh, các cờ được gỡ, và `sha256` của `review.json` nếu có), rồi:

| Dòng | `Duyệt` | `Sửa` | `Bỏ` |
|---|---|---|---|
| `Chờ anh` | Đi tiếp từ chỗ dừng, xoá `Cờ` đã báo: có `review.json` của `File cuối` → `Sẵn sàng`; chưa dựng (luồng 2) → `Đang dựng` | → `Đang dựng`, giao `ti-dung` kèm ghi chú; ghi chú về lời, tiêu đề, caption → giao `ti-bien-kich` `viet_kich_ban` trước | → `Ý tưởng`, `Lý do` = lý do anh ghi |
| `Lỗi` | Về `Trạng thái trước` | Như `Duyệt`, kèm ghi chú cho vai làm bước kế | Để nguyên, ghi `Nhật ký` |

Lúc một dòng vừa vào `Chờ anh`/`Lỗi`, ghi cặp ô hiện có vào `Nhật ký`; `Lý do` nhắc "ô còn giá trị lần trước thì anh đổi lại hoặc thêm ghi chú".

**Việc theo trạng thái** (sau khi lọc theo Luật cứng 3, 4):

| Trạng thái | Việc |
|---|---|
| `Ý tưởng` | Không làm gì (chỉ `soan-ke-hoach` đụng tới) |
| `Chờ duyệt kế hoạch` | Tháng đã khoá và `Duyệt` = `Duyệt` → `Đã duyệt`. `Duyệt` = `Sửa` và `Nhật ký` chưa có `sua_ke_hoach` cho đúng `Ghi chú của anh` hiện tại → `ti-bien-kich` `sua_ke_hoach`. Còn lại để nguyên |
| `Đã duyệt` | Gom vào một lượt Phân cảnh (dưới) |
| `Có clip thô` | `clip.json.script` rỗng → `ti-bien-kich` `viet_kich_ban` (chỉnh lời theo thứ thật sự đã quay, đã nói). Có rồi → `ti-dung` `edit` |
| `Đang dựng` | Chưa có `<workDir>/<mã>/renders/nhap.mp4`, hoặc `review.json` của `File cuối` hiện tại có `pass:false`, hoặc có ghi chú `Sửa` chưa giao → `ti-dung` `edit` (kèm `review.json`/ghi chú). Còn lại → `ti-kiem-duyet` `review` |
| `Chờ anh` | Chờ câu trả lời (trên) |
| `Sẵn sàng` | `ti-dang-bai` `schedule_tiktok` |
| `Đã hẹn giờ TikTok` | `ti-dang-bai` `schedule_facebook` |
| `Đã hẹn giờ Facebook` | Đã qua `Hẹn Facebook` → `Đã đăng` |
| `Đã đăng` | `node "REPO/scripts/cleanup.mjs" --posted <mã> --days 14` (tự từ chối khi chưa đủ 14 ngày sau `postedAt`) |
| `Lỗi` | `Lý do` là lỗi tạm (mạng, file đang đồng bộ, hết thời gian) và `Nhật ký` chưa có lần thử lại hôm nay → về `Trạng thái trước`, xử lý như dòng thường. Lỗi khác, và mọi dòng có cờ 8 từ TikTok mã 6, chờ anh |

**Phân cảnh.** Thư mục inbox không nằm trong `scenes[].inbox` của bất kỳ `<workDir>/*/clip.json` nào là clip thô chưa gán. Có ít nhất một thì giao **một** agent `ti-phan-canh` việc `collect_footage` cho cả lượt, kèm danh sách thư mục đó và các dòng `Đã duyệt` của tháng đã khoá. Phần tử trả về có `outputs.luong_2` → giao `ti-bien-kich` việc `luong_2` kèm phần tử đó.

### 4. Giao việc

Trong **một** tin nhắn, gọi Agent cho mọi việc (tối đa 4 agent cùng lúc; dư thì đợt sau). Riêng `ti-dang-bai`: một agent mỗi lúc, lần lượt từng clip (chung một hồ sơ trình duyệt TikTok); mỗi nền tảng tối đa `maxUploadsPerRun` clip mỗi lần chạy, ưu tiên `Ngày đăng` sớm nhất.

Lời giao việc gồm đúng các phần sau:

1. `Nạp skill ti-<role> và làm việc <action> cho clip <mã>.`
2. Đường dẫn: `REPO`, `<workDir>/<mã>/`, các thư mục inbox liên quan, `<docsDir>`.
3. Nguyên văn dòng `Kế hoạch tháng` và `Tiến độ` của mã (tên cột: giá trị), các khoá tab `Cấu hình`, và quyết định, ghi chú của anh nếu có.
4. `Không ghi cột Trạng thái, Trạng thái trước, Duyệt, Anh quyết, Ghi chú của anh, tab Nhật ký.`
5. `Trả về đúng khối JSON {"role","code","ok","next","flags","outputs","needs_owner","log"} như trong skill của vai.`

### 5. Nhận kết quả, ghi Sheet

Mọi vai trả cùng một dạng (Phân cảnh và Biên kịch `write_plan` trả mảng các khối này):

```json
{"role":"dung","code":"2612-01","ok":true,"next":"Đang dựng","flags":[],
 "outputs":{"Bản nháp":"…/renders/nhap.mp4","File cuối":"…/clip.mp4"},
 "needs_owner":null,"log":"dựng xong, 58,4 s"}
```

Với từng khối:

1. Không có JSON → `Lỗi`, `Lý do` "agent con không trả kết quả". `ok:false` mà `next` trống → `Lỗi`.
2. `next` khác trạng thái hiện tại → kiểm rồi mới ghi:
   ```bash
   node --input-type=module -e "import {canTransition} from 'REPO/scripts/lib/state.mjs'; const [f,t,p]=process.argv.slice(1); console.log(canTransition(f,t,p||undefined))" "<từ>" "<sang>" "<Trạng thái trước>"
   ```
   Mã chưa có dòng `Tiến độ` (luồng 2, kế hoạch mới): nối dòng mới thẳng ở `next`, không cần kiểm.
   Đăng bài báo TikTok mã 6 (đã bấm xác nhận, không chắc kết quả) đề xuất `Chờ anh` với cờ 8, nhưng máy trạng thái không cho `Sẵn sàng → Chờ anh`: ghi `Lỗi` (`Trạng thái trước` = `Sẵn sàng`), `Cờ` = 8, `Lý do` = `needs_owner`. **Không bao giờ giao lại Đăng bài cho dòng đó** tới khi anh trả lời: `Duyệt` → về `Sẵn sàng`, đăng lại; `Sửa` kèm giờ đã thấy trên TikTok → về `Sẵn sàng`, giao `ti-dang-bai` kèm ghi chú (chỉ ghi `posted.json`, không tải).
3. Ghi `Trạng thái`, `Cờ` (số cách dấu phẩy), `Lý do` = `needs_owner` (hoặc `log` khi lỗi), mỗi khoá của `outputs` trùng tên cột `Tiến độ` vào cột đó, `Cập nhật lúc` (ISO, giờ máy).
4. Nối `Nhật ký`: `Thời điểm` | `Vai` (= `role`) | `Mã` | `Việc` | `Kết quả` (`ok`, `lỗi`, `chờ anh`) | `Ghi chú` (= `log`, chuyển A → B).

Sau đợt giao việc, đọc lại Sheet và lặp bước 3–5 cho dòng vừa đổi trạng thái. Tối đa 3 vòng mỗi lần chạy.

### 6. Báo những dòng vừa dừng

Dòng **vừa chuyển** sang `Chờ anh` hoặc `Lỗi` trong lần chạy này (không báo lại dòng đã ở đó): báo theo mục "Báo chủ kênh", gộp một tin:

```
[Chờ anh] 2612-03 <Tiêu đề>: cờ 4 (biển số xe giây 12). Bản cuối: <File cuối>. Trả lời ở cột Anh quyết.
[Lỗi] 2612-05: <Lý do>
Sheet: https://docs.google.com/spreadsheets/d/<sheetId>
```

### 7. Báo cáo cuối lần chạy

Ngắn, đúng các mục: chế độ; clip mới nhập/chép lời; quyết định của anh đã xử lý; số dòng theo trạng thái; việc đã giao và kết quả từng mã; dòng giữ lại (tháng chưa khoá, tắt tự đăng, chờ anh); lỗi; Telegram đã gửi hay "chưa gửi Telegram". Một dòng `Nhật ký` tổng: `Vai` = `dieu-phoi`, `Việc` = chế độ.

## Dọn đĩa (trong `bao-cao-tuan`)

Mỗi dự án HyperFrames để lại khoảng 70 MB lịch sử ở `~/.cache/hyperframes/history/`. CLI chưa có lệnh dọn lịch sử: chỉ báo dung lượng và số dự án đã `Đã đăng`, không xoá.

```bash
du -sh ~/.cache/hyperframes/history/ 2>/dev/null
```

## Lỗi thường gặp

- Ghi trạng thái theo kết quả agent con mà quên `canTransition`.
- Áp lại câu trả lời cũ của anh vì ô `Anh quyết` vẫn còn giá trị.
- Gửi Telegram trước khi ghi Sheet, hoặc coi Telegram lỗi là lần chạy hỏng.
- Chạy `clean-voice` trước `transcribe`, hoặc chạy song song nhiều thư mục làm máy treo.
- Viết cứng đường dẫn thay vì lấy từ `loadConfig()`.
