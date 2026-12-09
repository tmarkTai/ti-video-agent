# Ghi chú thay đổi

## 1.15.0 (2026-12-09)

- **Bộ cài công khai.** Không cần tài khoản GitHub hay lời mời: trợ lý lấy bộ cài bằng `git clone https://github.com/…`, không còn bước `gh auth login`. Câu lệnh mở đầu bỏ chữ "dùng gh". Tài liệu chuẩn bị bỏ mục GitHub.
- **Lời mời lớp hướng dẫn chuyên sâu** ở README, thư gửi người mới, hướng dẫn một trang và cuối buổi cài: liên hệ qua Zalo.
- Phép kiểm "repo không chứa thông tin riêng" không còn tự ghi chữ riêng trong file test: mẫu chung nằm trong test, chữ riêng của người bảo trì nằm ở `tests/rieng.local.json` (không vào repo). File test giờ cũng bị quét.
## 1.14.0 (2026-12-08)

Chủ kênh chốt 08/12/2026.

- **Dựng xong là duyệt.** Khoá `tu_dang_sau_dung` trống nay là `bật`. Bật thì clip có cờ 3, 5, 6, 7, 8 và cả mẫu đầu tiên tự duyệt, tự hẹn đăng; Điều phối ghi `Nhật ký` `anh_quyet` `Duyệt` kèm `nguon: tu_dang_sau_dung (…08/12/2026…)` (hằng `NGUON_TU_DUYET`). Dòng `tu_duyet` cũ vẫn được nhận.
- **Quy định cứng tự xử lý, không hỏi:** cờ 1, 2, 4, 9 (`CO_TU_XU_LY`) → cổng trả `tu_xu_ly`, Điều phối giao Dựng bỏ đoạn hình hay câu, Biên kịch viết lại chữ hoặc tự quyết từ nhạy cảm (`giu` khi không vi phạm luật nền tảng, `che` hay ghi âm khác khi vi phạm). Tự sửa 3 lần một ngày không xong mới hỏi. Chỉ còn hỏi chủ kênh khi thiếu nguyên liệu.
- **Không dùng khối che.** Dựng để `cat.json.covers` rỗng (`references/che.md` chỉ liệt kê rủi ro); `nap-cat --kiem` cảnh báo khi còn khối che; Kiểm duyệt coi `lop-che` còn trong `index.html` là lỗi kỹ thuật và chỉ cho đạt rủi ro khi đã cắt cảnh.
- **Thương hiệu được để lộ:** khoá mới `thuongHieuChoLo` trong `config.json` (mảng tên). Logo, biển hiệu, áo, màn hình của thương hiệu đó trên hình không còn là cờ 1 hay cờ 8 (chỉ ghi `log`). Chữ do kênh viết vẫn quét `bannedTerms` như cũ.
- **Việc giao chủ kênh luôn kèm lời đọc hay kịch bản:** `Yêu cầu` của dòng `Nguyên liệu` `Thu âm` có `LỜI ĐỌC:`, dòng `Quay` có `KỊCH BẢN QUAY:`; tin nhắc chép nguyên; `clip_ngan` kèm lời đọc sẵn.
- **Gói tự đăng TikTok** luôn chép nguyên khối giờ hẹn và caption, kể cả khi Facebook dừng và khi nhắc lại hằng ngày.
- **Clip lẻ tự đánh số:** clip không có dòng `Kế hoạch tháng` được thêm vào đầu vào `so-clip.mjs` theo ngày đăng để có Clip N và "Ngày N/90", không hỏi.
- Skill mới `ti-bao-cao` (`/ti-bao-cao`) và script `scripts/bao-cao.mjs`: báo cáo chỉ đọc bốn phần.
- Máy đang chạy: thêm `"thuongHieuChoLo": ["<tên>"]` vào `config.json` nếu muốn để lộ nhận diện nơi làm; chạy lại `install.sh` (hay tự link `skills/ti-bao-cao`).

## 1.13.0 (2026-12-04)

- **Tự đăng sau khi dựng** (chủ kênh chốt 04/12/2026). Khoá mới `tu_dang_sau_dung` ở tab `Cấu hình`, mặc định `tắt`, chỉ chủ kênh đổi. Bật thì clip chỉ có cờ nhẹ (cờ 6: clip quay tự do, clip phát sinh; cờ 7: chỗ nghe không rõ; cờ 8: Kiểm duyệt chưa chắc) không dừng chờ duyệt nữa: tự hẹn đăng đúng ngày giờ của kế hoạch rồi báo lại Clip N, giờ, link, caption, bìa.
- **Vẫn luôn dừng hỏi dù đã bật:** cờ 1, 2, 3, 4, 5, cờ 9 và mẫu đầu tiên của một kiểu.
- **Mời bật sau 10 clip duyệt dễ:** cổng đếm số clip chủ kênh Duyệt liền nhau ở bước duyệt clip (Sửa hay Bỏ thì đếm lại); đủ 10 thì hỏi chủ kênh có bật không, không bật thì hỏi lại sau 10 clip nữa.
- Cổng `scripts/tu-dang-sau-dung.mjs` (thư viện `scripts/lib/tu-dang-sau-dung.mjs`) quyết; `ti-dieu-phoi` ghi dòng `Nhật ký` `tu_duyet` để cửa đăng `review-gate` vẫn nhận đúng một bản ghi chấp nhận. Kênh chưa có khoá chạy y như cũ.
- Sheet đã có: thêm một dòng `tu_dang_sau_dung` | `tắt` vào tab `Cấu hình`.

## 1.12.0 (2026-12-02)

- **Hai hướng kênh nói rõ ngay từ đầu** (chủ kênh chốt 02/12/2026): thấy mặt và giấu mặt. Bộ cài **khuyên thấy mặt** vì đơn giản hơn (quay theo kế hoạch, phát sinh thì quay thêm, thả vào thư mục, trợ lý dựng và đăng); chủ kênh vẫn là người chọn.
- **Kênh giấu mặt có clip lộ diện.** Lúc cài, trợ lý hỏi ngày dự kiến lộ mặt và ghi `kenh.json.lo_dien_du_kien`. Cổng `scripts/lo-dien.mjs` (thư viện `scripts/lib/lo-dien.mjs`) quyết: tới tháng chứa ngày đó, kế hoạch có một clip lộ diện đúng ngày; chưa có ngày hoặc ngày đã qua thì hỏi chủ kênh, không tự đặt.
- Không vai nào tự đổi `giai_doan`: chủ kênh đổi ở tab `Cấu hình` và làm lại bước quy định công ty trước ngày lộ diện.
- README, trang tổng quan, thư gửi người mua và hướng dẫn một trang cùng nêu hai hướng này.
- **Kênh thấy mặt bỏ người que** (chủ kênh chốt 02/12/2026): khoá `kenh.json.nguoi_que` = `false`, cài đặt ghi khi chủ kênh chọn thấy mặt. `tao-bia` làm bìa không người que; `nap-cat` không tự thêm người que vẫy tay ở thẻ kết và từ chối `stickman[]`, cảnh có `figure`; Biên kịch thiếu hình thì xin quay thay vì viết cảnh người que. Kênh không có khoá này chạy y như cũ.

## 1.11.0 (2026-12-02)

- **Loại chuyện và mốc đi theo từng kênh** (chủ kênh chốt 02/12/2026: không phải kênh nào cũng giống kênh gốc). Trước đây bảy loại chuyện, ba mốc và các loại "tin vui" của kênh tư vấn viên viết cứng trong `ti-phan-canh` và `ti-bien-kich`, nên kênh mới nạp hồ sơ riêng mà kế hoạch vẫn xếp theo chuyện của người khác.
- Khoá mới `kenh.json.chien_luoc` = `{loai_chuyen: [{so, ten, vi_du?, tin_vui?}], moc: [...]}`. Cổng `scripts/chien-luoc.mjs` (thư viện `scripts/lib/chien-luoc.mjs`) quyết; skill không tự liệt kê. Khai sai thì lệnh thoát 1, không lặng lẽ quay về bộ mẫu.
- **Kênh đã cài không đổi gì:** chưa có `chien_luoc` thì cổng trả bộ mẫu tư vấn viên (bảy loại, ba mốc, tin vui 1, 4, 5) như trước.
- `ti-setup` bước 8: sau khi hồ sơ được duyệt, trợ lý đề xuất 3 đến 9 loại chuyện và các mốc từ chính lời chủ kênh, chủ kênh duyệt rồi mới ghi. Lệnh kiểm đầu vào có mục mới "Loại chuyện và mốc riêng của kênh" (không bắt buộc).
- Mô tả ở `docs/hop-dong-du-lieu.md`, mục "Loại chuyện và mốc của kênh".

## 1.10.0 (2026-12-02)

- **Cảnh báo thiếu nguồn 3 ngày** (chủ kênh chốt 02/12/2026): mỗi sáng, lượt 08:00 của `hang-ngay` mở đầu tin nguyên liệu bằng khối `[WARNING]` liệt kê mọi clip đã duyệt sẽ đăng trong 3 ngày tới (kể cả đã quá ngày) mà chưa có nguồn dựng hoặc còn dòng `Quay`/`Thu âm` chưa quyết. Mỗi clip một dòng dễ đọc: `Clip N · tiêu đề · đăng thứ, ngày · cần quay/thu gì`.
- Cổng `scripts/canh-bao-nguon.mjs` (thư viện `scripts/lib/canh-bao-nguon.mjs`) quyết, không phải agent; ngưỡng 3 ngày là hằng số `SO_NGAY_CANH_BAO`. Không có trạng thái "đã nhắc": nhắc lại mỗi sáng tới khi clip có nguồn hoặc chủ kênh chọn `Bỏ`/`Dùng luôn`.
- Tin gửi qua `scripts/notify.mjs` (Telegram), `Nhật ký` ghi `Việc` = `canh_bao_nguon`. Mô tả đầy đủ ở `docs/hop-dong-du-lieu.md`, mục "Cảnh báo thiếu nguồn".
- Ba chỗ trong `ti-bien-kich` và `ti-lam-hinh` còn gọi nhân vật bằng tên của kênh gốc: đổi sang tên lấy từ `kenh.json.ten_nhan_vat`. Thêm test chặn tên riêng của một kênh lọt vào skill, script, khuôn và tài liệu.

## 1.9.0 (2026-12-02)

- Thêm **hướng dẫn một trang** `docs/huong-dan.md`: chuẩn bị, cài đặt, dùng mỗi ngày, dùng cho hiệu quả, khi kẹt.
- Câu lệnh mở đầu cho người mới rút còn một câu ngắn; `BAT-DAU.md` cho cài công cụ chạy nền trong lúc hỏi, và hỏi theo danh sách của `kiem-dau-vao.mjs --cau-hoi`.
- Lệnh kiểm đầu vào thêm mục bài hình và kết nối Canva (không bắt buộc), thêm `--cau-hoi`.
- `ti-setup` thêm bước 12f Bài hình (tuỳ chọn); chi phí và danh sách chuẩn bị thêm Canva.
- Tài liệu không còn ghi cứng số tác vụ định kỳ và số vai.
- `ti-dang-bai`: tin nhờ chủ kênh hẹn TikTok thành **một khối mỗi clip** (số clip, tiêu đề, giờ TikTok kèm thứ, giờ Facebook đã hẹn, caption nguyên văn để chép); đối soát TikTok Studio sau khi chủ kênh tự hẹn; đọc lại Facebook có chờ khi video còn `processing`.
- `references/chrome.md` cập nhật theo lần chạy thật: chọn phút bằng JS (cột phút không có trong cây accessibility), chờ "Đã tải lên" rồi mới bấm, trang tự chuyển sang danh sách bài, ghi đè gói đăng cũ thành "đã hẹn, không đăng lại".
- **Sửa công cụ dựng và kiểm duyệt** (các mục dưới đây):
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

## 1.8.0 (2026-12-02)

- **Trần phút cho một lượt chạy** (chủ kênh chốt 02/12/2026): hạn mức Claude là của cả ngày, không của một lượt, nên một lượt chạy dài có thể ăn hết hạn mức rồi lượt sau và các phiên chăm sóc kênh không chạy được — mà không ai biết trước. Giờ hết trần thì Điều phối **không nhận clip mới** vào lượt đó.
- Cổng ngân sách (`scripts/lib/ngan-sach-luot.mjs`, CLI `scripts/ngan-sach-luot.mjs`) quyết, không phải agent: `hang-ngay` 90 phút, `soan-ke-hoach` và `tuan-content-hinh` 30, `bao-cao-tuan` và `quet-trend` 20, `khoa-ke-hoach` và `so-lieu-24h` 15, `nhac-duyet` 10, chế độ lạ 30. Thoát 3 là hết trần.
- **Hết trần không phải bỏ giữa:** clip đang dở làm xong khối hiện tại rồi đóng lượt (ghi Sheet, nhả khoá). Bỏ giữa để lại trạng thái lệch. Dòng chưa được giao giữ nguyên trạng thái, vào báo cáo "để lượt sau: hết trần phút".
- **Ngày 25 hai đồng hồ riêng:** lượt `hang-ngay` chạy thêm `khoa-ke-hoach` thì việc thêm có mốc bắt đầu và trần riêng, không ăn vào trần của lượt chính.
- **Cổng đo không được không làm dừng cả bộ:** thiếu hoặc hỏng thời điểm bắt đầu thì vẫn nhận việc, chỉ ghi lý do vào `Nhật ký`.
- Mỗi lượt để lại một dòng `Nhật ký` cuối: `Ghi chú` = `HEAD abc1234 · 73 phút · 4 clip`. Chủ kênh thấy ngay lượt nào đắt, và chỉnh trần được theo số thật chứ không theo cảm giác.
- **Lùi dữ liệu khi trợ lý ghi sai:** `docs/an-toan-may.md` có mục mới chỉ cách dùng lịch sử phiên bản của Google Sheet và của Drive. Bộ cài không tự chụp bản sao — Google đã giữ sẵn, viết thêm script là làm lại việc đã có.

## 1.7.0 (2026-12-01)

- **Chia sẻ clip lên Tin Facebook** (chủ kênh chốt 01/12/2026): mỗi tối, sau khi Reel của ngày đã lên sóng, `ti-dang-bai` chia sẻ chính Reel đó lên Tin của Trang. Tin dẫn người xem về clip, và Trang đủ nhiệm vụ tuần "Tạo 7 tin mới" mà không phải làm thêm nội dung.
- Cổng Tin (`scripts/lib/tin-facebook.mjs`, CLI `scripts/tin-facebook.mjs`) quyết, không phải agent: tuần nhiệm vụ Chủ nhật–thứ Bảy như Facebook hiển thị, 7 tin một tuần, tối đa 2 tin một ngày, một Reel cách 7 ngày mới được lên Tin lại, chia đều theo số ngày còn lại thay vì dồn cuối tuần.
- **Facebook không có API cho việc này** (chỉ có Tin ảnh, không chia sẻ được Reel lên Tin, không hẹn giờ Tin được), nên chạy qua Claude in Chrome ở lượt 20h của `hang-ngay`.
- **Chế độ Trang là chặn cứng:** ở chế độ cá nhân, "Tin của bạn" đăng lên trang riêng của chủ kênh và lộ danh tính. Kiểm chế độ trước khi bấm, xong thì trả trình duyệt về chế độ cá nhân. Kết quả kiểm chứng bằng Bảng điều khiển, không tin một mình màn hình chia sẻ.
- Cột mới **`Tin Facebook`** ở cuối tab `Tiến độ` (không dịch cột chủ kênh đang dùng); cấu hình mới `contentHinh.tinFacebook` (mặc định bật).
- Bảng việc thành **mười hai việc**.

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
