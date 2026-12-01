# Ghi chú thay đổi

## Chưa phát hành — sửa công cụ dựng và kiểm duyệt

- **Bìa:** nhãn và tiêu đề dời vào vùng chữ y 480–1440 (nhãn top 520, tiêu đề top 626, vùng chữ `Z.y0` 520; phép kiểm `nhan_dung_cho` theo toạ độ mới). Người que còn chạm khối chữ sau khi thu nhỏ thì hạ chân tiếp tới y 1680.
- **Cảnh chữ lớn (`canh-nen`):** thu cỡ chữ bằng ước số dòng (canvas `measureText`) thay vì `scrollHeight` (cảnh còn ẩn lúc dựng nên đo ra 0 → chữ tràn mép trên).
- **Thẻ kết:** nút lời kêu gọi dùng `power2.out` và co giãn từ mép trái, không còn vượt vùng an toàn.
- **Tiếng bụp (`am-thanh.mjs`):** không còn bụp ở mọi mép cảnh. Công cụ tự chọn theo luật: tối đa 7 bụp, cách nhau ≥ 2,5 s, không bụp trong thẻ kết, không bụp rơi vào khoảng nghỉ lời, mỗi bụp hạ 10–13 dB dưới nền (cần hạ hơn 13 dB thì bỏ bụp đó).
- **`--kiem-tieng`:** bụp có `che_db` âm thì thoát khác 0 và liệt kê ở `bup_noi`.
- **`cut-voice`:** hai cảnh cùng nguồn chồng nhau không còn báo lỗi: kề nhau thì gộp (`gop`), không kề thì cắt phần chồng ở đoạn sau (`chong`).
- **`cut-plan`:** không còn nuốt tiếng nói nhỏ sát lời to (vd. "Úi") khi rút khoảng lặng dài.
- **`caption-sync-check`:** lời có tiếng ồn nền không còn ra `coverage` 0: tự dò ngưỡng lặng (`nguong_lang_db`) và nêu chỗ cần kiểm tay (`kiem_tay`).
- **Hộp che:** CLI mới `scripts/hop-che.mjs` kiểm và kẹp `covers[].box` / `risks[].box` vào khung 1080×1920 (`--kep`, `--toa-do`); `references/che.md` kẹp bằng `kepHop`.
- **`checkedAt`:** CLI mới `scripts/ghi-review.mjs` ghi `review.json` với giờ máy hiện tại (giờ địa phương có múi), không còn giờ tương lai.
- **Số ngày trên nhãn (`so-clip`):** mã đúng; lệch +1 do cấu hình `moc_ngay` của kênh sau khi dời ngày đăng. Thêm test và ghi chú cách khai trong `docs/hop-dong-du-lieu.md`.
- `tao-bia`: tự tạo thư mục `renders/` (hết ENOENT).
- `ti-dung`: ghi chú không tách cảnh chữ lớn thành hai (gây `line_unread`).

## 1.6.0 (2026-11-30)

- **Bài hình mỗi ngày, song song với clip** (chủ kênh chốt 30/11/2026): kênh đăng hai bài một ngày — một clip và một bài hình. Bài hình lên Facebook hằng ngày; bài nào liên quan nhau thì gom thành **chuỗi ảnh TikTok**, nhiều nhất 3 chuỗi mỗi tuần.
- **Vòng tuần, hỏi trước mỗi tuần:** chế độ `tuan-content-hinh` (`0 9 * * 0`) hỏi chủ kênh mở tuần sau → soạn 7 bài → chủ kênh duyệt một lần → `ti-lam-hinh` lắp hình → hẹn giờ đăng → báo cáo → lại hỏi. Tuần cũ còn bài chưa xong thì **không** mở tuần mới (`kichHoatDuoc`).
- **Hai vai mới:** `ti-content-hinh` (soạn và trình duyệt nội dung) và `ti-lam-hinh` (lắp hình từ bộ icon + khuôn Canva theo nhận diện, thiếu icon thì sinh **một** cái rồi lưu lại vào bộ).
- Cổng bài hình (`scripts/lib/bai-hinh.mjs`, CLI `scripts/bai-hinh-tuan.mjs`) quyết, không phải agent: 7 bài mỗi tuần, câu tối đa 120 ký tự, một rủi ro là chặn, trùng câu cũ hoặc trùng trong tuần là chặn, chuỗi TikTok cần đủ 3 bài và cách nhau 2 ngày.
- **Nội dung theo giai đoạn:** giai đoạn 1 chỉ trích quote từ clip đã có; từ Ngày 30 của kênh sang giai đoạn 2 (thêm kiến thức, đời sống, trend); giai đoạn 3 (bài từ bình luận người xem) **chỉ** khi chủ kênh bật `contentHinh.giaiDoan3`.
- Trạng thái bài hình là bảng riêng (`TRANG_THAI`), không lẫn với `STATUSES` của clip: chưa qua `Đang làm hình` thì không có đường nào tới bước đăng.
- Đăng bài hình Facebook tự động bằng `FACEBOOK_CREATE_PHOTO_POST` (`published=false` + `scheduled_publish_time`); gọi không rõ kết quả thì đọc lại `FACEBOOK_GET_SCHEDULED_POSTS`, **không bao giờ gọi lại**.
- Tab Sheet mới **`Bài hình`**; cấu hình mới `contentHinh` (`bat`, `gio` mặc định `08:00`, `gioTiktok`, `giaiDoan3`), chặn ngay lúc nạp nếu giờ bài hình trùng giờ Reel Facebook.
- Bảng việc thành **mười một việc**; `ti-setup` tạo chín tab và tám tác vụ định kỳ.
- Sửa một chú thích sai trong `tests/trend.test.mjs` (30/11/2026 là thứ Hai, không phải Chủ nhật).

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
