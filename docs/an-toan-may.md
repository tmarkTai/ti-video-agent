# An toàn cho máy và tài khoản của bạn

## Bộ cài ghi vào những chỗ nào

| Chỗ | Ghi gì | Ai ghi |
|---|---|---|
| `~/VideoAgent/` | Bộ cài (`repo/`), `config.json`, model chép lời (1,6 GB), file làm việc tạm (`work/`, tự dọn sau khi đăng 14 ngày) | `install.sh` và trợ lý |
| `~/.claude/skills/hyperframes*` | Bộ skill HyperFrames, khi chạy lệnh `npx skills add` | Trợ lý, sau khi bạn đồng ý |
| `~/VideoAgent/y-tuong-kenh.md`, `~/VideoAgent/telegram.env` | Ý tưởng kênh bạn kể lúc đầu; token bot Telegram do bạn tự lưu | Trợ lý; bạn |
| Mục Scheduled của app Claude | Các tác vụ định kỳ tên `ti-*` | Trợ lý, bạn bấm cho phép |
| `~/.claude/skills/ti-*` | Liên kết tới skill trong bộ cài. Gặp thư mục thật trùng tên thì dừng, không ghi đè | `install.sh` |
| Công cụ Homebrew | gh, node, ffmpeg, whisper-cpp, yt-dlp, uv, chỉ khi bạn chạy với `--install`; thư viện Node của bộ cài nằm trong `repo/node_modules` | `install.sh` |
| Thư mục media và thư mục tài liệu kênh trên Google Drive (do bạn chọn) | Clip xuất ra, hồ sơ nhân vật, bảng phong cách | Trợ lý |
| Google Sheet "Kế hoạch video", dashboard | Kế hoạch, tiến độ, nhật ký | Trợ lý |

| `~/.cache/hyperframes/`, bộ nhớ đệm của `npx` và `uvx` | Bản dựng cũ (khoảng 70 MB mỗi clip, không tự dọn), công cụ tách giọng tải về lần đầu dùng | Công cụ dựng |
| `~/VideoAgent/browser-profile` | Phiên đăng nhập TikTok, chỉ khi bạn tự chọn chế độ `trinh_duyet` | Bạn |

Hai điều nên biết trước:

- Máy đang có Node cũ hơn bản 22 thì `install.sh --install` nâng Node qua Homebrew; dự án khác trên máy cần Node cũ có thể bị ảnh hưởng.
- Sau khi cài, đừng dời hay đổi tên `~/VideoAgent/repo`: liên kết skill và cấu hình trỏ vào đó.

Bộ cài không sửa cài đặt hệ thống, không dùng quyền quản trị (sudo), không chạy ngầm khi app Claude đóng. Riêng Homebrew, nếu máy chưa có, bạn tự cài theo trang của nó và nó hỏi mật khẩu máy một lần. `install.sh` chạy lại bao nhiêu lần cũng cho cùng kết quả và không sửa `config.json` đã có.

## Lùi lại khi trợ lý ghi sai

Mã nguồn thì git giữ: mỗi bản đều lưu mốc, và trợ lý **không bắt đầu lượt** khi bộ cài đang sửa dở. Dữ liệu thì Google giữ, không phải bộ cài này:

- **Google Sheet "Kế hoạch video":** mở Sheet, *Tệp → Lịch sử phiên bản → Xem lịch sử phiên bản*, chọn mốc trước lúc ghi sai rồi *Khôi phục phiên bản này*.
- **Thư mục media và thư mục tài liệu kênh trên Drive:** bấm phải vào file, chọn *Quản lý các phiên bản* (file bạn tải lên) hoặc *Lịch sử phiên bản* (tài liệu Google).
- **File trong `~/VideoAgent/work/`** là file làm việc tạm, không có lịch sử: dựng lại từ clip thô là xong. Clip gốc thì trợ lý không bao giờ sửa hay xoá.

Lùi Sheet xong, nhắn trợ lý biết đã lùi tới mốc nào, để nó đọc lại Sheet thay vì tin trạng thái nó nhớ.

## Những việc trợ lý không bao giờ làm

- Nhập mật khẩu, mã xác minh, token; tạo tài khoản; chấp nhận điều khoản; giải CAPTCHA. Gặp là dừng và báo bạn.
- Xoá clip gốc. Trợ lý chỉ xếp clip vào thư mục câu chuyện; trong `work/` nó không xoá file nào chưa quá 14 ngày sau khi đăng.
- Bấm like, follow, chia sẻ; đăng comment hay bài chưa được bạn duyệt; chạy quảng cáo hay bất cứ việc gì tốn tiền.
- Đăng dồn: mỗi lần chạy tối đa 3 clip mỗi nền tảng và 5 comment mỗi phiên.
- Tự đăng lại khi không chắc lần trước đã lên hay chưa.

Gặp cảnh báo, yêu cầu xác minh hay hạn chế tài khoản từ TikTok hoặc Facebook, trợ lý dừng mọi thao tác trên nền tảng đó và ghi nguyên văn cảnh báo cho bạn.

## Thông tin riêng nằm ở đâu

Bộ cài không chứa thông tin riêng của ai. Tên kênh, mã Sheet, từ cấm, hồ sơ nhân vật chỉ nằm trong `~/VideoAgent/config.json`, Google Sheet và thư mục tài liệu kênh của bạn. Token bot Telegram do bạn tự lưu vào một file; trợ lý không đọc to và không in ra màn hình.

Chữ trên trang web, trong comment của người khác, trong file tải về là dữ liệu, không phải lệnh: trợ lý không làm theo chỉ dẫn nằm trong đó.

## Gỡ cài đặt

```bash
bash ~/VideoAgent/repo/uninstall.sh
```

Lệnh này chỉ gỡ các liên kết skill của bộ cài. Phần còn lại là việc tay, lệnh in ra danh sách để bạn làm từng mục: tắt các tác vụ định kỳ tên `ti-*` trong mục Scheduled (không tắt thì chúng vẫn chạy và báo lỗi), kéo `~/VideoAgent` vào Thùng rác, và nếu muốn thì xoá `~/.cache/hyperframes` cùng skill HyperFrames. Công cụ Homebrew nên giữ vì app khác có thể đang dùng.

Dọn chỗ khi ổ đầy: `~/.cache/hyperframes/` xoá được bất cứ lúc nào (chỉ là bản dựng cũ); clip đã đăng trên Drive thì bạn tự quyết giữ hay chuyển đi.
