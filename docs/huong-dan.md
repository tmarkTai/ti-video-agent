# Hướng dẫn: chuẩn bị, cài đặt, dùng mỗi ngày

Trang này đủ để đi từ con số 0 tới lúc kênh tự chạy. Các trang khác trong `docs/` là phần chi tiết của từng mục.

Bạn chỉ cần trả lời câu hỏi và bấm cho phép. Mọi lệnh và mọi bước cài do trợ lý (Claude) làm.

## 1. Chuẩn bị

Làm trước buổi cài, khoảng 30 đến 60 phút. Thiếu mục nào thì buổi cài dừng ở mục đó.

**Máy và đồ đạc**

- Máy Mac chip Apple (M1 trở lên), còn trống ít nhất 10 GB, cắm sạc được cả ngày. Chưa chạy trên Windows.
- Điện thoại quay video dọc.
- Hai bài nhạc không lời bạn có quyền dùng: một bài êm, một bài sáng.

**Tài khoản (bạn tự đăng ký và tự đặt mật khẩu)**

| Tài khoản | Để làm gì | Trả tiền |
|---|---|---|
| Claude gói Max | Trợ lý chạy mọi việc | Có, 100 USD/tháng (giá kiểm 22/11/2026) |
| Google | Chứa clip, bảng kế hoạch | Không |
| TikTok và fanpage Facebook bạn là quản trị viên | Nơi đăng | Không |
| Composio | Hẹn giờ Reels lên fanpage | Không |
| Telegram | Nhận thông báo | Không |
| Canva | Chỉ khi muốn đăng thêm bài hình mỗi ngày | Tuỳ gói |

**App cài sẵn:** Claude cho Mac, Google Chrome kèm tiện ích Claude in Chrome, Google Drive cho máy tính.

**Thứ chỉ bạn có**

- Ý tưởng kênh nói được trong vài câu, và quyết định lộ mặt hay chưa. Bộ này khuyên thấy mặt vì đơn giản hơn; chọn giấu mặt thì hẹn luôn ngày dự kiến làm clip lộ diện.
- Nếu có: bài viết, ghi chú hay ghi âm bạn từng kể về mình.
- Văn bản quy định của công ty bạn về việc đăng bài trên mạng (xin quản lý hoặc bộ phận tuân thủ).

Chi tiết và link: [Chuẩn bị và cài đặt](chuan-bi-va-cai-dat.md), [Tổng quan và chi phí](tong-quan-va-chi-phi.md).

## 2. Cài đặt

Dành một buổi 3 đến 4 giờ liền. Mở app Claude trên máy Mac, vào mục Code, tạo phiên mới, dán link repo, xuống dòng rồi dán đúng một câu:

```text
Cài giúp tôi bộ này: lấy repo ở link trên về ~/VideoAgent/repo, đọc BAT-DAU.md trong đó rồi làm hết phần còn lại, hỏi tôi mỗi lần một câu.
```

Từ đó trợ lý làm lần lượt:

| Trợ lý làm | Bạn làm |
|---|---|
| Lấy bộ cài về máy | Bấm cho phép |
| Kể cho bạn hệ thống có gì, tốn bao nhiêu | Trả lời đồng ý hay không |
| Cài công cụ và tải model (chạy nền 20 đến 40 phút) | Gõ mật khẩu máy nếu phải cài Homebrew |
| Hỏi ý tưởng kênh, câu chuyện của bạn | Kể, đưa bài viết hay ghi âm có sẵn |
| Xin quy định công ty, lập danh sách điều cấm | Đưa văn bản hoặc trả lời tám câu |
| Kết nối Google, Facebook, Telegram, Chrome | Bấm kết nối và tự đăng nhập |
| Lập bảng phong cách, dựng một clip thử | Chọn màu, đưa một clip hoặc một đoạn ghi âm, duyệt |
| Tạo bảng điều hành, phần chăm sóc kênh, lịch tự chạy | Duyệt giọng comment, bấm cho phép lần đầu |
| Chạy lệnh kiểm đầu vào (`scripts/kiem-dau-vao.mjs`) | Trả lời nốt các câu còn thiếu |

**Việc chỉ bạn làm được** (trợ lý mở sẵn đúng trang rồi chờ): gõ mật khẩu, đăng nhập các tài khoản, bấm cho phép quyền trong app Claude, trả tiền, kể chuyện của mình, duyệt các mẫu. Trợ lý không bao giờ nhập mật khẩu thay bạn.

Buổi cài xong khi: lệnh kiểm đầu vào báo đủ, bạn đã duyệt clip thử, và mỗi tác vụ định kỳ đã chạy thử một lần không dừng hỏi quyền.

Cài xong thì chưa có gì tự đăng. Trong một đến ba ngày sau còn ba việc: duyệt kế hoạch tháng đầu ở phiên "Ý tưởng và kế hoạch"; quay, thu và đăng thử một clip trên mỗi kênh có trợ lý đi cùng; rồi tự bật tự đăng (Google Sheet, tab `Cấu hình`, dòng `tu_dang`, đổi `tắt` thành `bật`). Từ đó clip mới tự lên.

## 3. Dùng mỗi ngày

Khoảng 20 phút mỗi ngày, mở bảng điều hành kênh:

| Lúc | Bạn làm gì |
|---|---|
| Sáng | Duyệt comment nháp, tự bấm like các clip trong danh sách |
| Chiều | Duyệt comment đợt hai, trả lời bình luận trên kênh mình |
| Tối | Trả lời câu hỏi đang chờ về clip, hẹn giờ TikTok nếu bạn chọn tự hẹn, thả clip mới quay vào thư mục `Video thô` |

Mỗi sáng 8:00 trợ lý nhắn Telegram danh sách thứ cần quay, cần thu. Clip nào còn 3 ngày nữa đăng mà chưa có nguồn thì đứng đầu tin, gắn `[WARNING]`, và được nhắc lại mỗi sáng tới khi bạn thả file vào hoặc chọn bỏ.

Mỗi tuần: một đến hai buổi quay và thu theo danh sách, duyệt bảy bài hình nếu bạn có làm bài hình, đọc báo cáo tuần. Mỗi tháng: ngày 20 đến 25 duyệt kế hoạch tháng sau.

Máy phải thức và app Claude phải mở thì lịch mới chạy: [Treo máy](treo-may.md). Bảng giờ đầy đủ: [Lịch hằng ngày](lich-hang-ngay.md).

## 4. Dùng cho hiệu quả

- **Mỗi phiên chat một việc.** Bốn phiên: "Cài đặt", "Ý tưởng và kế hoạch", "Dựng và đăng", "Chăm sóc kênh". Việc nào nói ở phiên đó; phiên dài lẫn nhiều việc thì trợ lý dễ nhầm và tốn lượt. Lời nhắn mở đầu từng phiên: [Các phiên làm việc](cac-phien-lam-viec.md).
- **Kể chuyện thật, cụ thể.** Kịch bản chỉ viết từ điều bạn kể. Một lần cụ thể (hôm nào, ở đâu, ai nói gì) đáng hơn mười câu nhận định.
- **Quay và thu gom thành buổi.** Làm theo danh sách "cần quay và thu", mỗi clip một file, thu trong phòng yên, máy cách miệng một gang tay.
- **Duyệt sớm.** Comment chưa duyệt thì không đăng, kế hoạch chưa duyệt trước ngày 25 thì tháng sau không tự chạy, mẫu chưa duyệt thì cả loạt chờ.
- **Thả clip là xong.** Không cần đặt tên hay xếp thư mục; trợ lý tự xếp. Đừng xoá hay đổi tên clip sau khi đã thả.
- **Xem số sau 24 giờ.** Mỗi tối trợ lý báo ba dòng về clip hôm qua và một điều nên đổi ở clip sau. Đổi mỗi lần một thứ.
- **Đừng dời thư mục bộ cài** `~/VideoAgent/repo` và đừng tự sửa file trong đó; muốn đổi gì thì nói ở phiên "Cài đặt".
- **Không cam kết lượt xem.** Các luật nội dung là điểm bắt đầu có nguồn: [Cơ sở của các luật nội dung](co-so-noi-dung.md).

## 5. Khi kẹt

| Thấy | Làm |
|---|---|
| Bảng điều hành không có dòng mới hôm nay | Máy ngủ hoặc app Claude đóng: xem [Treo máy](treo-may.md) |
| Dòng "Phiên đã bắt đầu" đứng yên | Phiên tự chạy kẹt chờ cấp quyền: mở mục Scheduled, bấm cho phép |
| Clip đã thả mà trợ lý không thấy | Google Drive trên máy chưa đồng bộ: mở app Drive xem có báo lỗi không, thoát rồi mở lại |
| Trợ lý báo hết lượt | Chờ tới giờ có lượt lại, hoặc nâng gói Claude |
| TikTok hay Facebook đòi đăng nhập, xác minh | Bạn tự làm trong Chrome; trợ lý đã tự dừng trên nền tảng đó |
| Không chắc còn thiếu gì | Ở phiên "Cài đặt", bảo trợ lý chạy `scripts/kiem-dau-vao.mjs` |
| Muốn gỡ | `bash ~/VideoAgent/repo/uninstall.sh`, rồi làm theo danh sách nó in ra: [An toàn cho máy](an-toan-may.md) |

## 6. Cần người kèm

Muốn học lớp hướng dẫn sử dụng chuyên sâu: liên hệ anh Tài qua Zalo 0948117755.
