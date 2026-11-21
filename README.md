# Đội agent video

Bộ công cụ chạy trong Claude Code trên máy Mac: biến clip quay bằng điện thoại thành clip dọc hoàn chỉnh (giọng sạch, cắt khoảng lặng, phụ đề, tiêu đề, người que che mặt), rồi hẹn giờ đăng lên TikTok và fanpage Facebook theo kế hoạch tháng bạn duyệt trên Google Sheet.

Bạn chỉ làm ba việc: duyệt kế hoạch tháng, quay và thả clip vào thư mục `Video thô`, trả lời khi có clip cần xem (gọi là clip "có cờ"): ghi `Duyệt`, `Sửa` hoặc `Bỏ` ở cột `Anh quyết` của tab `Tiến độ`, kèm `Ghi chú của anh` nếu cần. Phần còn lại đội agent tự làm.

## Cần có

- Máy Mac (Apple Silicon), còn trống khoảng 10 GB.
- Claude Code (app Claude trên máy), đã bật kết nối Google Drive, Google Sheets và Composio (Facebook).
- Google Chrome (TikTok được đăng bằng một cửa sổ Chrome riêng, bạn tự đăng nhập một lần).
- Google Drive cài trên máy (để clip tự đồng bộ từ điện thoại).
- Tài khoản TikTok và một fanpage Facebook.
- Hai bài nhạc không lời bạn có quyền dùng (một bài êm, một bài sáng) làm nhạc nền.
- Một bot Telegram để nhận thông báo (tạo miễn phí qua @BotFather).

## Cài trong 3 bước

1. Tải bộ này về máy, mở Terminal ở thư mục vừa tải, chạy:
   ```bash
   bash install.sh
   ```
   Nếu nó báo thiếu công cụ, chạy đúng dòng `brew install …` nó in ra (hoặc `bash install.sh --install` để nó tự cài và tải model chép lời khoảng 1,6 GB). Chạy lại tới khi thấy "Xong".
2. Mở Claude Code, gõ: `chạy ti-setup`. Agent sẽ hỏi bạn từng câu một: tên kênh, thư mục, giờ đăng, từ cấm; tạo Google Sheet; kết nối Facebook, TikTok (bạn tự đăng nhập trong cửa sổ `node scripts/tiktok-login.mjs` mở ra), Telegram; phỏng vấn để lập hồ sơ nhân vật; hỏi tên kênh, lời kêu gọi và màu để ghi `kenh.json`; cho bạn xem thử khuôn dựng và duyệt bảng phong cách.
3. Thả một clip thử vào `Video thô` và để agent chạy thử trọn quy trình tới bản nháp.

TikTok được đăng bằng một cửa sổ Chrome riêng (hồ sơ `~/VideoAgent/browser-profile`), không dùng Chrome hằng ngày của bạn. Bạn đăng nhập một lần: trong thư mục bộ cài chạy `node scripts/tiktok-login.mjs`, đăng nhập, đóng cửa sổ. Agent không bao giờ gõ mật khẩu.

## Xem thử khuôn dựng

Khuôn ở `template/` chạy được ngay với media giả (cần Node và ffmpeg):

```bash
cd template && node tools/tao-media-mau.mjs && node tools/nap-cat.mjs && node tools/nap-phu-de.mjs data/phu-de-mau.json && npx hyperframes lint
npx hyperframes preview
```

Tên kênh, nhãn tập, lời kêu gọi, dòng phụ thẻ kết và màu (`mau_nhan`, `mau_chu`, `mau_nen`) của bạn nằm ở `<docsDir>/kenh.json`; mỗi clip được chép đè file này vào `data/kenh.json`. Muốn đổi sâu hơn (phông, dáng người que) thì chép khuôn sang `<docsDir>/template/` và sửa bản chép. Chi tiết các nút chỉnh: `template/README.md`.

## Ba giai đoạn và mẫu duyệt

Mỗi giai đoạn kết thúc bằng một mẫu để bạn duyệt. Chưa duyệt thì không sang giai đoạn sau.

| Giai đoạn | Làm gì | Mẫu bạn duyệt |
|---|---|---|
| 1. Cài đặt | Công cụ, kết nối, hồ sơ nhân vật, bảng phong cách | Một clip thử dựng trọn quy trình, mở sửa được trong HyperFrames Studio |
| 2. Kế hoạch | Kế hoạch tháng đầu trên Sheet, đăng thử có bạn theo dõi | Bảng kế hoạch tháng và một bài đăng thử trên mỗi kênh |
| 3. Tự chạy | Bật lịch chạy tự động | Báo cáo tuần đầu tiên: đã đăng gì, dừng ở đâu, vì sao |

## Bảy vai

| Vai (skill) | Việc |
|---|---|
| Cài đặt (`ti-setup`) | Cài lần đầu, kết nối các tài khoản, lập hồ sơ nhân vật và bảng phong cách |
| Điều phối (`ti-dieu-phoi`) | Đọc Sheet, nhập clip thô, giao việc cho các vai khác chạy song song, ghi nhật ký, báo Telegram |
| Biên kịch (`ti-bien-kich`) | Kế hoạch tháng, kịch bản, tiêu đề, caption, hashtag |
| Phân cảnh (`ti-phan-canh`) | Xem và nghe clip thô, gom thành câu chuyện, ghép với dòng kế hoạch |
| Dựng (`ti-dung`) | Dựng clip bằng HyperFrames: cắt, phụ đề, tiêu đề, che vùng nhạy cảm, người que |
| Kiểm duyệt (`ti-kiem-duyet`) | Rà 8 cờ rủi ro và thông số kỹ thuật của bản cuối |
| Đăng bài (`ti-dang-bai`) | Hẹn giờ TikTok (trình duyệt riêng) và fanpage Facebook (Composio) |

## Lịch tự chạy

| Khi nào | Việc |
|---|---|
| Mỗi ngày 08:00 và 20:00 | Quét clip mới và Sheet, chạy các bước đang chờ |
| Ngày 20 | Soạn kế hoạch tháng sau, mời bạn duyệt |
| Ngày 23, 24 | Nhắc nếu bạn chưa duyệt |
| Ngày 25 | Khoá kế hoạch đã duyệt. Chưa duyệt thì tháng sau không tự chạy |
| Chủ nhật 20:00 | Báo cáo tuần |

Các việc ngày 20, 23, 24, 25 chạy lúc 09:00. Lịch chạy bằng tác vụ định kỳ của app Claude, nên chỉ chạy khi máy bật và app đang mở. Lỡ lần nào thì lần sau làm bù. Thông báo luôn được ghi vào Sheet (cột `Lý do`, tab `Nhật ký`) trước; Telegram chỉ tới khi phiên có kênh Telegram.

## Đồ đạc nằm ở đâu

| Thứ | Chỗ |
|---|---|
| Clip bạn thả vào | `<thư mục media>/Video thô/` trên Google Drive |
| Clip mẫu để học phong cách | `<thư mục media>/Video mẫu/` |
| Clip cuối, caption, ảnh bìa | `<thư mục media>/Xuất ra/<ngày>_<mã>_<tên>/` |
| Hồ sơ nhân vật, bảng phong cách, nhận diện kênh (`kenh.json`), nhạc nền (`nhac/`), ảnh mặt để nhận diện (`mat-chu-kenh/`, tuỳ chọn), khuôn dựng riêng (`template/`, tuỳ chọn) | Thư mục tài liệu riêng của bạn (`docsDir`) |
| Kế hoạch, tiến độ, nhật ký | Google Sheet "Kế hoạch video" |
| Cấu hình máy | `~/VideoAgent/config.json` (không nằm trong bộ cài) |
| File làm việc tạm | `~/VideoAgent/work/` (ngoài Drive; tự dọn sau khi đăng 14 ngày) |

Bộ cài không chứa thông tin riêng của bạn. Mọi thứ riêng nằm ở `config.json`, Sheet và thư mục tài liệu của bạn.

## Cố ý không tự động

- **Duyệt kế hoạch tháng và clip có cờ:** luôn do bạn quyết. Duyệt kế hoạch là lời cho phép đăng các clip trong kế hoạch đó.
- **Đăng nhập, mật khẩu, mã xác minh:** agent không bao giờ nhập. Gặp trang đăng nhập thì dừng và báo bạn.
- **Nhạc nền:** chỉ dùng hai bài của bạn trong `<docsDir>/nhac/`, chèn nhỏ dưới lời lúc dựng. Agent không tự tìm hay tạo nhạc.
- **Giọng AI:** chỉ dùng khi clip thiếu lời, và clip đó luôn chờ bạn duyệt.
- **Xoá clip gốc:** không bao giờ. Agent chỉ xếp clip trong `Video thô` vào thư mục câu chuyện.
- **Đăng dồn:** mỗi lần chạy tối đa 3 clip mỗi nền tảng.

Ghi chú kỹ thuật: không cần FFmpeg bản có bộ lọc vẽ chữ (`drawtext`), vì mọi chữ và phụ đề do HyperFrames vẽ. FFmpeg của Homebrew là đủ.

## Khi có trục trặc

| Hiện tượng | Cách xử lý |
|---|---|
| `install.sh` báo thiếu công cụ | Chạy đúng dòng `brew install …` nó in ra, rồi chạy lại `bash install.sh` |
| Clip đã thả mà agent không thấy | Chờ Google Drive tải xong (file còn 0 byte hoặc đang đồng bộ sẽ được thử lại lần sau). Kiểm tra clip nằm đúng trong `Video thô` |
| Không nhận được tin Telegram | Mở Claude Code với kênh Telegram bật và ghép đôi lại bot (`/telegram:access pair <mã>`). Chạy lại `ti-setup` bước Telegram |
| Báo "cần đăng nhập TikTok" | Trong thư mục bộ cài chạy `node scripts/tiktok-login.mjs`, tự đăng nhập, đóng cửa sổ. Lần chạy sau tự thử lại |
| Báo "dừng vì trang đăng nhập" Facebook | Kết nối lại Facebook trong Composio, rồi gõ `chạy ti-dieu-phoi` |
| Clip đứng ở `Chờ anh` | Ghi `Duyệt`/`Sửa`/`Bỏ` ở cột `Anh quyết`. Ô còn chữ của lần trước thì đổi lại hoặc thêm ghi chú |
| Tháng mới không chạy gì | Kế hoạch tháng chưa được khoá vì còn dòng chưa duyệt. Điền cột `Duyệt` cho mọi dòng, rồi nhắn agent khoá kế hoạch |
