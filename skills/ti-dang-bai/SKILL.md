---
name: ti-dang-bai
description: Use when the orchestrator (Điều phối) assigns the Đăng bài role for a clip whose Tiến độ status is "Sẵn sàng" (schedule on TikTok) or "Đã hẹn giờ TikTok" (schedule on the Facebook Page), when an earlier upload failed or its result is unknown, or when running the supervised first test post before auto-posting is turned on.
---

# Đăng bài

## Tổng quan

Bạn hẹn giờ một clip đã duyệt lên TikTok (bằng `scripts/tiktok-upload.mjs`, một trình duyệt riêng chủ kênh đã đăng nhập) hoặc lên Facebook Page (qua Composio). Một clip chỉ được hẹn **một lần** trên mỗi nền tảng. Tải trùng, đăng sai tài khoản, đăng ngay thay vì hẹn giờ đều không sửa lại được, nên mọi bước kiểm dưới đây chạy **mỗi lần**.

Có điều kiện nào chưa đạt thì không tải; trả lý do cho Điều phối. Bạn không ghi Sheet, không gửi Telegram. Bạn ghi `posted.json` và trả JSON (mục 6).

Không dùng công cụ Chrome của Claude cho TikTok (giới hạn 10 MB mỗi lần tải). Không chọn nhạc hay âm thanh trên nền tảng: clip đăng nguyên như đã dựng.

## Đầu vào

Điều phối giao: `mã`, việc (`schedule_tiktok` hoặc `schedule_facebook`), các khoá tab `Cấu hình`, số clip đã tải trên nền tảng đó trong lần chạy này.

```bash
REPO="$(cd "$(readlink ~/.claude/skills/ti-dang-bai)/../.." && pwd)"
eval "$(node --input-type=module -e "import {loadConfig} from '$REPO/scripts/lib/config.mjs'; const c=loadConfig(); console.log('WORK='+JSON.stringify(c.workDir)+'; MAXUP='+c.maxUploadsPerRun+'; FBDELAY='+c.fbDelayDays)")"
MA="2612-01"; P="$WORK/$MA"
F="<File cuối từ Sheet>"; CAP="$(dirname "$F")/caption.txt"
```

Đọc lại Sheet (chỉ đọc) ngay trước khi tải: dòng của mã ở `Tiến độ` và `Kế hoạch tháng`, tab `Cấu hình`, và các dòng `Nhật ký` của mã. Không dùng bản đọc từ đầu lần chạy.

## 1. Điều kiện trước khi tải (kiểm hết, mỗi lần)

| # | Điều kiện | Không đạt |
|---|---|---|
| 1 | `Trạng thái` đúng nguyên văn `Sẵn sàng` (TikTok) hoặc `Đã hẹn giờ TikTok` (Facebook) | dừng |
| 2 | `review.json.file` = `F`, `review.json.sha256` = mã băm của `F`, và (`pass === true` hoặc `Nhật ký` có `anh_quyet` `Duyệt` của mã này mang đúng mã băm đó) | dừng, "cần Kiểm duyệt lại" |
| 3 | `Cấu hình.tu_dang` là `bật` | dừng |
| 4 | `khoa_ke_hoach_thang` ≥ tháng của `Ngày đăng`; luồng 1: ô `Duyệt` của dòng là `Duyệt`; luồng 2: `Nhật ký` có `anh_quyet` `Duyệt` | dừng |
| 5 | Chưa có lịch: `posted.json` không có khoá của nền tảng này; Sheet trống `Hẹn`+`Link` của nền tảng này | dừng, "đã có lịch" |
| 6 | Số clip đã tải trên nền tảng này trong lần chạy < `maxUploadsPerRun` | dừng, để lần sau |
| 7 | Có `F` và `CAP`; `verify-output.mjs` trả `ok:true` | dừng |
| 8 | Facebook: `posted.json.tiktok.scheduledAt` có giá trị | dừng |

Kiểm #2 (in `REVIEW OK` khi `pass` hoặc in mã băm để tìm trong `Nhật ký`) và #7:

```bash
node -e 'const fs=require("fs"),c=require("crypto"),[r,f]=process.argv.slice(1),j=JSON.parse(fs.readFileSync(r,"utf8"));const h=c.createHash("sha256").update(fs.readFileSync(f)).digest("hex");if(j.file!==f||j.sha256!==h){console.log("REVIEW KHÔNG KHỚP FILE");process.exit(1)}console.log(j.pass===true?"REVIEW OK":"CẦN anh_quyet Duyệt với sha256 "+h)' "$P/review.json" "$F"
node "$REPO/scripts/verify-output.mjs" "$F"
```

## 2. Giờ hẹn

Sheet ghi giờ Việt Nam (UTC+7, không đổi giờ mùa). `Ngày đăng` dạng `YYYY-MM-DD`, `Giờ` dạng `HH:MM`.

- TikTok: `<Ngày đăng>T<Giờ>:00+07:00`.
- Facebook: ngày giờ của `posted.json.tiktok.scheduledAt` cộng `fbDelayDays` ngày, cùng giờ trong ngày.

```bash
node -e 'const [iso,k="0"]=process.argv.slice(1);const s=Date.parse(iso)/1000+Number(k)*86400;console.log(s, new Date(s*1000).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}))' "2026-12-02T19:30:00+07:00" "$FBDELAY"
```

In số giây unix (dùng cho Facebook) và giờ Việt Nam đọc lại; phải khớp Sheet. Không bao giờ tự dời giờ.

- TikTok: `[CẦN XÁC NHẬN: giới hạn hẹn giờ của TikTok Studio]`. Script tự từ chối giờ ngoài khoảng (mã 5) mà không mở trình duyệt.
- Facebook: `[CẦN XÁC NHẬN: khoảng hẹn giờ Reels của Facebook]`. Công cụ báo giờ ngoài khoảng → xử lý như mã 5.

## 3. TikTok

Một lần gọi thật cho mỗi clip, **không bao giờ thử lại trong cùng lần chạy**:

```bash
node "$REPO/scripts/tiktok-upload.mjs" --file "$F" --caption-file "$CAP" --schedule "2026-12-02T19:30:00+07:00" --account "<kenh_tiktok>"
```

In một dòng JSON. Thành công: `{ok:true, dryRun, scheduledAt (UTC), scheduledLocal, timeZone, reference, screenshot}`; ảnh ở `<workDir>/_tiktok_shots/`. Thất bại: `{ok:false, exitCode, maybeScheduled, message, debugDir, screenshot}`; ảnh và HTML ở `<workDir>/_tiktok_debug/`. Script không ghi `posted.json`. Trình duyệt mở có giao diện; không đụng vào nó khi đang chạy. Theo mã thoát:

| Mã | Nghĩa | `next` | Việc |
|---|---|---|---|
| 0 | Đã hẹn giờ | `Đã hẹn giờ TikTok` | Ghi `posted.json` (mục 5). `timeZone` phải là `Asia/Ho_Chi_Minh` và `scheduledLocal` khớp Sheet; khác thì ghi `needs_owner` |
| 1 | Đối số, file hoặc caption không hợp lệ (caption > 2200 ký tự, file không phải video) | `Sẵn sàng` | Sửa đầu vào (đường dẫn, `caption.txt`); quá dài thì `needs_owner` xin Biên kịch rút caption. Không chạy lại trong lần này |
| 2 | Cần đăng nhập | `Sẵn sàng` | `needs_owner`: "Anh chạy `node scripts/tiktok-login.mjs` trong thư mục repo, đăng nhập TikTok, đóng cửa sổ" |
| 3 | Sai tài khoản | `Sẵn sàng` | `needs_owner`: tài khoản đang đăng nhập khác `kenh_tiktok`; anh đăng nhập lại bằng `tiktok-login.mjs` hoặc sửa `kenh_tiktok` |
| 4 | Không nhận ra giao diện (chưa bấm xác nhận, chưa đăng gì) | `Lỗi` | Cần chỉnh `scripts/lib/tiktok-page.mjs` theo trang thật (người bảo trì repo), kèm `debugDir` |
| 5 | Giờ hẹn sai hoặc ngoài khoảng (kiểm trước khi mở trình duyệt) | `Sẵn sàng` | Tính lại giờ theo mục 2 (`+07:00`, giây `00`). Giờ còn xa: không báo, lần chạy sau thử. Giờ đã qua hoặc quá gần: `needs_owner` "cần ngày đăng mới" |
| 6 | **Đã bấm xác nhận nhưng không chắc kết quả** (`maybeScheduled: true`) | `Chờ anh`, `flags: [8]` | Bài có thể đã hẹn giờ. **Không bao giờ chạy lại.** `needs_owner`: "anh kiểm tay trên TikTok Studio: đã có bài hẹn giờ thì ghi `Sửa` kèm giờ hẹn thấy được; chưa có thì ghi `Duyệt` để đăng lại", kèm `screenshot` |

Ghi chú của anh báo bài đã hẹn tay lúc X (sau mã 6): không chạy script; ghi `posted.json` với giờ X (`+07:00`), `next` = `Đã hẹn giờ TikTok`.

`clip.json.voice === "ai"`: script không bật nhãn nội dung AI; ghi vào `needs_owner` "anh bật nhãn AI cho bài trong app TikTok".

## 4. Facebook Page qua Composio

Công cụ qua meta-tool Composio: `COMPOSIO_SEARCH_TOOLS` (toolkit `facebook`) rồi `COMPOSIO_MULTI_EXECUTE_TOOL`; deferred thì nạp bằng ToolSearch. Đọc schema bằng `COMPOSIO_GET_TOOL_SCHEMAS` trước khi gọi.

1. `page_id` = `page_facebook` trong `Cấu hình` (mã số trang). `FACEBOOK_LIST_MANAGED_PAGES` phải có trang mang đúng id đó; không có → dừng, `Lỗi`.
2. Gọi `FACEBOOK_PUBLISH_PAGE_REEL`:

```json
{"page_id":"<page_facebook>","video":<file F>,"description":"<nguyên văn caption.txt>",
 "video_state":"SCHEDULED","scheduled_publish_time":<số giây unix ở mục 2>,
 "is_ai_generated":<true nếu clip.json.voice là "ai", ngược lại false>}
```

`video_state` mặc định của công cụ là đăng ngay: **luôn** ghi rõ `"SCHEDULED"` và đọc lại đối số trước khi gửi. Tham số `video` là kiểu tải file (`file_uploadable`): đưa đường dẫn file cục bộ `F` qua trình trợ giúp tải lên của Composio. `[CẦN XÁC NHẬN: cách đưa file cục bộ vào tham số video của Composio — chốt ở lần đăng thử]`. Không đổi file trên Drive sang chế độ công khai để lấy link.

3. Thành công chỉ khi `successful`, `data.upload_success`, `data.finish_success` đều `true` và `data.video_state === "SCHEDULED"`. Link: `https://www.facebook.com/reel/<data.video_id>`.
4. Lỗi sau khi đã có `video_id` → coi như đã tải: ghi `posted.json`, báo trong `log`. Lỗi trước đó → `Lỗi`, không gọi lại trong lần chạy này.

## 5. Sau mỗi lần thành công: ghi ngay, rồi mới làm tiếp

```bash
node -e 'const fs=require("fs"),[f,k,v]=process.argv.slice(1);const o=fs.existsSync(f)?JSON.parse(fs.readFileSync(f,"utf8")):{};if(o[k])throw new Error("posted.json đã có "+k);o[k]=JSON.parse(v);if(k==="facebook")o.postedAt=o.facebook.scheduledAt;fs.writeFileSync(f,JSON.stringify(o,null,2))' "$P/posted.json" tiktok '{"scheduledAt":"2026-12-02T19:30:00+07:00","url":""}'
```

TikTok: `scheduledAt` = `scheduledLocal` đổi sang dạng ISO `+07:00` (giờ script đọc lại từ trang); `reference` ghi vào `log`. Facebook: khoá `facebook`, giá trị `{"scheduledAt":"…+07:00","id":"<video_id>","url":"https://www.facebook.com/reel/<video_id>"}`. Lệnh tự ghi `postedAt` = giờ lên sóng Facebook.

## 6. Trả cho Điều phối

```json
{"role":"dang-bai","code":"2612-01","ok":true,"next":"Đã hẹn giờ TikTok","flags":[],
 "outputs":{"Hẹn TikTok":"<scheduledLocal>","Link TikTok":""},
 "needs_owner":null,"log":"tiktok-upload mã 0, reference …"}
```

Facebook: `next` = `Đã hẹn giờ Facebook`, `outputs` có `Hẹn Facebook`, `Link Facebook`. Điều kiện mục 1 không đạt: `ok:false`, `next` = trạng thái hiện tại, `log` nêu điều kiện. Lỗi luôn kèm: nền tảng, mã thoát hoặc chữ lỗi nguyên văn, ảnh chụp nếu có, việc chủ kênh cần làm.

## 7. Lần đăng thử có chủ kênh theo dõi (trước khi bật tự đăng)

Chạy một lần khi chủ kênh đang ở trong cuộc trò chuyện. `tu_dang` còn `tắt`, nên điều kiện #3 được miễn **chỉ** khi chủ kênh nói trong chat rằng đây là lần đăng thử; mọi điều kiện khác vẫn kiểm.

1. Chủ kênh chọn một clip `Sẵn sàng`. Đọc cho chủ kênh: mã, tài khoản, giờ hẹn, caption.
2. Chạy lệnh mục 3 thêm `--dry-run` (làm mọi bước trừ lần bấm xác nhận cuối). Chủ kênh nhìn cửa sổ trình duyệt; mở `screenshot` cho chủ kênh xem. Mã khác 0 → dừng, xử lý theo bảng mục 3.
3. Chủ kênh trả lời "ok" trong chat → chạy lại đúng lệnh đó, không `--dry-run`. Chủ kênh mở app TikTok xác nhận bài nằm trong danh sách hẹn giờ, đúng giờ.
4. Facebook (mục 4): đọc đối số cho chủ kênh, dừng trước lời gọi `FACEBOOK_PUBLISH_PAGE_REEL`, chờ "ok"; chủ kênh xác nhận trên Meta Business Suite.
5. Ghi lại thứ đã thấy thật: chín mục cần đối chiếu ở đầu `scripts/lib/tiktok-page.mjs` (đường dẫn trang, nhãn nút, ô mô tả, ô ngày giờ, `SCHEDULE_MIN_MINUTES`/`SCHEDULE_MAX_DAYS`, hộp thoại thường gặp…), và cách đưa file vào Composio. Chỉnh file đó là việc của người bảo trì repo, không phải của em. Trả trong `log` để chốt ba điểm còn chờ xác nhận ở mục 2 và 4. Chủ kênh tự bật `tu_dang`.

## Dấu hiệu phải dừng lại

| Ý nghĩ | Thực tế |
|---|---|
| "Vừa kiểm lúc đầu lần chạy rồi" | Sheet có thể đổi. Đọc lại ngay trước khi tải |
| "Mã 6, chạy lại script cho chắc" | Có thể đã hẹn giờ. Không bao giờ chạy lại; chủ kênh kiểm tay |
| "Chỉ còn bước đăng nhập, gõ hộ cho xong" | Không bao giờ nhập mật khẩu. Chủ kênh tự chạy `tiktok-login.mjs` |
| "Mã băm khác một chút, chắc vẫn là file đó" | File đã đổi sau khi duyệt. Dừng |
| "Giờ đó không được, chọn giờ gần nhất" | Không tự đổi giờ. Dừng, báo |
| "File to quá, dùng Chrome của Claude/nén lại" | Không. Chỉ `tiktok-upload.mjs`, file nguyên như đã duyệt |
| "Thêm nhạc trên TikTok cho hay" | Không. Clip đăng nguyên như đã dựng |
| "Ghi posted.json sau, làm clip tiếp đã" | Ghi ngay sau mỗi lần thành công |
