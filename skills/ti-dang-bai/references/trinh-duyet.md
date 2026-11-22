# TikTok bằng trình duyệt riêng (`tiktokMode` = `trinh_duyet`)

Chỉ dùng khi `config.json` có `"tiktokMode": "trinh_duyet"`. Chủ kênh đã chọn cách này lúc cài đặt và biết nó **tự động hoá tài khoản, trái Điều khoản của TikTok**, rủi ro do chủ kênh chịu. Không có khoá đó (hoặc `thu_cong`) thì không bao giờ chạy script dưới đây.

Ở chế độ này: `Sẵn sàng` → `schedule_tiktok` chạy script → `Đã hẹn giờ TikTok` → `schedule_facebook` (mục 4 của SKILL.md, giờ Facebook vẫn tính theo mục 2, không theo giờ TikTok thật). Không ghi `dang-tiktok.txt`. Mọi điều kiện ở mục 1 của SKILL.md vẫn kiểm.

## Lệnh

Một lần gọi thật cho mỗi clip, **không bao giờ thử lại trong cùng lần chạy**. Luôn có `--result-file`; thêm `--force-rerun` **chỉ** khi lời giao việc có `cho_phep_chay_lai: true` (chủ kênh đã trả lời `Sửa` cho `dang_tiktok_khong_ro`):

```bash
node "$REPO/scripts/tiktok-upload.mjs" --file "$F" --caption-file "$CAP" --schedule "2026-12-02T20:00:00+07:00" --account "<kenh_tiktok>" --result-file "$P/tiktok-ket-qua.json"
```

In một dòng JSON (dạng ở hợp đồng); ảnh ở `<workDir>/_tiktok_shots/`, ảnh lỗi và HTML ở `<workDir>/_tiktok_debug/`. Trình duyệt mở có giao diện; không đụng vào nó khi đang chạy. Không bao giờ xoá `tiktok-ket-qua.json`. Script giữ khoá `tiktok-ket-qua.json.lock` suốt lần chạy: lần chạy thứ hai cùng lúc thoát 1 ngay (không phải lỗi của clip; để lần sau). `--force-rerun` tự sao lưu bản ghi cũ ra `tiktok-ket-qua.json.<sha8>.bak` và in đường dẫn: ghi đường dẫn đó vào `log`. Ở chế độ này không dùng công cụ Chrome của Claude (đó là chế độ `chrome`, `references/chrome.md`, chỉ cho clip ≤ 10 MB).

| Mã | Nghĩa | `next` | `outputs["Chờ vì"]` / việc |
|---|---|---|---|
| 0 | Đã hẹn giờ (kể cả `alreadyScheduled: true`: lần trước đã hẹn, script không mở trình duyệt) | `Đã hẹn giờ TikTok` | Ghi `posted.json` khoá `tiktok` = `{"scheduledAt": scheduledLocal đổi sang ISO +07:00, "url": ""}`; `reference` vào `log`. `timeZone` phải là `Asia/Ho_Chi_Minh` và `scheduledLocal` khớp giờ hẹn; khác thì `needs_owner` |
| 1 | Đối số, file, caption hoặc bản ghi không hợp lệ | `Lỗi` | Ghi rõ đầu vào hỏng; caption quá dài thì xin Biên kịch rút |
| 2 | Cần đăng nhập | `Chờ anh` | `can_dang_nhap`: "Chạy `node scripts/tiktok-login.mjs` trong thư mục repo, đăng nhập TikTok, đóng cửa sổ, rồi ghi Duyệt" |
| 3 | Sai tài khoản | `Chờ anh` | `can_dang_nhap`: tài khoản đang đăng nhập khác `kenh_tiktok`; đăng nhập lại đúng tài khoản rồi ghi Duyệt |
| 4 | Không nhận ra giao diện (chưa bấm xác nhận, chưa đăng gì) | `Lỗi` | Cần chỉnh `scripts/lib/tiktok-page.mjs` theo trang thật (người bảo trì repo), kèm `debugDir` |
| 5 | Giờ hẹn sai hoặc ngoài khoảng (kiểm trước khi mở trình duyệt), hoặc `scheduleMismatch` | `Sẵn sàng` hoặc `Chờ anh` | Tính lại giờ. Giờ còn xa: `ok:false`, `next` = `Sẵn sàng`. Giờ đã qua, quá gần, hay bài đã hẹn ở giờ khác: `Chờ anh`, `hoi`: "ghi ngày giờ mới `YYYY-MM-DD HH:MM` vào Ghi chú của anh rồi Duyệt" |
| 6 | **Đã bấm xác nhận nhưng không chắc kết quả** (`maybeScheduled: true`), hoặc bản ghi đang `clicking`/`maybe_scheduled` | `Chờ anh`, `flags: [8]` | `dang_tiktok_khong_ro`. **Không bao giờ chạy lại.** `needs_owner`: "Mở TikTok Studio, mục Bài đăng: có bài nào của clip này không, đã hẹn hay đã lên sóng, ở bất kỳ giờ nào? Em định hẹn lúc <giờ>; script báo: <message>. Duyệt = có bài (giờ sai thì anh sửa giờ tay rồi ghi giờ đúng vào Ghi chú), Sửa = không có bài nào của clip này, cả đã hẹn lẫn đã đăng (đăng lại một lần), Bỏ = không đăng TikTok clip này (Facebook vẫn đi)", kèm `screenshot` |

`clip.json.voice === "ai"` hoặc `thuong_mai`: script không bật nhãn AI hay công khai thương mại; ghi vào `needs_owner` "bật nhãn AI / công khai nội dung thương mại cho bài trong TikTok Studio".

`ghi_lich` TikTok (chủ kênh `Duyệt` câu `dang_tiktok_khong_ro`): giờ lấy từ ghi chú của chủ kênh nếu có, không thì `scheduledLocal` hoặc `scheduledAt` đã yêu cầu trong `tiktok-ket-qua.json`.

## Lần đăng thử

1. Nói trước: `--dry-run` tải video lên TikTok Studio và điền mọi ô, chỉ không bấm xác nhận cuối; bản nháp có thể còn trong TikTok Studio, chủ kênh xoá tay nếu muốn. Chạy lệnh trên thêm `--dry-run`. Chủ kênh nhìn cửa sổ trình duyệt; mở `screenshot` cho chủ kênh xem. Mã khác 0 → dừng, xử lý theo bảng.
2. Chủ kênh trả lời "ok" trong chat → chạy lại đúng lệnh đó, không `--dry-run`. Chủ kênh mở TikTok Studio xác nhận bài nằm trong danh sách hẹn giờ, đúng giờ.
3. Ghi lại thứ đã thấy thật: các mục cần đối chiếu ở đầu `scripts/lib/tiktok-page.mjs` (đường dẫn trang, nhãn nút, ô mô tả, ô ngày giờ, `SCHEDULE_MIN_MINUTES`/`SCHEDULE_MAX_DAYS`, hộp thoại thường gặp). Chỉnh file đó là việc của người bảo trì repo.

| Ý nghĩ | Thực tế |
|---|---|
| "Mã 6, chạy lại script cho chắc" | Có thể đã hẹn giờ. Không bao giờ chạy lại; chủ kênh kiểm tay |
| "Thêm `--force-rerun` cho chắc ăn" | Chỉ khi chủ kênh đã trả lời `Sửa`, và chỉ một lần |
| "Chỉ còn bước đăng nhập, gõ hộ cho xong" | Không bao giờ nhập mật khẩu. Chủ kênh tự chạy `tiktok-login.mjs` |
| "File to quá, dùng Chrome của Claude/nén lại" | Không. Chỉ `tiktok-upload.mjs`, file nguyên như đã duyệt |
