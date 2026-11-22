# Đội agent video

Bộ công cụ chạy trong Claude Code trên máy Mac: biến clip quay bằng điện thoại thành clip dọc hoàn chỉnh (giọng sạch, cắt khoảng lặng, phụ đề, tiêu đề, ảnh bìa, người que che mặt hoặc kể chuyện khi chỉ có giọng), tự hẹn giờ đăng lên fanpage Facebook, và chuẩn bị sẵn gói đăng để bạn tự hẹn giờ trên TikTok, theo kế hoạch tháng bạn duyệt trên Google Sheet.

Bạn chỉ làm bốn việc: duyệt kế hoạch tháng, quay và thu đúng những thứ còn thiếu rồi thả vào thư mục `Video thô`, hẹn giờ từng clip trên TikTok Studio từ gói đăng agent chuẩn bị (vài phút mỗi clip), và trả lời khi agent dừng lại hỏi. Mỗi dòng đang chờ ở tab `Tiến độ` có cột `Câu hỏi` (một câu) và `Chờ vì` (lý do dừng); bạn trả lời bằng `Duyệt`, `Sửa` hoặc `Bỏ` ở cột `Anh quyết`, kèm `Ghi chú của anh` nếu cần. Câu hỏi luôn nói rõ mỗi lựa chọn nghĩa là gì. Agent làm theo câu trả lời xong thì xoá ô `Anh quyết` (câu trả lời vẫn được lưu ở tab `Nhật ký`), nên lần sau dòng đó hỏi lại thì ô đã trống. Câu hỏi không gắn với clip nào (một file thuộc câu chuyện nào…) nằm ở tab `Nguyên liệu`, dòng có `Mã` = `hoi`. Các cột và trạng thái có chữ "anh" (`Chờ anh`, `Anh quyết`, `Ghi chú của anh`) là tên cố định của bảng và luôn chỉ chủ kênh, tức là bạn. Phần còn lại đội agent tự làm.

**Danh mục nguyên liệu (tab `Nguyên liệu`).** Kế hoạch tháng đi từ một đường dây truyện có chủ đích, không ghép từ clip sẵn có. Mỗi clip liệt kê mọi thứ nó cần (cảnh quay, lời thu), thứ nào đã có, thứ nào thiếu, kèm hướng dẫn làm bằng điện thoại trong vài phút và hạn theo vài buổi quay/thu ngắn. Lời thu là câu gợi để bạn kể bằng lời mình, không phải bài để đọc. File bạn gửi được đo (nghe rõ, không vỡ tiếng, không quá ồn, đủ sáng, đủ dài, quay dọc); chưa đạt thì agent xin làm lại, và chỉ dùng nguyên khi bạn chọn `Dùng luôn` ở cột `Anh quyết` của tab đó (hoặc `Bỏ` để agent sửa kế hoạch). Clip chỉ được dựng khi đủ nguyên liệu; mỗi sáng có một tin nhắc gom mọi thứ sắp tới hạn hay đã quá hạn.

## Cần có

- Máy Mac (Apple Silicon), còn trống khoảng 10 GB.
- Claude Code (app Claude trên máy).
- Bảng tài khoản và quyền dưới đây.
- Hai bài nhạc không lời bạn có quyền dùng (một bài êm, một bài sáng) làm nhạc nền.

| Cần có | Để làm gì |
|---|---|
| Tài khoản Composio, thêm vào Claude Code làm connector, kết nối Facebook có quyền trên fanpage (bạn là quản trị viên trang) | Hẹn giờ Reels trên fanpage |
| Connector Google Drive và Google Sheets của Claude | Sheet "Kế hoạch video" |
| Tài khoản TikTok, mở được TikTok Studio | Bạn tự hẹn giờ TikTok từ gói đăng |
| Skill HyperFrames (`install.sh` nhắc lệnh cài nếu thiếu) | Dựng clip |
| Google Chrome | Dựng clip, chụp ảnh bìa |
| Google Drive cho máy tính, đã đồng bộ | Clip từ điện thoại về máy |
| Một bot Telegram (tạo miễn phí qua @BotFather) | Nhận thông báo |

## Cài trong 3 bước

1. Tải bộ này về máy, mở Terminal ở thư mục vừa tải, chạy:
   ```bash
   bash install.sh --install
   ```
   Lệnh này cài công cụ bằng Homebrew, chạy `npm ci`, kiểm Chrome và skill HyperFrames, tải model chép lời khoảng 1,6 GB và tạo `~/VideoAgent/config.json`. Thiếu Homebrew hay Chrome thì nó chỉ chỗ tải; thiếu skill HyperFrames thì nó in lệnh cài. Chạy lại `bash install.sh` (không cờ) tới khi thấy "Xong" và mã thoát 0.
2. Mở Claude Code, gõ: `chạy ti-setup`. Agent đọc bảng tài khoản ở trên với bạn, rồi hỏi từng câu một: thư mục Google Drive trên máy, tên kênh, giờ đăng, từ cấm; tạo Google Sheet; kết nối Facebook, chọn cách đăng TikTok, Telegram (bạn tự lưu token bot vào một file, agent gửi tin thử bằng `node scripts/notify.mjs`); phỏng vấn để lập hồ sơ nhân vật; hỏi tên kênh, lời kêu gọi và màu để ghi `kenh.json`; cho bạn xem thử khuôn dựng và duyệt bảng phong cách.
3. Thả một clip thử vào `Video thô`. Agent tạo một dòng kế hoạch luồng 2 cho clip đó; bạn ghi `Duyệt` ở cột `Duyệt` của tab `Kế hoạch tháng`, và agent dựng tới bản cuối đã kiểm. Cuối cùng agent soạn kế hoạch tháng đầu nếu bạn muốn và tạo năm lịch tự chạy.

**TikTok: mặc định bạn tự hẹn giờ** (`tiktokMode` = `thu_cong` trong `config.json`), vì Điều khoản của TikTok cấm tự động hoá tài khoản bằng script. Với mỗi clip, agent để trong thư mục `Xuất ra` của clip: `clip.mp4`, `cover.jpg`, `caption.txt`, `dang-tiktok.txt` (giờ hẹn và từng bước bấm, kể cả khi nào bật nhãn AI hay công khai nội dung thương mại) và `xem-nhanh.mp4`, rồi hỏi bạn qua Sheet và Telegram "đã hẹn giờ clip này trên TikTok chưa?". Facebook vẫn tự hẹn giờ đúng giờ của nó, không chờ câu trả lời đó.

Cách thứ hai, `tiktokMode` = `chrome` ("nhẹ thì Chrome, nặng thì tay"): clip có `clip.mp4` từ 10 MB trở xuống (`chromeUploadMaxBytes`) thì agent tự hẹn giờ trên TikTok Studio web bằng Claude in Chrome trong Chrome của bạn; clip nặng hơn thì bạn đăng tay như trên, câu hỏi trên Sheet ghi rõ clip nào. Clip không bao giờ bị nén cho nhẹ. Đây cũng là thao tác tự động trên tài khoản TikTok, bạn tự chịu rủi ro.

Cách thứ ba, `tiktokMode` = `trinh_duyet`: `scripts/tiktok-upload.mjs` điều khiển một cửa sổ Chrome riêng (hồ sơ `~/VideoAgent/browser-profile`) để tự hẹn giờ TikTok. **Cách này tự động hoá tài khoản TikTok bằng script, trái Điều khoản của TikTok; tài khoản có thể bị hạn chế, và bạn tự chịu rủi ro.** Chỉ bật khi bạn tự chọn. Khi đó bạn đăng nhập một lần bằng `node scripts/tiktok-login.mjs`; agent không bao giờ gõ mật khẩu.

Giờ đăng mặc định: TikTok 20:00, Facebook hôm sau 12:00 (`postTimeTiktok`, `postTimeFacebook`, `fbDelayDays`; trên Sheet là `gio_dang_tiktok`, `gio_dang_facebook`). Đây là giờ khởi đầu để thử; báo cáo tuần đề xuất đổi khi số liệu cho thấy cần.

## Xem thử khuôn dựng

Khuôn ở `template/` chạy được ngay với media giả (cần Node và ffmpeg):

```bash
cd template && node tools/tao-media-mau.mjs && node tools/nap-cat.mjs && node tools/nap-phu-de.mjs data/phu-de-mau.json && npx --yes hyperframes@0.9.77 lint
npx --yes hyperframes@0.9.77 preview
```

Tên kênh, nhãn tập, lời kêu gọi, dòng phụ thẻ kết và màu (`mau_nhan`, `mau_chu`, `mau_nen`) của bạn nằm ở `<docsDir>/kenh.json`; mỗi clip được chép đè file này vào `data/kenh.json`. Muốn đổi sâu hơn (phông, dáng người que) thì chép khuôn sang `<docsDir>/template/` và sửa bản chép. Chi tiết các nút chỉnh: `template/README.md`.

## Ba giai đoạn và mẫu duyệt

Mỗi giai đoạn kết thúc bằng một mẫu để bạn duyệt. Chưa duyệt thì không sang giai đoạn sau.

| Giai đoạn | Làm gì | Mẫu bạn duyệt |
|---|---|---|
| 1. Cài đặt | Công cụ, kết nối, hồ sơ nhân vật, bảng phong cách | Một clip thử dựng trọn quy trình, mở sửa được trong HyperFrames Studio |
| 2. Kế hoạch | Kế hoạch tháng đầu trên Sheet, đăng thử có bạn theo dõi (TikTok: bạn làm theo `dang-tiktok.txt` lần đầu cùng agent) | Bảng kế hoạch tháng và một bài đăng thử trên mỗi kênh |
| 3. Tự chạy | Bật tự đăng (`tu_dang`), lịch chạy tự động đã tạo lúc cài | Báo cáo tuần đầu tiên: đã đăng gì, dừng ở đâu, vì sao |

## Bảy vai

| Vai (skill) | Việc |
|---|---|
| Cài đặt (`ti-setup`) | Cài lần đầu, kết nối các tài khoản, lập hồ sơ nhân vật và bảng phong cách |
| Điều phối (`ti-dieu-phoi`) | Đọc Sheet, nhập clip thô, giao việc cho các vai khác chạy song song, ghi nhật ký, gửi thông báo |
| Biên kịch (`ti-bien-kich`) | Kế hoạch tháng, kịch bản, tiêu đề, caption, hashtag |
| Phân cảnh (`ti-phan-canh`) | Xem và nghe clip thô, gom thành câu chuyện, ghép với dòng kế hoạch |
| Dựng (`ti-dung`) | Dựng clip bằng HyperFrames: cắt, phụ đề, tiêu đề, che vùng nhạy cảm, người que |
| Kiểm duyệt (`ti-kiem-duyet`) | Rà 8 cờ rủi ro và thông số kỹ thuật trên bản nháp, rồi kiểm lại bản cuối được đăng |
| Đăng bài (`ti-dang-bai`) | Chuẩn bị gói đăng TikTok cho bạn, hẹn giờ Reels trên fanpage Facebook (Composio) |

## Lịch tự chạy

| Khi nào | Việc |
|---|---|
| Mỗi ngày 08:00 và 20:00 | Quét clip mới và Sheet, chạy các bước đang chờ |
| Ngày 20 | Soạn kế hoạch tháng sau, mời bạn duyệt |
| Ngày 23, 24 | Nhắc nếu bạn chưa duyệt |
| Ngày 25 | Khoá kế hoạch đã duyệt. Chưa duyệt thì tháng sau không tự chạy |
| Chủ nhật 20:00 | Báo cáo tuần: đã đăng gì, câu hỏi còn mở, nguyên liệu còn thiếu, clip cần ghi số ở tab `Số liệu`, và từ clip thứ 15 một đề xuất thay đổi (bạn quyết) |

Các việc ngày 20, 23, 24, 25 chạy lúc 09:00. Lịch chạy bằng tác vụ định kỳ của app Claude, nên chỉ chạy khi máy bật và app đang mở. Lỡ lần nào thì lần sau làm bù; hai lần chạy không bao giờ chồng nhau (có khoá). Mỗi câu hỏi mới được ghi vào Sheet (cột `Câu hỏi`, tab `Nhật ký`) trước, rồi gửi Telegram bằng `scripts/notify.mjs`, chạy được cả khi không có ai ở máy. Gửi không được thì Sheet vẫn có, báo cáo tuần nhắc lại.

## Đồ đạc nằm ở đâu

| Thứ | Chỗ |
|---|---|
| Clip bạn thả vào | `<thư mục media>/Video thô/` trên Google Drive |
| Clip mẫu để học phong cách | `<thư mục media>/Video mẫu/` |
| Gói đăng: clip cuối, caption, ảnh bìa, hướng dẫn hẹn giờ TikTok (`dang-tiktok.txt`), bản xem nhanh trên điện thoại (`xem-nhanh.mp4`) | `<thư mục media>/Xuất ra/<ngày>_<mã>_<tên>/` |
| Hồ sơ nhân vật, bảng phong cách, nhận diện kênh (`kenh.json`), nhạc nền (`nhac/`), ảnh mặt để nhận diện (`mat-chu-kenh/`, tuỳ chọn), khuôn dựng riêng (`template/`, tuỳ chọn) | Thư mục tài liệu riêng của bạn (`docsDir`) |
| Kế hoạch, tiến độ, nguyên liệu, nhật ký, số liệu từng clip | Google Sheet "Kế hoạch video" |
| Cấu hình máy | `~/VideoAgent/config.json` (không nằm trong bộ cài) |
| File làm việc tạm | `~/VideoAgent/work/` (ngoài Drive; tự dọn sau khi đăng 14 ngày) |

Bộ cài không chứa thông tin riêng của bạn. Mọi thứ riêng nằm ở `config.json`, Sheet và thư mục tài liệu của bạn.

## Cố ý không tự động

- **Duyệt kế hoạch tháng và clip có cờ:** luôn do bạn quyết. Duyệt kế hoạch là lời cho phép đăng các clip trong kế hoạch đó.
- **Mẫu trước, hàng loạt sau:** mỗi kiểu mới (phong cách, clip đầu tiên, bìa đầu tiên của mỗi kiểu, cách cắt lời, clip đầu chỉ có giọng với người que) được làm một mẫu và dừng chờ bạn duyệt; các clip cùng kiểu chờ tới khi mẫu được duyệt.
- **Đăng TikTok:** mặc định bạn tự hẹn giờ từ gói đăng (xem trên).
- **Đổi giờ, đổi khuôn theo số liệu:** agent chỉ đề xuất trong báo cáo tuần, mỗi tuần một thay đổi; bạn quyết.
- **Đăng nhập, mật khẩu, mã xác minh:** agent không bao giờ nhập. Gặp trang đăng nhập thì dừng và báo bạn.
- **Nhạc nền:** chỉ dùng hai bài của bạn trong `<docsDir>/nhac/`, chèn nhỏ dưới lời lúc dựng. Agent không tự tìm hay tạo nhạc.
- **Giọng AI:** agent không tạo giọng AI. Chỉ dùng khi bạn tự đưa file giọng, clip đó luôn chờ bạn duyệt, và được gắn nhãn nội dung AI khi đăng.
- **Xoá clip gốc:** không bao giờ. Agent chỉ xếp clip trong `Video thô` vào thư mục câu chuyện.
- **Đăng dồn:** mỗi lần chạy tối đa 3 clip mỗi nền tảng.
- **Đăng lại khi không chắc:** lần tải nào đã bấm xác nhận mà không rõ kết quả thì không bao giờ tự đăng lại; agent hỏi bạn kiểm tay trên TikTok Studio hoặc Meta Business Suite.

Ghi chú kỹ thuật: không cần FFmpeg bản có bộ lọc vẽ chữ (`drawtext`), vì mọi chữ và phụ đề do HyperFrames vẽ. FFmpeg của Homebrew là đủ.

## Khi có trục trặc

| Hiện tượng | Cách xử lý |
|---|---|
| `install.sh` báo thiếu công cụ | Chạy đúng dòng `brew install …` nó in ra, rồi chạy lại `bash install.sh` |
| Clip đã thả mà agent không thấy | Chờ Google Drive tải xong (file còn 0 byte hoặc đang đồng bộ sẽ được thử lại lần sau). Kiểm tra clip nằm đúng trong `Video thô` |
| Không nhận được tin Telegram | Xem `reason` trong tab `Nhật ký` (`chua_cau_hinh`, `khong_doc_duoc_token`, `http_401`…). Chạy lại `ti-setup` bước Telegram, hoặc thử `node scripts/notify.mjs --text "thử"` |
| Hỏi "đã hẹn giờ clip này trên TikTok chưa?" | Mở `dang-tiktok.txt` trong thư mục `Xuất ra` của clip, làm theo, rồi ghi `Duyệt` ở `Anh quyết` (dán link vào `Ghi chú của anh` nếu có). Chưa kịp: `Sửa` (agent nhắc lại mỗi ngày). Không đăng TikTok clip này: `Bỏ` |
| Báo "cần đăng nhập TikTok" (chỉ chế độ `trinh_duyet`) | Trong thư mục bộ cài chạy `node scripts/tiktok-login.mjs`, tự đăng nhập, đóng cửa sổ, rồi ghi `Duyệt` ở `Anh quyết` |
| Báo "dừng vì trang đăng nhập" Facebook | Kết nối lại Facebook trong Composio, rồi gõ `chạy ti-dieu-phoi` |
| Clip đứng ở `Chờ anh` | Đọc cột `Câu hỏi`, ghi `Duyệt`/`Sửa`/`Bỏ` ở cột `Anh quyết`. Ô còn chữ của lần trước thì xoá ô đó, chờ một lần chạy, rồi trả lời lại |
| Tháng mới không chạy gì | Kế hoạch tháng chưa được khoá vì còn dòng chưa duyệt. Điền cột `Duyệt` cho mọi dòng, rồi nhắn agent khoá kế hoạch |
