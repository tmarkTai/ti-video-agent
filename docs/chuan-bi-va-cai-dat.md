# Chuẩn bị và cài đặt

Khâu cài đặt là khâu cực nhất. Dồn 3 đến 4 giờ liền cho xong, sau đó chỉ còn: ý tưởng, quay, duyệt, đăng.

## Chuẩn bị (làm trước buổi cài, 30 đến 60 phút)

**Máy và đồ đạc**

- [ ] Máy Mac chip Apple (M1 trở lên), còn trống ít nhất 10 GB, cắm sạc được cả ngày.
- [ ] Điện thoại quay video dọc, nên có micro cài áo hoặc tai nghe có mic.
- [ ] Hai bài nhạc không lời bạn có quyền dùng: một bài êm, một bài sáng.
- [ ] Ý tưởng kênh, nói được trong vài câu: kênh kể chuyện của ai, cho ai xem, để làm gì.
- [ ] Nếu có: bài viết, ghi chú hay ghi âm bạn từng kể về mình. Trợ lý đọc trước rồi chỉ hỏi phần còn thiếu.
- [ ] **Quy định của công ty** về việc nhân viên hoặc đại lý đăng bài trên mạng: xin quản lý hoặc bộ phận tuân thủ văn bản đó (bộ quy tắc ứng xử, quy định truyền thông, quy định dùng thương hiệu). Lúc cài trợ lý sẽ xin file này. Chưa có thì trợ lý hỏi bạn tám câu; điều nào bạn không chắc sẽ bị coi như cấm cho tới khi bạn hỏi được.

**Tài khoản (tự đăng ký, tự đặt mật khẩu; trợ lý không bao giờ nhập mật khẩu thay bạn)**

| Tài khoản | Đăng ký ở | Trả tiền |
|---|---|---|
| Claude, gói Max | https://claude.com/pricing | Có |
| GitHub (để nhận bộ cài; người bán mời bạn vào repo) | https://github.com/signup | Không |
| Google (Drive, Sheets) | https://accounts.google.com | Không |
| TikTok, mở được TikTok Studio | https://www.tiktok.com/tiktokstudio | Không |
| Fanpage Facebook mà bạn là quản trị viên | https://www.facebook.com/pages/create | Không |
| Composio | https://composio.dev | Không |
| Telegram | https://telegram.org | Không |
| Canva (chỉ khi muốn đăng thêm bài hình mỗi ngày) | https://www.canva.com | Tuỳ gói |

**Phần mềm tự cài trước**

- [ ] App Claude cho Mac: https://claude.com/download
- [ ] Google Chrome: https://www.google.com/chrome
- [ ] Tiện ích Claude in Chrome (cho phần chăm sóc kênh): cài từ trang của Claude, rồi đăng nhập TikTok và Facebook sẵn trong Chrome.
- [ ] Google Drive cho máy tính, đã đăng nhập và đồng bộ: https://www.google.com/drive/download
- [ ] Homebrew: https://brew.sh

- [ ] GitHub CLI (`gh`) để lấy bộ cài: trợ lý cài bằng Homebrew ở bước đầu.

FFmpeg, Node, whisper, yt-dlp và model chép lời do `install.sh --install` cài. Bộ skill HyperFrames là thứ duy nhất lấy từ nơi khác: `install.sh` kiểm và nhắc lệnh `npx skills add heygen-com/hyperframes --all`, trợ lý chạy lệnh đó khi bạn đồng ý. Không cần repo hay plugin nào khác.

Người chưa vào được repo thì chưa đọc được trang này; phần phải làm trước khi có repo nằm ở [thư gửi người mua](gui-nguoi-mua.md).

## Buổi cài đặt (3 đến 4 giờ liền)

| Bước | Ai làm | Khoảng | Xong khi |
|---|---|---|---|
| 1. Lấy bộ cài về máy | Trợ lý, bạn bấm cho phép | 5 phút | Thư mục bộ cài nằm ở `~/VideoAgent/repo` |
| 2. `bash install.sh --install`, rồi cài skill HyperFrames khi script nhắc | Trợ lý chạy | 20 đến 40 phút (tải model 1,6 GB) | Script in "Xong" |
| 3. Kết nối: Google, Composio với Facebook, Telegram | Bạn bấm kết nối và đăng nhập | 30 phút | Tin thử tới Telegram |
| 4. Cấu hình kênh: thư mục, giờ đăng, từ cấm | Trợ lý hỏi từng câu | 20 phút | `config.json` không còn chỗ trống |
| 5. Hồ sơ nhân vật | Trợ lý hỏi để bạn kể ra câu chuyện của mình | 30 đến 45 phút | Bạn duyệt hồ sơ |
| 5b. Quy định của công ty | Bạn đưa văn bản hoặc trả lời tám câu | 15 đến 20 phút | Bạn duyệt bản ghi quy định |
| 6. Bảng phong cách, màu, nhạc | Bạn chọn và duyệt | 20 phút | Bạn duyệt bản xem thử |
| 7. Clip thử | Bạn thả một clip, trợ lý dựng | 30 đến 45 phút | Bạn duyệt clip thử |
| 8. Dashboard chung và phần chăm sóc kênh | Trợ lý tạo, bạn duyệt giọng comment | 20 phút | Dashboard mở được, có hai phần |
| 8b. Bài hình (tuỳ chọn) | Trợ lý dựng khuôn hình trên Canva, bạn duyệt mẫu | 20 phút | Bạn duyệt một bài hình mẫu |
| 9. Lịch tự chạy và các phiên làm việc | Trợ lý tạo, bạn bấm cho phép lần đầu | 20 phút | Mỗi tác vụ chạy thử một lần không kẹt |

Bước 3 trở đi do skill `ti-setup` dẫn. Cuối buổi, trợ lý chạy lệnh kiểm đầu vào (`scripts/kiem-dau-vao.mjs`): nó soát lại mọi thông tin bạn cần khai, hỏi bạn những mục còn thiếu, và ghi các mục đó lên bảng điều hành. Mọi thứ bạn nhìn thấy (bảng điều hành, bảng kế hoạch, tin nhắn) mang tên kênh bạn đặt. Bước nào chưa đạt thì dừng ở đó; không nhảy bước.

## Sau buổi cài

- Giai đoạn 2: trợ lý soạn kế hoạch tháng từ ý tưởng kênh, bạn duyệt trên Google Sheet, rồi đăng thử một clip trên mỗi kênh.
- Giai đoạn 3: bật tự đăng clip. Việc của bạn từ đây ở [lịch hằng ngày](lich-hang-ngay.md); cách để máy chạy không cần ngồi cạnh ở [treo máy](treo-may.md).
- Các phiên chat nên có: [các phiên làm việc](cac-phien-lam-viec.md).
