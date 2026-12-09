# Đội trợ lý xây kênh video

Bộ công cụ chạy trong app Claude trên máy Mac, giúp một người bận rộn xây kênh TikTok và fanpage Facebook từ clip quay bằng điện thoại. Hai phần, xem chung trên một dashboard:

- **Dựng và đăng clip:** từ ý tưởng kênh của bạn, trợ lý soạn kế hoạch tháng, nhận clip thô, dựng thành clip dọc hoàn chỉnh (giọng sạch, cắt khoảng lặng, phụ đề, tiêu đề, ảnh bìa, người que che mặt hoặc kể chuyện khi chỉ có giọng), kiểm duyệt, hẹn giờ lên fanpage và chuẩn bị gói đăng TikTok.
- **Chăm sóc kênh:** mỗi ngày hai phiên, trợ lý đọc trang quản trị, tìm clip cùng ngách, soạn comment nháp để bạn duyệt, đăng comment đã duyệt.

Bạn chỉ làm: đưa ý tưởng kênh, bấm cho phép những gì cần, duyệt kế hoạch và các mẫu, quay theo danh sách, và khoảng 20 phút mỗi ngày.

## Nếu bạn là Claude

Được đưa link repo này và nhờ dẫn một người mới: đọc [BAT-DAU.md](BAT-DAU.md) và làm đúng thứ tự trong đó. Không tự điền con số nào tài liệu không ghi.

Nếu bạn là người mới: mở app Claude trên máy Mac, vào mục Code, dán link repo này kèm câu dưới đây. Bộ cài này công khai và miễn phí, không cần tài khoản GitHub. Các việc cần làm trước ở [docs/gui-nguoi-mua.md](docs/gui-nguoi-mua.md).

```text
Cài giúp tôi bộ này: lấy repo ở link trên về ~/VideoAgent/repo, đọc BAT-DAU.md trong đó rồi làm hết phần còn lại, hỏi tôi mỗi lần một câu.
```

> **Muốn học lớp hướng dẫn sử dụng chuyên sâu: liên hệ anh Tài qua Zalo 0948117755.** Bộ cài dùng tự do; lớp dành cho người muốn được kèm cài đặt và khai thác hết các chức năng.

## Mười hai việc bộ này làm

| # | Việc | Trợ lý (skill) làm | Bạn làm |
|---|---|---|---|
| 1 | Lên ý tưởng | `ti-setup` hỏi để bạn kể ra câu chuyện và ý tưởng kênh; `ti-bien-kich` dựng đường dây truyện cho cả tháng | Kể, rồi duyệt |
| 2 | Tạo khuôn và cách dựng | `ti-setup` lập bảng phong cách, màu, chữ, bìa, người que từ gu của bạn và clip bạn thích | Chọn và duyệt một lần |
| 3 | Viết kịch bản | `ti-bien-kich` viết kế hoạch tháng, kịch bản, câu mở, caption, danh sách cảnh cần quay | Duyệt kế hoạch |
| 4 | Clip mẫu khi chưa có clip thô | `ti-setup` cho xem khuôn chạy với hình giả, rồi dựng một clip thật từ một đoạn ghi âm của bạn, hình là người que | Thu 30 đến 60 giây giọng bằng điện thoại |
| 5 | Nhận clip thô, dựng lại theo khuôn chung | `ti-phan-canh` chép lời và xếp cảnh; `ti-dung` cắt, làm sạch giọng, phụ đề, tiêu đề, che vùng nhạy cảm | Quay và thả clip vào thư mục |
| 6 | Sản xuất clip cuối | `ti-kiem-duyet` rà bản nháp và bản cuối; ra `clip.mp4`, ảnh bìa, caption | Trả lời khi clip bị dừng hỏi |
| 7 | Đăng lên hai kênh | `ti-dang-bai` tự hẹn giờ Reels lên fanpage; TikTok theo cách bạn chọn lúc cài: bạn tự hẹn từ gói đăng, hoặc trợ lý tự hẹn qua Chrome | Chọn cách đăng TikTok |
| 8 | Làm nhiệm vụ trên hai kênh | `ti-tuong-tac` mỗi ngày đọc nhiệm vụ ở TikTok Studio và kế hoạch tuần của fanpage, báo còn thiếu gì và hạn nào, soạn sẵn nội dung cho nhiệm vụ cần đăng | Duyệt nội dung soạn sẵn; tự làm việc cần xác minh, điều khoản hay tiền |
| 9 | Tương tác xây kênh như người thật | `ti-tuong-tac` dùng Chrome của bạn: xem clip cùng ngách, soạn comment theo giọng bạn đã duyệt, đăng comment đã duyệt, soạn câu trả lời bình luận | Duyệt comment, tự bấm like |
| 10 | Bắt trend mà không mất chất kênh | `ti-trend` ba ngày một lần quét hashtag đang nổi, chấm điểm bằng cổng trong máy (ngách, độ nóng đếm được, quay được bằng điện thoại), chỉ trend thật mạnh mới thành clip lẻ kèm lệnh quay | Quay clip trend trước hạn, hoặc bỏ qua |
| 11 | Đăng thêm bài hình mỗi ngày | `ti-content-hinh` mỗi tuần trình bảy bài hình để bạn duyệt một lần (giai đoạn đầu trích quote từ clip đã có, sau mới thêm chủ đề riêng), `ti-lam-hinh` lắp hình từ bộ icon + khuôn Canva theo đúng nhận diện, rồi hẹn giờ Facebook; bài nào liên quan nhau thì gom thành chuỗi ảnh TikTok | Duyệt bảy bài một lần mỗi tuần |
| 12 | Chia sẻ clip lên Tin để đủ nhiệm vụ tuần | Mỗi tối `ti-dang-bai` chia sẻ Reel vừa lên sóng lên Tin của Trang qua Chrome, cổng `scripts/tin-facebook.mjs` quyết hôm nay chia sẻ clip nào (7 tin một tuần, tối đa 2 tin một ngày); Tin dẫn người xem về chính clip | Không |

Trước khi lên kế hoạch, trợ lý chạy một lệnh kiểm đầu vào (`scripts/kiem-dau-vao.mjs`) soát hết những gì bạn cần khai: tên kênh, lộ mặt hay chưa, câu chuyện, quy định công ty, từ cấm, nhạc, nơi đăng, các kết nối và bộ skill lấy từ nơi khác. Còn thiếu mục nào thì nó hỏi bạn đúng mục đó, và chưa soạn kế hoạch tháng.

Tên kênh do bạn tự đặt lúc cài, cùng tên nhân vật, lời kêu gọi và màu của kênh. Chữ `ti-` ở đầu tên các skill và tác vụ chỉ là tên của bộ công cụ, không xuất hiện trong clip hay trên kênh của bạn; tên trong khuôn mẫu là tên hư cấu để xem thử.

Lộ mặt hay không là bạn chọn, theo ý tưởng kênh của bạn. Chọn chưa lộ mặt thì trợ lý che mặt bạn trong mọi cảnh và dùng người que; chọn lộ mặt thì không che. Đổi lúc nào cũng được.

**Hai hướng, bạn chọn một:**

- **Thấy mặt** (bộ này khuyên chọn thấy mặt): đơn giản nhất. Bạn quay theo kế hoạch, có gì phát sinh thì quay thêm rồi thả vào thư mục; trợ lý dựng và đăng. Không phải che gì. Thấy mặt thì clip, bìa và bài hình không dùng người que.
- **Giấu mặt**: trợ lý che mặt bạn trong mọi cảnh và dùng người que. Bạn hẹn một ngày dự kiến lộ mặt; tới tháng đó kế hoạch có một clip lộ diện, và từ đó kênh chạy như hướng thấy mặt.

Về việc 7: TikTok cấm tự động hoá tài khoản bằng script, nên để trợ lý tự hẹn giờ TikTok là bạn tự chọn và tự chịu rủi ro; mặc định là bạn hẹn tay, vài phút mỗi clip. Về việc 9: trợ lý không bấm like hay follow, vì thao tác đó do máy bấm bị nền tảng loại.

## Hệ thống có gì

| Phần | Trợ lý làm | Bạn làm |
|---|---|---|
| Dựng và đăng clip | Kế hoạch tháng, kịch bản, danh sách cảnh, dựng, kiểm duyệt, hẹn giờ Facebook, gói đăng TikTok | Duyệt kế hoạch, quay và thu, hẹn giờ TikTok từ gói đăng, trả lời khi được hỏi |
| Chăm sóc kênh | Đọc trang quản trị, tìm clip cùng ngách, soạn comment, đăng comment đã duyệt | Duyệt comment, tự bấm like |
| Dashboard chung | Ghi mọi việc đã làm và việc đang chờ bạn | Mở xem, bấm duyệt |

Hướng dẫn một trang, từ chuẩn bị tới dùng mỗi ngày: [docs/huong-dan.md](docs/huong-dan.md). Chi tiết: [Tổng quan và chi phí](docs/tong-quan-va-chi-phi.md). Câu chuyện nào cũng làm được kênh: lúc cài, trợ lý hỏi để bạn kể ra chuyện của mình, và nhận cả bài viết hay ghi âm bạn có sẵn. Bộ này không thay quy định của công ty bạn và không cam kết lượt xem; các luật nội dung dựa trên gì ghi ở [Cơ sở của các luật nội dung](docs/co-so-noi-dung.md).

## Chi phí

Giá kiểm ngày 22/11/2026. **Bắt buộc: 100 USD/tháng (khoảng 2.600.000 đ), là tiền gói Claude; không có khoản một lần.** Các dịch vụ còn lại dùng gói miễn phí. Chưa gồm giá mua bộ cài và máy Mac. Bảng từng khoản, link chính thức và các mục tuỳ chọn: [Tổng quan và chi phí](docs/tong-quan-va-chi-phi.md); số liệu gốc ở [docs/chi-phi.json](docs/chi-phi.json).

## Các giai đoạn

Mỗi giai đoạn kết thúc bằng một mẫu để bạn duyệt. Chưa duyệt thì không sang giai đoạn sau.

| Giai đoạn | Làm gì | Bao lâu | Mẫu bạn duyệt |
|---|---|---|---|
| 0. Chuẩn bị | Mua Claude, đăng ký tài khoản, cài vài app | 30 đến 60 phút | Đủ danh sách chuẩn bị |
| 1. Cài đặt | Công cụ, kết nối, hồ sơ nhân vật, bảng phong cách, dashboard, lịch tự chạy, hai phiên chăm sóc kênh (chỉ soạn nháp, chưa có gì tự đăng) | 3 đến 4 giờ liền | Một clip thử dựng trọn quy trình |
| 2. Kế hoạch | Kế hoạch tháng đầu, đăng thử có trợ lý đi cùng | 1 đến 2 giờ | Bảng kế hoạch tháng và một bài đăng thử mỗi kênh |
| 3. Tự chạy | Bật tự đăng clip | khoảng 20 phút mỗi ngày | Báo cáo tuần đầu tiên |

## Chuẩn bị

Máy Mac chip Apple còn trống 10 GB, điện thoại quay dọc, hai bài nhạc nền có quyền dùng, ý tưởng kênh, danh sách điều công ty bạn cấm nói. Tài khoản: Claude gói Max, Google, TikTok, fanpage Facebook, Composio, Telegram. App tự cài trước: Claude, Google Chrome kèm tiện ích Claude in Chrome, Google Drive cho máy tính, Homebrew. Một bộ skill ngoài cần cài thêm là HyperFrames (`npx skills add heygen-com/hyperframes --all`, `install.sh` kiểm và nhắc); không cần repo hay plugin nào khác. Các công cụ còn lại do `install.sh --install` cài.

Danh sách đầy đủ kèm link và từng bước của buổi cài: [Chuẩn bị và cài đặt](docs/chuan-bi-va-cai-dat.md).

## Mỗi ngày bạn làm gì

Sáng 5 phút và chiều 5 phút duyệt comment và like ở phần Chăm sóc kênh; tối 10 phút trả lời câu hỏi, hẹn giờ TikTok và thả clip mới ở phần Dựng và đăng. Mỗi tuần 1 đến 2 buổi quay. Ngày 20 đến 25 duyệt kế hoạch tháng sau. Bảng giờ: [Lịch hằng ngày](docs/lich-hang-ngay.md). Nên có bốn phiên chat, mỗi phiên một việc: [Các phiên làm việc](docs/cac-phien-lam-viec.md).

## Treo máy

Lịch chỉ chạy khi máy thức và app Claude mở: cắm sạc, tắt tự ngủ, mở sẵn Chrome đã đăng nhập, và cho mỗi tác vụ định kỳ chạy thử một lần để cấp quyền trước. Lỡ lần nào thì lần sau làm bù; clip đã hẹn giờ vẫn lên dù máy tắt. Cách làm: [Treo máy](docs/treo-may.md).

## An toàn cho máy

Bộ cài chỉ ghi vào `~/VideoAgent`, tạo liên kết trong `~/.claude/skills`, và cài vài công cụ Homebrew khi bạn cho phép; không sửa cài đặt hệ thống. Bộ cài không dùng quyền quản trị; riêng Homebrew, nếu máy chưa có, bạn tự cài và nó hỏi mật khẩu máy một lần. Trợ lý không bao giờ nhập mật khẩu, không xoá clip gốc, không tự like hay follow, không đăng thứ bạn chưa duyệt. Gỡ bằng `bash uninstall.sh`. Chi tiết: [An toàn cho máy](docs/an-toan-may.md).

## Cách bạn và trợ lý trao đổi

Mỗi dòng đang chờ ở tab `Tiến độ` của Google Sheet có cột `Câu hỏi` (một câu) và `Chờ vì` (lý do dừng); bạn trả lời bằng `Duyệt`, `Sửa` hoặc `Bỏ` ở cột `Anh quyết`, kèm `Ghi chú của anh` nếu cần. Câu hỏi luôn nói rõ mỗi lựa chọn nghĩa là gì. Trợ lý làm theo xong thì xoá ô `Anh quyết` (câu trả lời vẫn lưu ở tab `Nhật ký`). Câu hỏi không gắn với clip nào nằm ở tab `Nguyên liệu`, dòng có `Mã` = `hoi`. Các cột và trạng thái có chữ "anh" (`Chờ anh`, `Anh quyết`, `Ghi chú của anh`) là tên cố định của bảng và luôn chỉ chủ kênh, tức là bạn. Dashboard chung hiện lại đúng các câu hỏi này.

**Danh mục nguyên liệu (tab `Nguyên liệu`).** Kế hoạch tháng đi từ một đường dây truyện có chủ đích, không ghép từ clip sẵn có. Mỗi clip liệt kê mọi thứ nó cần (cảnh quay, lời thu), thứ nào đã có, thứ nào thiếu, kèm hướng dẫn làm bằng điện thoại trong vài phút và hạn theo vài buổi quay/thu ngắn. Lời thu là câu gợi để bạn kể bằng lời mình, không phải bài để đọc. File bạn gửi được đo (nghe rõ, không vỡ tiếng, không quá ồn, đủ sáng, đủ dài, quay dọc); chưa đạt thì agent xin làm lại, và chỉ dùng nguyên khi bạn chọn `Dùng luôn` ở cột `Anh quyết` của tab đó (hoặc `Bỏ` để agent sửa kế hoạch). Clip chỉ được dựng khi đủ nguyên liệu; mỗi sáng có một tin nhắc gom mọi thứ sắp tới hạn hay đã quá hạn.

## TikTok: ai hẹn giờ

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

## Các vai (mỗi vai một skill)

| Vai (skill) | Việc |
|---|---|
| Cài đặt (`ti-setup`) | Cài lần đầu, kết nối các tài khoản, lập hồ sơ nhân vật và bảng phong cách |
| Điều phối (`ti-dieu-phoi`) | Đọc Sheet, nhập clip thô, giao việc cho các vai khác chạy song song, ghi nhật ký, gửi thông báo |
| Biên kịch (`ti-bien-kich`) | Kế hoạch tháng, kịch bản, tiêu đề, caption, hashtag |
| Phân cảnh (`ti-phan-canh`) | Xem và nghe clip thô, gom thành câu chuyện, ghép với dòng kế hoạch |
| Dựng (`ti-dung`) | Dựng clip bằng HyperFrames: cắt, phụ đề, tiêu đề, người que; rủi ro nhìn thấy thì để nguyên hoặc cắt cảnh, không dùng khối che |
| Kiểm duyệt (`ti-kiem-duyet`) | Rà 8 cờ rủi ro và thông số kỹ thuật trên bản nháp, rồi kiểm lại bản cuối được đăng |
| Tương tác (`ti-tuong-tac`) | Hai phiên chăm sóc kênh mỗi ngày: đọc trang quản trị, tìm clip cùng ngách, soạn comment chờ duyệt, đăng comment đã duyệt |
| Quét trend (`ti-trend`) | Ba ngày một lần: đọc hashtag và chủ đề đang nổi trên TikTok, Facebook, Instagram, đối chiếu số liệu kênh mình, chấm qua cổng trend trong máy; trend thật mạnh thì thêm một clip lẻ và mở lệnh quay |
| Content hình (`ti-content-hinh`, `ti-lam-hinh`) | Mỗi tuần một lần: hỏi bạn mở tuần sau, soạn bảy bài hình qua cổng trong máy, bạn duyệt một lần, rồi lắp hình theo nhận diện và hẹn giờ đăng; mỗi ngày kênh có hai bài (một clip, một hình) |
| Báo cáo (`ti-bao-cao`) | Gõ `/ti-bao-cao`: kế hoạch tới đâu, đã lên sóng và đã hẹn tới ngày mấy trên TikTok và Facebook, bạn cần bổ sung gì (kèm lời đọc hay kịch bản quay), trợ lý đang làm gì. Chỉ đọc Sheet |
| Đăng bài (`ti-dang-bai`) | Chuẩn bị gói đăng TikTok cho bạn, hẹn giờ Reels trên fanpage Facebook (Composio) |

## Lịch tự chạy

| Khi nào | Việc |
|---|---|
| Mỗi ngày 05:00 và 14:00 | Phiên chăm sóc kênh (`ti-tuong-tac`) |
| 10:00, ba ngày một lần | Quét trend (`ti-trend` qua chế độ `quet-trend` của Điều phối) |
| 09:00 Chủ nhật | Vòng tuần bài hình: hỏi mở tuần sau, soạn bảy bài, trình bạn duyệt (`tuan-content-hinh`) |
| Mỗi ngày 08:00 và 20:00 | Quét clip mới và Sheet, chạy các bước đang chờ |
| Ngày 20 | Soạn kế hoạch tháng sau, mời bạn duyệt |
| Ngày 23, 24 | Nhắc nếu bạn chưa duyệt |
| Ngày 25 | Khoá kế hoạch đã duyệt. Chưa duyệt thì tháng sau không tự chạy |
| 21:00 mỗi ngày | Đo số liệu clip TikTok lên sóng hôm trước (cần link TikTok của clip), báo bạn ba dòng |
| Chủ nhật 20:00 | Báo cáo tuần: đã đăng gì, câu hỏi còn mở, nguyên liệu còn thiếu, clip cần ghi số ở tab `Số liệu`, và từ clip thứ 15 một đề xuất thay đổi (bạn quyết) |

Các việc ngày 20, 23, 24, 25 chạy lúc 09:00. Lịch chạy bằng tác vụ định kỳ của app Claude, nên chỉ chạy khi máy bật và app đang mở. Lỡ lần nào thì lần sau làm bù; hai lần chạy không bao giờ chồng nhau (có khoá). Mỗi câu hỏi mới được ghi vào Sheet (cột `Câu hỏi`, tab `Nhật ký`) trước, rồi gửi Telegram bằng `scripts/notify.mjs`, chạy được cả khi không có ai ở máy. Gửi không được thì Sheet vẫn có, báo cáo tuần nhắc lại.

## Đồ đạc nằm ở đâu

| Thứ | Chỗ |
|---|---|
| Clip bạn thả vào | `<thư mục media>/Video thô/` trên Google Drive |
| Clip mẫu để học phong cách | `<thư mục media>/Video mẫu/` |
| Gói đăng: clip cuối, caption, ảnh bìa, hướng dẫn hẹn giờ TikTok (`dang-tiktok.txt`), bản xem nhanh trên điện thoại (`xem-nhanh.mp4`) | `<thư mục media>/Xuất ra/<ngày>_<mã>_<tên>/` |
| Hồ sơ nhân vật, bảng phong cách, nhận diện kênh (`kenh.json`), nhạc nền (`nhac/`), tiếng hiệu ứng (`am-thanh/`, tuỳ chọn), ảnh mặt để nhận diện (`mat-chu-kenh/`, tuỳ chọn), khuôn dựng riêng (`template/`, tuỳ chọn) | Thư mục tài liệu riêng của bạn (`docsDir`) |
| Kế hoạch, tiến độ, nguyên liệu, nhật ký, số liệu từng clip | Google Sheet "Kế hoạch video" |
| Việc và comment của phần Chăm sóc kênh | Dashboard chung (địa chỉ ghi ở `<docsDir>/tuong-tac.json`) |
| Cấu hình máy | `~/VideoAgent/config.json` (không nằm trong bộ cài) |
| File làm việc tạm | `~/VideoAgent/work/` (ngoài Drive; tự dọn sau khi đăng 14 ngày) |

Bộ cài không chứa thông tin riêng của bạn. Mọi thứ riêng nằm ở `config.json`, Sheet và thư mục tài liệu của bạn.

## Cố ý không tự động

- **Duyệt kế hoạch tháng và clip có cờ:** luôn do bạn quyết. Duyệt kế hoạch là lời cho phép đăng các clip trong kế hoạch đó.
- **Mẫu trước, hàng loạt sau:** mỗi kiểu mới (phong cách, clip đầu tiên, bìa đầu tiên của mỗi kiểu, cách cắt lời, clip đầu chỉ có giọng với người que) được làm một mẫu và dừng chờ bạn duyệt; các clip cùng kiểu chờ tới khi mẫu được duyệt.
- **Like, follow, comment:** trợ lý không bao giờ like hay follow; comment chỉ đăng khi bạn đã duyệt nguyên văn, tối đa 5 mỗi phiên.
- **Đăng TikTok:** mặc định bạn tự hẹn giờ từ gói đăng (xem trên).
- **Đổi giờ, đổi khuôn theo số liệu:** agent chỉ đề xuất trong báo cáo tuần, mỗi tuần một thay đổi; bạn quyết.
- **Đăng nhập, mật khẩu, mã xác minh:** agent không bao giờ nhập. Gặp trang đăng nhập thì dừng và báo bạn.
- **Nhạc nền:** chỉ dùng hai bài của bạn trong `<docsDir>/nhac/`, chèn nhỏ dưới lời lúc dựng. Khi bạn đã nghe mẫu và duyệt (`am_thanh` trong `kenh.json`), nhạc được trộn để nghe rõ trên loa điện thoại và có thêm tiếng hiệu ứng từ `<docsDir>/am-thanh/`. Agent không tự tìm hay tạo nhạc, tiếng hiệu ứng.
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
| Dashboard không có dòng mới của phần Chăm sóc kênh | Xem [Treo máy](docs/treo-may.md), mục dấu hiệu cần xem lại |
| Clip đứng ở `Chờ anh` | Đọc cột `Câu hỏi`, ghi `Duyệt`/`Sửa`/`Bỏ` ở cột `Anh quyết`. Ô còn chữ của lần trước thì xoá ô đó, chờ một lần chạy, rồi trả lời lại |
| Tháng mới không chạy gì | Kế hoạch tháng chưa được khoá vì còn dòng chưa duyệt. Điền cột `Duyệt` cho mọi dòng, rồi nhắn agent khoá kế hoạch |
