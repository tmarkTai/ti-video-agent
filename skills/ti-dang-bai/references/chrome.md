# TikTok qua Claude in Chrome (`tiktokMode` = `chrome`, chỉ clip nhẹ)

Chủ kênh chốt ngày 22/11/2026: "Nhẹ thì Chrome, nặng thì tay". Clip có `clip.mp4` ≤ `config.chromeUploadMaxBytes` (mặc định 10 000 000 byte, giới hạn tải file của công cụ Chrome) thì em tự hẹn giờ trên TikTok Studio web bằng công cụ Claude in Chrome, trong Chrome của chủ kênh (đã đăng nhập sẵn). Nặng hơn thì đi đúng đường `thu_cong` (mục 3 của SKILL.md): ghi `dang-tiktok.txt`, chủ kênh đăng tay. **Không bao giờ** mã hoá lại, nén, cắt, hay đổi sang `xem-nhanh.mp4` để lọt ngưỡng: file đăng luôn là `clip.mp4` đúng như đã duyệt.

Đây vẫn là thao tác tự động trên tài khoản TikTok; chủ kênh đã chọn chế độ này lúc cài đặt (ti-setup bước 6). Mọi điều kiện ở mục 1 của SKILL.md vẫn kiểm trước (cửa đăng, `tu_dang`, kế hoạch, một lần mỗi nền tảng, gói đủ).

Luồng clip nhẹ giống `trinh_duyet`: `Sẵn sàng` → em hẹn TikTok → `Đã hẹn giờ TikTok` → `schedule_facebook` (mục 4 của SKILL.md). Không ghi `dang-tiktok.txt`. Clip nặng: như `thu_cong` (gói đăng, Facebook ngay trong cùng lần chạy, `Chờ anh` với `tu_dang_tiktok`).

Biến `REPO`, `F`, `CAP`, `P`, `OUT`, `SO` lấy từ khối Đầu vào của SKILL.md (dán lại ở đầu mỗi lệnh); `Clip <SO>` là cách gọi clip với chủ kênh (`SO` trống → "Clip <mã>").

Phần luật nằm trong `scripts/tiktok-chrome.mjs` (không mở trình duyệt): chọn đường, đối chiếu gói với `review.json.final`, và bản ghi `$P/tiktok-ket-qua.json` (`started` → `clicking` → `scheduled`/`maybe_scheduled`/`failed`, `via: "chrome"`). Em chỉ làm phần bấm trên trang, đúng các bước dưới đây, không thêm bước nào.

## 0. Chọn đường (mỗi lần)

```bash
node "$REPO/scripts/tiktok-chrome.mjs" duong --file "$F"
```

`route` = `chrome` → làm tiếp file này. `route` = `thu_cong` (kèm `nang: true`) → bỏ file này, làm mục 3 của SKILL.md (chủ kênh đăng tay; câu hỏi ở mục 6 nói rõ clip nặng).

## 1. Bắt đầu: kiểm và ghi `started` (trước khi mở trang)

```bash
node "$REPO/scripts/tiktok-chrome.mjs" bat-dau --file "$F" --caption-file "$CAP" --schedule "2026-12-02T20:00:00+07:00" --account "<kenh_tiktok>" --result-file "$P/tiktok-ket-qua.json" --project "$P"
```

Thêm `--force-rerun` **chỉ** khi lời giao việc có `cho_phep_chay_lai: true` (chủ kênh trả lời `Sửa` cho `dang_tiktok_khong_ro`); script sao lưu bản cũ ra `tiktok-ket-qua.json.<sha8>.bak` và in `resultBackup`: ghi đường dẫn đó vào `log`. Ghi lại `runNonce` và `scheduledLocal` của kết quả.

| Mã | Nghĩa | Em làm |
|---|---|---|
| 0 | Đã ghi `started`, được mở trang | Bước 2 |
| 7 | Video này đã `scheduled` đúng giờ ở lần trước (`alreadyScheduled`) | **Không mở trang.** Ghi `posted.json` khoá `tiktok` = `posted` in ra (mục 5 của SKILL.md), `next` = `Đã hẹn giờ TikTok` |
| 6 | Bản ghi `clicking`/`maybe_scheduled` của video này: bài **có thể** đã được hẹn | Không mở trang. `Chờ anh`, `flags: [8]`, `dang_tiktok_khong_ro` (bước 6) |
| 5 | Giờ hẹn sai, ngoài 20 phút – 10 ngày, hoặc đã hẹn ở giờ khác (`scheduleMismatch`) | Như mã 5 của `references/trinh-duyet.md`: giờ còn xa → `ok:false`, `next` = `Sẵn sàng`; đã qua, quá gần, hay lệch giờ → `Chờ anh`, `hoi`: "ghi ngày giờ mới `YYYY-MM-DD HH:MM` vào Ghi chú của anh rồi Duyệt" |
| 4 | Clip nặng hơn ngưỡng | Làm mục 3 của SKILL.md (đường tay) |
| 3 | `clip.mp4`, `cover.jpg` hay `caption.txt` khác `review.json.final` | `ok:false`, `next` = trạng thái hiện tại, `log` "gói đăng khác bản đã kiểm, cần Kiểm duyệt lại" |
| 1 | Đối số, cấu hình hay bản ghi không hợp lệ | `Lỗi`, `log` = `message` nguyên văn |

## 2. Các bước trên TikTok Studio (đã chạy thật)

Nạp công cụ Chrome một lần (deferred): ToolSearch `select:mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__tabs_create_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__computer,mcp__claude-in-chrome__find,mcp__claude-in-chrome__read_page,mcp__claude-in-chrome__get_page_text,mcp__claude-in-chrome__file_upload`. Công cụ Chrome không kết nối được → bước 4 (`failed`), `Lỗi`, "Chrome chưa bật tiện ích Claude in Chrome".

Kiểm múi giờ máy trước: `date +%z` phải là `+0700` (trang hiện giờ theo máy). Khác → bước 4 (`failed`), `Lỗi`, "máy không ở giờ Việt Nam".

1. `tabs_context_mcp`, rồi `tabs_create_mcp` (tab mới, không dùng tab của chủ kênh), `navigate` tới `https://www.tiktok.com/tiktokstudio/upload`.
2. Trang đăng nhập hiện ra → **không gõ gì**; bước 4 (`failed`), `Chờ anh`, `can_dang_nhap`: "Anh mở Chrome, đăng nhập TikTok đúng tài khoản <kenh_tiktok>, rồi ghi Duyệt". Tên tài khoản đang đăng nhập (ảnh đại diện, trang hồ sơ) khác `kenh_tiktok` → như vậy, câu hỏi nói rõ tên đang thấy.
3. Tải video: `find` ô chọn file (`input[type=file]`), `file_upload` đúng đường dẫn `$F` (`clip.mp4`; không bao giờ `xem-nhanh.mp4`). Chờ tới khi trang báo đã tải xong; công cụ từ chối vì file quá lớn → bước 4 (`failed`) rồi làm mục 3 của SKILL.md (đường tay), không nén.
4. Hộp thoại xin lưu video (quyền của trình duyệt): bấm "Cho phép". Hộp "Bật kiểm tra nội dung tự động": bấm "Hủy" (không đổi cài đặt tài khoản). Hộp thoại khác không có trong danh sách này → không bấm gì trong đó; bước 4 (`failed`), `Lỗi`, kèm chữ của hộp thoại.
5. Mô tả: ô mô tả là `contenteditable` (không phải `input`). Bấm vào ô, chọn hết và xoá chữ có sẵn (thường là tên file), rồi gõ nguyên văn `caption.txt`. Gõ xong mỗi hashtag thì bấm `Escape` để tắt hộp gợi ý (không bấm Enter, không chọn gợi ý). Đọc lại chữ trong ô (`get_page_text` hay `read_page`): phải giống hệt `caption.txt` (bỏ qua khoảng trắng cuối). Khác mà sửa một lần không được → bước 4 (`failed`), `Lỗi`.
6. Ảnh bìa: **giữ khung 0**, không mở mục sửa bìa (khung 0 của `clip.mp4` chính là bìa đã kiểm).
7. Quyền xem: "Mọi người".
8. Hẹn giờ: chọn radio "Lên lịch". Chọn ngày theo `scheduledLocal`. Giờ chọn trong cột giờ; phút chọn bằng phần tử `.tiktok-timepicker-right` (lấy `ref` bằng `find`/`read_page` rồi bấm đúng ô phút). **Không cuộn chuột** trong bảng chọn giờ: cuộn làm trôi cả trang. Đọc lại ô ngày và ô giờ: phải đúng `scheduledLocal` (giờ Việt Nam). Không đặt được đúng giờ đó → bước 4 (`failed`); không tự chọn giờ khác.
9. Kiểm lần cuối trước khi bấm (`read_page`, chụp màn hình): đúng video, caption đúng, "Lên lịch" đang chọn, ngày giờ đúng, "Mọi người". Rồi chạy ngay:

   ```bash
   node "$REPO/scripts/tiktok-chrome.mjs" bam --result-file "$P/tiktok-ket-qua.json" --run-nonce "<runNonce>"
   ```

   Mã 0 → bấm nút xác nhận "Lên lịch" ở cuối trang **đúng một lần** (không bao giờ bấm "Đăng", là đăng ngay). Mã 6 → **không bấm**; `Chờ anh`, `dang_tiktok_khong_ro` (bước 6). Sau lần bấm này mọi lỗi đều là "không chắc", không bao giờ là `failed`.
10. Chờ trang báo xong, rồi `navigate` tới `https://www.tiktok.com/tiktokstudio/content`. Tìm bài vừa hẹn: dòng đầu caption, nhãn đã lên lịch, ngày giờ hẹn. Đọc giờ theo GMT+7 và đổi ra `YYYY-MM-DD HH:MM`. So caption đọc lại với `caption.txt`.

## 3. Ghi kết quả (ngay sau bước 10)

```bash
node "$REPO/scripts/tiktok-chrome.mjs" ket-qua --result-file "$P/tiktok-ket-qua.json" --run-nonce "<runNonce>" --state scheduled --gio-doc-lai "2026-12-02 20:00" --caption-khop
```

Chỉ thêm `--caption-khop` khi caption đọc lại khớp thật; `--gio-doc-lai` là giờ đọc được ở `/tiktokstudio/content`, không phải giờ định hẹn. Không tìm thấy bài, trang lỗi, hay có gì không chắc → `--state maybe_scheduled --message "<điều đã thấy>"`.

| Mã | Bản ghi | Em làm |
|---|---|---|
| 0 | `scheduled` | Ghi `posted.json` khoá `tiktok` = `posted` in ra (`{"scheduledAt","url":"","manual":false,"via":"chrome"}`; TikTok chỉ cho link sau khi bài lên sóng). `next` = `Đã hẹn giờ TikTok`, `outputs` có `Hẹn TikTok` = `scheduledLocal`, `Link TikTok` = "" |
| 6 | `maybe_scheduled` (giờ đọc lại lệch, caption không khớp, không thấy bài) | `Chờ anh`, `dang_tiktok_khong_ro` (bước 6) |

## 4. Bỏ dở trước lần bấm

Mọi lỗi ở bước 2 trước khi `bam` thoát 0 (đăng nhập, sai tài khoản, hộp thoại lạ, tải không được, không đặt được giờ, caption không khớp):

```bash
node "$REPO/scripts/tiktok-chrome.mjs" ket-qua --result-file "$P/tiktok-ket-qua.json" --run-nonce "<runNonce>" --state failed --message "<lý do>"
```

Mã 4 = đã ghi `failed`, chưa đăng gì. `next` theo bước 2 (`can_dang_nhap` hay `Lỗi`, kèm lý do nguyên văn và việc chủ kênh cần làm). TikTok có thể giữ bản nháp; nói chủ kênh xoá tay nếu muốn. Không thử lại trong lần chạy này.

## 5. Nhãn AI, nội dung thương mại

Các bước trên chưa có bước bật nhãn AI hay công khai nội dung thương mại; em không bấm thêm gì. `clip.json.voice` = `"ai"` hoặc `thuong_mai` = `true` → nối vào `needs_owner`: "Clip <SO> đã hẹn TikTok qua Chrome: anh vào TikTok Studio bật nhãn AI / công khai nội dung thương mại cho bài này".

## 6. Không rõ kết quả (`dang_tiktok_khong_ro`)

`next` = `Chờ anh`, `flags: [8]`, `outputs["Chờ vì"]` = `dang_tiktok_khong_ro`, `needs_owner`: "Mở TikTok Studio, mục Bài đăng: có bài Clip <SO> hẹn lúc <scheduledLocal> không? Duyệt = có, Sửa = không có (em đăng lại một lần), Bỏ = không đăng TikTok clip này (Facebook vẫn đi)". **Không bao giờ** mở lại trang để hẹn thêm trong lần chạy này.

`ghi_lich` TikTok sau `Duyệt`: `posted.json` khoá `tiktok` = `{"scheduledAt": giờ trong ghi chú của chủ kênh, không có thì scheduledLocal của tiktok-ket-qua.json đổi sang ISO +07:00, "url": link trong ghi chú hoặc "", "manual": false, "via": "chrome"}`. `Sửa`: Điều phối giao lại với `cho_phep_chay_lai: true` → bước 1 với `--force-rerun`, một lần.

## Lần đăng thử

Lần đầu ở chế độ này chủ kênh ngồi xem: làm bước 0–9, dừng trước lệnh `bam`, chụp màn hình cho chủ kênh xem và chờ "ok" trong chat; rồi `bam`, bấm, bước 10 và bước 3. Tên nút hay bước nào khác với file này → ghi vào `log`; sửa file là việc của người bảo trì repo.

| Ý nghĩ | Thực tế |
|---|---|
| "Clip 11 MB, nén một chút cho lọt 10 MB" | Không. Nặng hơn ngưỡng là chủ kênh đăng tay, file nguyên như đã duyệt |
| "Đăng `xem-nhanh.mp4` cho nhẹ" | Không bao giờ. Chỉ `clip.mp4` |
| "Bấm Lên lịch rồi mới ghi bản ghi" | `bam` trước, bấm sau. Sập giữa chừng thì bản ghi `clicking` chặn lần đăng thứ hai |
| "Không thấy bài ở /content, hẹn lại cho chắc" | Có thể đã hẹn. `maybe_scheduled`, hỏi chủ kênh |
| "Hộp kiểm tra nội dung tự động, bật luôn cho an toàn" | Bấm "Hủy": không đổi cài đặt tài khoản |
| "Cuộn chuột chọn phút cho nhanh" | Cuộn làm trôi trang. Bấm `.tiktok-timepicker-right` |
| "Trang đòi đăng nhập, gõ hộ" | Không bao giờ nhập mật khẩu. `can_dang_nhap` |
