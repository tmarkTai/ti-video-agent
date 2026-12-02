# Tổng quan và chi phí

Đọc trang này trước khi cài. Đọc xong bạn biết hệ thống có gì, tốn bao nhiêu, và bạn phải bỏ ra bao nhiêu thời gian.

## Hệ thống có gì

Một đội trợ lý chạy trong app Claude trên máy Mac của bạn, chia hai phần, xem chung trên một dashboard.

| Phần | Trợ lý làm | Bạn làm |
|---|---|---|
| **Dựng và đăng clip** | Soạn kế hoạch tháng từ ý tưởng kênh của bạn, viết kịch bản, liệt kê cảnh cần quay, nhận clip thô, làm sạch giọng, cắt khoảng lặng, phụ đề, tiêu đề, ảnh bìa, che vùng nhạy cảm, kiểm duyệt, hẹn giờ Reels lên fanpage, chuẩn bị gói đăng TikTok | Duyệt kế hoạch tháng, quay và thu theo danh sách, hẹn giờ TikTok từ gói đăng, trả lời khi trợ lý hỏi |
| **Chăm sóc kênh** | Mỗi ngày hai phiên: đọc trang quản trị TikTok và fanpage, tìm clip cùng ngách, soạn comment nháp, đăng những comment bạn đã duyệt, ghi mọi việc lên dashboard | Duyệt comment nháp, tự bấm like các clip trong danh sách |

Mỗi vai trợ lý là một skill; bảng đầy đủ ở [README](../README.md), mục "Các vai". Chi tiết từng vai ở [README](../README.md).

Hệ thống cố ý **không** làm: nhập mật khẩu, tự bấm like hay follow, đăng comment chưa duyệt, chạy quảng cáo, tự hẹn giờ TikTok bằng script (trái Điều khoản TikTok, chỉ bật khi bạn tự chọn), tạo giọng AI, xoá clip gốc.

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
| 10 | Bắt trend mà không mất chất kênh | `ti-trend` ba ngày một lần quét hashtag và chủ đề đang nổi trên TikTok, Facebook, Instagram, đối chiếu số liệu kênh bạn, chấm qua cổng trend trong máy; chỉ trend thật mạnh mới thành một clip lẻ kèm lệnh quay | Quay clip trend trước hạn, hoặc bỏ qua |
| 11 | Đăng thêm bài hình mỗi ngày | `ti-content-hinh` mỗi tuần trình bảy bài hình để bạn duyệt một lần (giai đoạn đầu trích quote từ clip đã có, sau mới thêm chủ đề riêng), `ti-lam-hinh` lắp hình từ bộ icon + khuôn Canva theo đúng nhận diện, rồi hẹn giờ Facebook; bài nào liên quan nhau thì gom thành chuỗi ảnh TikTok | Duyệt bảy bài một lần mỗi tuần |
| 12 | Chia sẻ clip lên Tin để đủ nhiệm vụ tuần | Mỗi tối `ti-dang-bai` chia sẻ Reel vừa lên sóng lên Tin của Trang qua Chrome, cổng `scripts/tin-facebook.mjs` quyết hôm nay chia sẻ clip nào (7 tin một tuần, tối đa 2 tin một ngày); Tin dẫn người xem về chính clip | Không |

Lộ mặt hay không là bạn chọn, theo ý tưởng kênh của bạn. Chọn chưa lộ mặt thì trợ lý che mặt bạn trong mọi cảnh và dùng người que; chọn lộ mặt thì không che. Đổi lúc nào cũng được.

**Hai hướng, bạn chọn một:**

- **Thấy mặt** (bộ này khuyên chọn thấy mặt): đơn giản nhất. Bạn quay theo kế hoạch, có gì phát sinh thì quay thêm rồi thả vào thư mục; trợ lý dựng và đăng. Không phải che gì. Thấy mặt thì clip, bìa và bài hình không dùng người que.
- **Giấu mặt**: trợ lý che mặt bạn trong mọi cảnh và dùng người que. Bạn hẹn một ngày dự kiến lộ mặt; tới tháng đó kế hoạch có một clip lộ diện, và từ đó kênh chạy như hướng thấy mặt.

Về việc 7: TikTok cấm tự động hoá tài khoản bằng script, nên để trợ lý tự hẹn giờ TikTok là bạn tự chọn và tự chịu rủi ro; mặc định là bạn hẹn tay, vài phút mỗi clip. Về việc 9: trợ lý không bấm like hay follow, vì thao tác đó do máy bấm bị nền tảng loại.

## Giới hạn cần biết

- **Không thay quy định của công ty bạn.** Bộ này chặn sẵn con số thu nhập, lời hứa kết quả, tài liệu nội bộ, và những tên bạn khai là cấm. Quy định riêng của công ty thì lúc cài trợ lý xin bạn văn bản, hoặc hỏi bạn tám câu; điều nào chưa rõ bị coi như cấm cho tới khi bạn hỏi được công ty.
- **Không cam kết lượt xem.** Thuật toán của TikTok và Facebook không công khai. Các luật nội dung trong bộ này dựa trên điều nền tảng công bố, số đo trên kênh cùng dạng và giả thuyết để thử; từng luật dựa trên gì ghi ở [Cơ sở của các luật nội dung](co-so-noi-dung.md).
- **Câu chuyện là của bạn.** Trợ lý hỏi để bạn kể ra, và chỉ viết từ những gì bạn kể; nó không bịa chi tiết đời bạn.

## Chi phí

Giá kiểm ngày 22/11/2026, quy đổi 26.000 đ mỗi USD. Số liệu gốc ở [chi-phi.json](chi-phi.json); giá do các hãng đặt và có thể đổi, mở link từng khoản để xem giá hôm bạn mua.

| Khoản | Bắt buộc | Một lần | Mỗi tháng | Để làm gì |
|---|---|---|---|---|
| [Claude gói Max](https://claude.com/pricing) | Có | 0 | 100 USD | Bộ não của cả hệ thống |
| [Composio (gói miễn phí)](https://composio.dev/pricing) | Có | 0 | 0 | Hẹn giờ Reels lên fanpage |
| [Google Drive và Google Sheets (15 GB miễn phí)](https://one.google.com/about/plans) | Có | 0 | 0 | Chuyển clip về máy, bảng kế hoạch |
| [TikTok và fanpage Facebook](https://www.tiktok.com/tiktokstudio) | Có | 0 | 0 | Nơi đăng clip |
| [Bot Telegram](https://core.telegram.org/bots) | Có | 0 | 0 | Nhận thông báo |
| [HyperFrames và công cụ trên máy](https://github.com/heygen-com/hyperframes) | Có | 0 | 0 | Dựng clip ngay trên máy |
| [Hai bài nhạc nền bạn có quyền dùng](https://www.youtube.com/audiolibrary) | Có | 0 | 0 | Nhạc dưới lời kể |
| [Google One 100 GB](https://one.google.com/about/plans) | Tuỳ chọn | 0 | 2 USD | Thêm chỗ chứa clip |
| [Nâng Claude lên gói cao hơn](https://claude.com/pricing) | Tuỳ chọn | 0 | 100 USD | Khi thường xuyên hết lượt |
| [Canva gói trả tiền](https://www.canva.com/pricing/) | Tuỳ chọn | 0 | 15 USD | Chỉ khi làm bài hình mỗi ngày |

**Tổng bắt buộc: 0 USD một lần và 100 USD/tháng (khoảng 2.600.000 đ).**
Dùng cả các mục tuỳ chọn: 217 USD/tháng.

Chưa tính trong bảng:

- **Giá mua bộ cài này:** người bán báo riêng.
- **Máy Mac chip Apple (M1 trở lên), còn trống ít nhất 10 GB,** và một điện thoại quay được video dọc. Hệ thống chưa chạy trên Windows.
- **Dashboard:** dashboard chung và phần Chăm sóc kênh cần tài khoản Claude tạo được Artifact loại Dashboard. Tài khoản chưa có loại này vẫn dùng được phần Dựng và đăng clip, theo dõi trên Google Sheet.
- **Gói Claude:** bảng lấy gói Max vì đó là gói đã chạy thật với 5 clip mỗi tuần và hai phiên chăm sóc kênh mỗi ngày. Gói Pro rẻ hơn mở được app, nhưng chưa đo với khối lượng này; hết lượt giữa chừng thì lịch tự chạy dừng tới khi có lượt lại.

## Thời gian của bạn

| Lúc | Bao lâu | Việc |
|---|---|---|
| Trước khi cài | 30 đến 60 phút | Đăng ký tài khoản, chuẩn bị theo [danh sách](chuan-bi-va-cai-dat.md) |
| Buổi cài đặt | 3 đến 4 giờ liền | Cài công cụ, kết nối tài khoản, kể câu chuyện kênh, duyệt phong cách và một clip thử |
| Lên kế hoạch tháng đầu | 1 đến 2 giờ | Duyệt kế hoạch, đăng thử một clip có trợ lý đi cùng |
| Sau đó, mỗi ngày | khoảng 20 phút | Xem [lịch hằng ngày](lich-hang-ngay.md) |
| Mỗi tuần | 1 đến 2 buổi quay, mỗi buổi 30 đến 45 phút | Quay và thu theo danh sách |

Các con số giờ là ước lượng từ lần cài đầu tiên của bộ này; mạng chậm hoặc chưa có tài khoản thì lâu hơn.

## Các giai đoạn

| Giai đoạn | Làm gì | Bạn duyệt gì để qua cổng |
|---|---|---|
| 0. Chuẩn bị | Mua Claude, đăng ký các tài khoản, cài app | Đủ danh sách chuẩn bị |
| 1. Cài đặt | Công cụ, kết nối, hồ sơ nhân vật, bảng phong cách, dashboard, hai phiên chăm sóc kênh (chỉ soạn nháp) | Một clip thử dựng trọn quy trình |
| 2. Kế hoạch | Kế hoạch tháng đầu, đăng thử | Bảng kế hoạch tháng và một bài đăng thử mỗi kênh |
| 3. Tự chạy | Bật tự đăng clip | Báo cáo tuần đầu tiên |

Chưa duyệt mẫu của giai đoạn nào thì chưa sang giai đoạn sau. Từng bước ở [Chuẩn bị và cài đặt](chuan-bi-va-cai-dat.md).
