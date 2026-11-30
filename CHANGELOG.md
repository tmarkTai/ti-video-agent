# Ghi chú thay đổi

## 1.5.0 (2026-11-30)

- **Luật clip siết lại** (chủ kênh chốt 30/11/2026): mọi clip phải có key hook ở câu đầu và bìa đúng khuôn, dài 40–60 s (clip mốc tới 80 s). Ba điều là **điều kiện chặn** của `ti-kiem-duyet`, không phải gợi ý. Thay khung 20–35 s cũ. Hằng số thật ở `scripts/verify-output.mjs` và `template/tools/nap-cat.mjs`.
- **Vai mới `ti-trend`** và chế độ `quet-trend` (`0 10 */3 * *`): ba ngày một lần đọc hashtag, chủ đề đang nổi trên TikTok, Facebook, Instagram, đối chiếu tab `Số liệu` của kênh, rồi chấm qua **cổng trend trong máy** `scripts/trend-diem.mjs`.
- Cổng trend (`scripts/lib/trend.mjs`) quyết, không phải agent: điểm 0–9 từ bằng chứng đếm được + ngách + quay được; ngưỡng 7; một rủi ro là chặn; trùng 30 ngày là chặn; nhiều nhất 2 clip mỗi lượt, 4 clip mỗi 30 ngày, 2 clip lẻ mỗi 7 ngày; không còn ngày trống trong 7 ngày thì bỏ vì trend nguội.
- Trend thật mạnh thành một **clip lẻ** (`ti-bien-kich` việc 5 `clip_trend`) tự vào kế hoạch ở `Đã duyệt` kèm **lệnh quay** ở tab `Nguyên liệu`, hạn trước ngày đăng một ngày. Clip trend vẫn đi đủ Kiểm duyệt, tám cờ và cửa đăng; không quay thì không dựng.
- Tab Sheet mới **`Trend`** (chỉ `ti-trend` ghi, không ai sửa dòng cũ): mỗi ứng viên mỗi lượt một dòng, kể cả ứng viên bị bỏ, kèm lý do.
- Bảng việc thành **mười việc**; `ti-setup` tạo tám tab và bảy tác vụ định kỳ.

## 1.4.0 (2026-11-24)

- Thêm lệnh **kiểm đầu vào** `scripts/kiem-dau-vao.mjs` (chỉ đọc): soát mọi thứ chủ kênh phải khai trước khi lên kế hoạch, kể cả bộ skill lấy từ nơi khác; in câu hỏi cho từng mục thiếu; mã 0 khi đủ.
- `ti-setup` bước 12e chạy lệnh đó và ghi mục thiếu lên bảng điều hành; Biên kịch không soạn kế hoạch tháng mới khi còn thiếu mục bắt buộc.
- Luật "tên của chủ kênh đi trước": mọi thứ chủ kênh nhìn thấy mang tên kênh họ đặt.
- Tài liệu: tên kênh do người dùng tự đặt; tiền tố `ti-` chỉ là tên bộ công cụ.

## 1.3.0 (2026-11-24)

- README và trang tổng quan mở đầu bằng bảng **chín việc bộ này làm**, mỗi việc ghi skill lo và phần của chủ kênh.
- Lộ mặt hay không là lựa chọn của chủ kênh theo ý tưởng kênh; bộ cài không đặt luật.
- Clip mẫu làm được khi chưa có clip thô: chỉ cần một đoạn ghi âm, hình là người que.

## 1.2.0 (2026-11-24)

- `ti-setup` thêm bước 8b **Quy định của công ty**: xin văn bản quy định của nơi chủ kênh làm, chưa có thì hỏi tám câu, ghi `<docsDir>/quy-dinh-cong-ty.md` (Cấm, Phải có, Phải xin duyệt trước, Chưa rõ). Điều chưa rõ coi như cấm.
- Biên kịch đọc file đó trước khi viết; Kiểm duyệt gắn cờ 8 khi thiếu file hoặc clip chạm một điều trong đó.
- Khai mở câu chuyện hỏi thêm kiểu nội dung chủ kênh muốn, và nói thẳng kiểu nào chưa có khuôn.

## 1.1.0 (2026-11-24)

- `ti-setup` bước 8 thành **khai mở câu chuyện**: nhận chất liệu chủ kênh có sẵn (bài viết, ghi chú, ghi âm), hỏi gợi mở qua mười hai ô trung tính, gọi tên kiểu câu chuyện. Không còn giả định câu chuyện nào trước.
- Thêm `docs/co-so-noi-dung.md`: các luật nội dung đang dùng, mỗi luật ghi rõ là nền tảng nói, đo được, bên thứ ba hay giả thuyết, kèm nguồn.
- Thư gửi người mua và trang tổng quan nói thẳng hai giới hạn: không thay quy định của công ty người dùng, không cam kết lượt xem.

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
