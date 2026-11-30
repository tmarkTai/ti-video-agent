# Các phiên làm việc

Hệ thống chạy tốt nhất với bốn phiên chat trong app Claude, mỗi phiên một việc. Phiên dài lẫn nhiều việc thì trợ lý dễ nhầm và tốn lượt. Trợ lý ở phiên Cài đặt tạo sẵn ba phiên còn lại nếu app cho phép; không thì bạn bấm "New session", chọn thư mục `~/VideoAgent/repo`, và dán lời nhắn mở đầu.

Đặt tên phiên đúng như dưới để dễ tìm.

## Phiên 1: Cài đặt

**Dùng để:** cài lần đầu, kết nối lại tài khoản, đổi giờ đăng, đổi từ cấm, sửa khi có trục trặc. Xong buổi cài thì ít khi mở lại.

**Lời nhắn mở đầu:**

```text
Đọc BAT-DAU.md trong thư mục này và dẫn tôi cài đặt từ đầu. Hỏi tôi mỗi lần một câu.
```

## Phiên 2: Ý tưởng và kế hoạch

**Dùng để:** kể ý tưởng kênh, câu chuyện mới, soạn và sửa kế hoạch tháng, kịch bản, danh sách cảnh cần quay. Mở khi bạn có ý tưởng hoặc tới kỳ duyệt kế hoạch (ngày 20 đến 25).

**Lời nhắn mở đầu:**

```text
Nạp skill ti-dieu-phoi. Tôi muốn bàn ý tưởng và kế hoạch tháng của kênh: đọc hồ sơ nhân vật và kế hoạch hiện có, hỏi tôi mỗi lần một câu, rồi chạy chế độ soan-ke-hoach khi tôi nói soạn.
```

## Phiên 3: Dựng và đăng

**Dùng để:** việc hằng ngày của phần clip. Bạn báo đã thả clip mới, trả lời câu hỏi đang chờ, xin dựng lại, hỏi clip nào đang ở đâu. Các lần tự chạy 8:00 và 20:00 làm cùng việc này mà không cần bạn. Lần quét trend 3 ngày một lần (10:00) cũng báo về phiên này: nó có thể thêm một clip lẻ và một lệnh quay cho bạn. Vòng tuần bài hình (9:00 Chủ nhật) cũng báo về phiên này: nó hỏi bạn mở tuần sau rồi trình bảy bài hình để bạn duyệt một lần.

**Lời nhắn mở đầu:**

```text
Nạp skill ti-dieu-phoi và chạy chế độ hang-ngay. Sau đó cho tôi biết việc nào đang chờ tôi.
```

## Phiên 4: Chăm sóc kênh

**Dùng để:** chạy một phiên tương tác có bạn ngồi xem, đổi giọng comment, đổi từ khoá tìm clip, xem lại vì sao phiên tự chạy 5:00 hoặc 14:00 bị kẹt.

**Lời nhắn mở đầu:**

```text
Nạp skill ti-tuong-tac và chạy một phiên có tôi theo dõi. Comment nào cũng phải chờ tôi duyệt.
```

## Các phiên do lịch tự tạo

Mỗi tác vụ định kỳ tự mở một phiên riêng mỗi lần chạy, nằm trong mục Scheduled của app Claude. Bạn không cần chat trong các phiên đó; chỉ mở khi dashboard báo phiên bị kẹt (xem [treo máy](treo-may.md)).
