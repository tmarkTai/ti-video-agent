# Dashboard chung

Một trang, hai phần:

- **Dựng và đăng clip** (`#phan-dung-dang`): đọc trực tiếp Google Sheet "Kế hoạch video" bằng connector Google Sheets của người đang mở trang.
- **Chăm sóc kênh** (`#phan-tuong-tac`): đọc các dòng trợ lý ghi sau mỗi phiên, lưu ngay trên dashboard dưới `data/ti/`.

Dashboard là một Artifact loại Dashboard của Claude, riêng tư theo mặc định. Skill `ti-setup` tạo nó; file trong thư mục này là nguyên liệu.

| File | Là gì |
|---|---|
| `index.html` | Trang. Ghi nguyên văn vào tài liệu `files/index.html` (trường `text`) |
| `datasets.json` | Mỗi khoá là một tài liệu `datasets/<khoá>`. Nguồn Sheet có `PLACEHOLDER_SHEET_ID` |
| `du-lieu-mau.json` | Dòng khởi đầu cho `data/ti/mau_ngay`, `data/ti/quy_tac`, `data/ti/quan_tri` |

## Cách tạo (ti-setup làm, ghi ở đây để kiểm)

1. Gọi công cụ Artifact với `action: "quickstart"`, `intent: "other"`. Kết quả nêu loại Dashboard thì tạo Artifact mới từ loại đó, tên `<tên kênh>: điều hành kênh`. Tài khoản không có loại Dashboard: dừng bước này, nói rõ với chủ kênh rằng phần Dựng và đăng vẫn theo dõi được trên Google Sheet, còn phần Chăm sóc kênh cần dashboard nên chưa bật được.
2. Đọc hướng dẫn của loại Dashboard mà kết quả tạo trả về và làm theo nó khi ghi.
3. Trong Google Sheet, thêm tab thứ bảy `Việc đã giao` nếu chưa có (ngoài sáu tab của hợp đồng dữ liệu), hàng 1: `STT | Giai đoạn | Việc | Trạng thái | Cần anh làm | Ghi chú`. `ti-setup` ghi vào đây các việc cài đặt và bảng kiểm giai đoạn 1.
4. Ghi một lượt (batch): `dash/meta` = `{"title": "<tên kênh>: điều hành kênh", "lang": "vi"}`; mỗi mục trong `datasets.json` thành `datasets/<khoá>`, thay `PLACEHOLDER_SHEET_ID` bằng `sheetId` trong `config.json`, `connector` bằng đúng tên connector Google Sheets của chủ kênh, thêm `link` tới Sheet; `files/index.html` = `{"text": <nội dung index.html, đã thay mọi `PLACEHOLDER_SHEET_ID` bằng `sheetId`>}`.
5. Ghi các dòng trong `du-lieu-mau.json` vào `data/ti/mau_ngay`, `data/ti/quy_tac`, `data/ti/quan_tri` (mỗi khoá con là một `doc_id`).
6. Chủ kênh mở dashboard, bấm cho phép connector Google Sheets. Đọc `data/users/me/check` và `runs`; sửa tới khi `check` là `passed`.
7. Ghi địa chỉ dashboard vào `dashboard_url` trong `<docsDir>/tuong-tac.json`. Không chia sẻ công khai; chủ kênh muốn chia sẻ thì tự bấm.

## Dữ liệu phần Chăm sóc kênh

| Đường dẫn | Mỗi dòng là | Ai ghi |
|---|---|---|
| `data/ti/viec` | Một việc trong ngày của một phiên | Trợ lý; chủ kênh đổi trạng thái |
| `data/ti/hanh_dong` | Một thao tác hoặc một comment nháp | Trợ lý; chủ kênh duyệt |
| `data/ti/quan_tri` | Một con số trên trang quản trị | Trợ lý |
| `data/ti/gop_y` | Một góp ý của chủ kênh | Chủ kênh; trợ lý trả lời |
| `data/ti/mau_ngay`, `data/ti/quy_tac` | Việc cố định mỗi ngày, quy tắc nền tảng | Tạo lúc cài |

Tên trường của từng dòng: `skills/ti-tuong-tac/references/tac-vu-dinh-ky.md`.

## Sửa trang

Trang viết theo luật "mỗi phần một người viết" của loại Dashboard: chữ cố định nằm trong HTML, script chỉ vẽ vào phần tử `data-draw`. Sửa `index.html` ở đây, chạy `npm test`, rồi ghi lại `files/index.html` của dashboard đang dùng (đọc bản đang lưu trước, vì chủ kênh có thể đã sửa chữ bằng bút chì).
