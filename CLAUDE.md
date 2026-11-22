# Gửi Claude làm việc trong thư mục này

Đây là bộ cài một hệ thống xây kênh video: dựng và đăng clip theo kế hoạch, chăm sóc kênh hằng ngày, một dashboard chung.

- Chưa có `~/VideoAgent/config.json`, hoặc file đó còn chữ `PLACEHOLDER`: máy này chưa cài xong. Đọc [BAT-DAU.md](BAT-DAU.md) và làm theo từ đầu, trước mọi việc khác.
- Đã cài xong: việc nào thuộc vai nào thì nạp skill của vai đó (`ti-dieu-phoi`, `ti-bien-kich`, `ti-tuong-tac`, …). Bảng vai ở [README.md](README.md).
- Thông tin riêng của kênh (tên kênh, mã Sheet, từ cấm, tên tài khoản, địa chỉ dashboard) không bao giờ ghi vào thư mục này. `npm test` có bài chặn việc đó.
- Sửa mã hay skill: viết test trước, chạy `npm test` trước khi báo xong.
