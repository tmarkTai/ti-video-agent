# Treo máy: để hệ thống tự chạy

Lịch tự chạy là tác vụ định kỳ của app Claude trên máy bạn. Nó chỉ chạy khi **máy đang thức và app Claude đang mở**. Không có máy chủ nào khác chạy thay.

## Thiết lập một lần

1. **Luôn cắm sạc.** Máy xách tay thì để mở nắp; gập nắp là máy ngủ.
2. **Cho máy không ngủ khi cắm sạc:** Cài đặt hệ thống → Pin → Tuỳ chọn → bật "Ngăn tự động ngủ khi cắm bộ sạc lúc màn hình tắt". Màn hình tắt được, máy thì không ngủ. Máy để bàn (Mac mini, iMac): Cài đặt hệ thống → Năng lượng → bật "Ngăn tự động ngủ khi màn hình tắt".
3. **App Claude mở sẵn và tự mở khi khởi động máy:** Cài đặt hệ thống → Cài đặt chung → Mục đăng nhập → thêm Claude. Trong app Claude bật tuỳ chọn giữ máy thức khi có việc đang chạy.
4. **Chrome mở sẵn, đã đăng nhập TikTok và Facebook,** tiện ích Claude in Chrome đang bật. Phiên chăm sóc kênh dùng chính Chrome này.
5. **Google Drive cho máy tính đang chạy** để clip từ điện thoại về tới máy.

## Cấp quyền trước cho phiên tự chạy

Phiên tự chạy không có ai ngồi bấm. Nếu nó gặp một hộp hỏi cấp quyền, nó đứng chờ mãi và coi như chết. Cách tránh:

1. Sau khi tạo mỗi tác vụ định kỳ, mở mục Scheduled trong app Claude, bấm "Run now" một lần **khi bạn đang ngồi ở máy**.
2. Mỗi lần nó hỏi quyền dùng một công cụ, chọn cho phép luôn (always allow) nếu công cụ đó nằm trong danh sách của tác vụ.
3. Chạy lại "Run now" tới khi nó đi hết mà không hỏi gì. Lúc đó mới coi là treo máy được.

Các tác vụ dựng và đăng dùng nhiều công cụ hơn, và một lần chạy thử lúc chưa có clip có thể chưa chạm hết. Tuần đầu, mỗi sáng mở mục Scheduled xem lần chạy 8:00 và 20:00 có dừng ở hộp hỏi quyền không; có thì bấm cho phép luôn. Tab `Nhật ký` của Sheet có dòng mới sau mỗi lần chạy là dấu hiệu nó đi hết.

Phiên chăm sóc kênh chỉ được dùng đúng sáu công cụ ghi trong tác vụ của nó, nên chỉ cần cấp quyền sáu lần. Dòng đầu tiên phiên ghi lên dashboard là "Phiên đã bắt đầu"; nếu dòng đó còn nguyên sau 30 phút thì phiên đang kẹt chờ cấp quyền: mở phiên trong mục Scheduled và bấm cho phép.

## Khi máy tắt, mất mạng, mất điện

- Lỡ một lần chạy thì lần sau làm bù. Hai lần chạy không bao giờ chồng nhau (có khoá).
- Clip đã hẹn giờ trên TikTok và Facebook vẫn lên đúng giờ dù máy tắt, vì lịch hẹn nằm trên nền tảng.
- Sau khi mất điện: bật máy, mở app Claude và Chrome, kiểm Chrome còn đăng nhập. Không cần làm gì khác.
- Đi vắng vài ngày: cứ để máy cắm sạc và mở. Việc cần bạn quyết sẽ chờ trên dashboard và trong Telegram.

## Dấu hiệu cần xem lại

| Thấy | Nghĩa là | Làm gì |
|---|---|---|
| Dashboard không có dòng mới của hôm nay | Máy ngủ hoặc app Claude đóng | Kiểm bước 1 đến 3 ở trên |
| Dòng "Phiên đã bắt đầu" đứng yên | Kẹt chờ cấp quyền | Mở phiên, bấm cho phép |
| Việc "Chờ anh" ghi Chrome chưa đăng nhập | TikTok hoặc Facebook đăng xuất | Tự đăng nhập lại trong Chrome |
| Trợ lý báo hết lượt | Hết hạn mức gói Claude | Chờ tới giờ có lượt lại, hoặc nâng gói |
| Nền tảng hiện cảnh báo, đòi xác minh | Trợ lý đã tự dừng trên nền tảng đó | Bạn tự xử lý trên TikTok hoặc Facebook, rồi báo trợ lý chạy tiếp |
