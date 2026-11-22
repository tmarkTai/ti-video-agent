# Ghi chú thay đổi

## 1.0.0 (2026-11-22)

Bản đóng gói đầu tiên để giao cho người dùng mới.

- Thêm phần **Chăm sóc kênh**: skill `ti-tuong-tac` và mẫu tác vụ định kỳ hai phiên mỗi ngày.
- Thêm **dashboard chung** hai phần (`dashboard/`): Dựng và đăng clip, Chăm sóc kênh.
- Thêm lối vào cho Claude của người mới: `BAT-DAU.md`, `CLAUDE.md`.
- Thêm tài liệu trước khi cài: tổng quan và chi phí, chuẩn bị và cài đặt, các phiên làm việc, lịch hằng ngày, treo máy, an toàn máy.
- Thêm `uninstall.sh`: gỡ liên kết skill, không xoá dữ liệu.
- `ti-setup`: thêm bước dashboard, bước chăm sóc kênh, bước tạo các phiên làm việc.
- Thêm `tests/dong-goi.test.mjs`: kiểm đủ tài liệu, tổng chi phí khớp số liệu gốc, không lọt thông tin riêng vào repo.

## 0.1.0

Phần dựng và đăng clip: bảy skill, script, khuôn dựng HyperFrames, hợp đồng dữ liệu.
