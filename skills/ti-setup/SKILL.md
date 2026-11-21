---
name: ti-setup
description: Use when installing the ti-* video pipeline on a new machine or for a new channel owner, when ~/VideoAgent/config.json is missing or still has PLACEHOLDER values or an empty bannedTerms, or when the owner asks to set up, reconnect, or re-check TikTok, Facebook Page, Telegram, background music, or the "Kế hoạch video" Google Sheet.
---

# Cài đặt lần đầu

## Tổng quan

Đưa một máy mới và một kênh mới tới chỗ chạy được clip đầu tiên. Làm **đúng thứ tự**, mỗi bước chỉ đánh dấu xong khi phép kiểm của nó đạt. Phép kiểm hỏng thì dừng ở bước đó, nói rõ cái gì hỏng; không nhảy bước.

Mọi thông tin riêng của kênh (tên kênh, mã Sheet, thư mục, từ cấm, hồ sơ nhân vật) chỉ ghi vào `~/VideoAgent/config.json`, Sheet, hoặc `docsDir`. Không ghi vào repo.

Hỏi chủ kênh **mỗi lần một câu**, chờ trả lời rồi mới hỏi câu sau. Có giá trị đang dùng thì đưa ra làm gợi ý. Không đoán thay chủ kênh.

Không nhập mật khẩu, mã xác minh, token thay chủ kênh: chỉ chỗ để họ tự nhập.

## Bước 0: Lấy đường dẫn repo

```bash
cd "$(readlink ~/.claude/skills/ti-setup)/../.." && pwd
```

Chưa có liên kết đó: hỏi chủ kênh thư mục đã tải repo về. Dưới đây `REPO` là đường dẫn tuyệt đối in ra.

## Bước 1: Công cụ

```bash
bash "REPO/install.sh"
```

- Mã thoát 1 và in dòng `brew install …`: đưa chủ kênh xem dòng đó, hỏi có cho chạy `bash "REPO/install.sh" --install` không (cài bằng Homebrew, tải model chép lời khoảng 1,6 GB). Đồng ý thì chạy; không thì để họ tự chạy dòng `brew install`.
- Thiếu Homebrew: đưa link https://brew.sh, chờ họ cài.
- Báo "Không ghi đè: … là thư mục thật": hỏi họ chuyển thư mục đó đi, không tự xoá.

**Kiểm:** chạy lại `bash "REPO/install.sh"` ra mã 0 và `ls -la ~/.claude/skills | grep ti-` thấy liên kết của mọi thư mục `REPO/skills/ti-*`.

## Bước 2: `config.json`

Hỏi lần lượt, mỗi câu một tin:

1. Tên tài khoản TikTok (không có `@`, ví dụ `tenkenh`).
2. Tên fanpage Facebook (để chọn trang ở bước 4).
3. Thư mục tài liệu riêng của kênh (`docsDir`), nên nằm trong Google Drive của họ. Nó chứa `ho-so-nhan-vat.md`, `bang-phong-cach.md`, `kenh.json`, `nhac/`, và tuỳ chọn `mat-chu-kenh/` (ảnh mặt chủ kênh để Kiểm duyệt nhận ra), `template/` (khuôn dựng riêng của kênh).
4. Thư mục media trên Drive (`driveMedia`): nơi chứa `Video thô`, `Video mẫu`, `Xuất ra`.
5. Giai đoạn hiện tại: `an_danh` (chưa lộ mặt) hay `lo_dien`.
6. Giờ đăng (`HH:MM`, mặc định `19:30`) và các ngày đăng trong tuần (mặc định thứ Hai–Sáu = `[1,2,3,4,5]`).
7. Từ cấm (`bannedTerms`): tên công ty, sản phẩm, thương hiệu không được nhắc. Giải thích: số tiền, "cam kết", "chắc chắn", "lương" đã bị chặn sẵn. **Không được để trống**: danh sách trống thì Kiểm duyệt gắn cờ 8 cho mọi clip và không clip nào tự đăng. Chủ kênh nói "không có" thì hỏi lại tên nơi làm, sản phẩm, đối tác.
8. Từ vựng hay gặp để chép lời chính xác hơn (`vocabulary`, mặc định rỗng): tên riêng, thuật ngữ nghề, cách gọi bản thân. Có từ vựng thì mỗi clip được chép hai lần (chậm hơn); không có thì để `""`.

Ghi các khoá vào file (giữ khoá khác nguyên), ví dụ:

```bash
node -e 'const f=process.env.HOME+"/VideoAgent/config.json",fs=require("fs");const c=JSON.parse(fs.readFileSync(f,"utf8"));Object.assign(c,JSON.parse(process.argv[1]));fs.writeFileSync(f,JSON.stringify(c,null,2)+"\n")' '{"docsDir":"~/…","driveMedia":"~/…","phase":"an_danh","postTime":"19:30","postDays":[1,2,3,4,5],"bannedTerms":["…"],"vocabulary":"…","profileDir":"~/VideoAgent/browser-profile"}'
mkdir -p "<driveMedia>/Video thô" "<driveMedia>/Video mẫu" "<driveMedia>/Xuất ra" "<docsDir>"
```

Tên kênh không ghi vào `config.json`; chúng vào tab `Cấu hình` ở bước 3.

**Kiểm:** lệnh sau in cấu hình, không còn chữ `PLACEHOLDER` (trừ `sheetId`, điền ở bước 3), `bannedTerms` có ít nhất một từ, và bốn thư mục trên tồn tại.

```bash
node --input-type=module -e "import {loadConfig} from 'REPO/scripts/lib/config.mjs'; console.log(JSON.stringify(loadConfig(),null,2))"
```

## Bước 3: Google Sheet "Kế hoạch video"

Dùng công cụ Google Drive và Google Sheets của phiên (ToolSearch `drive create_file`, `sheets update_spreadsheet`). Hỏi chủ kênh thư mục Drive để đặt Sheet. Tìm trước file tên `Kế hoạch video` ở đó; có rồi thì dùng lại, không tạo bản thứ hai.

1. Tạo file Google Sheets (`application/vnd.google-apps.spreadsheet`) tên `Kế hoạch video`.
2. Đổi tên tab đầu và thêm tab để có đúng bốn tab: `Kế hoạch tháng`, `Tiến độ`, `Nhật ký`, `Cấu hình`.
3. Ghi hàng 1, đúng thứ tự (lấy nguyên văn từ `REPO/docs/hop-dong-du-lieu.md`):
   - `Kế hoạch tháng`: `Mã` | `Ngày đăng` | `Giờ` | `Câu chuyện` | `Chủ đề` | `Tiêu đề vàng` | `Kịch bản` | `Cách thu giọng` | `Chế độ cắt` | `Cảnh cần quay` | `Caption` | `Hashtag` | `Duyệt` | `Ghi chú của anh`
   - `Tiến độ`: `Mã` | `Trạng thái` | `Trạng thái trước` | `Cờ` | `Lý do` | `Bản nháp` | `File cuối` | `Hẹn TikTok` | `Link TikTok` | `Hẹn Facebook` | `Link Facebook` | `Cập nhật lúc` | `Anh quyết` | `Ghi chú của anh`
   - `Nhật ký`: `Thời điểm` | `Vai` | `Mã` | `Việc` | `Kết quả` | `Ghi chú`
   - `Cấu hình`: `Khoá` | `Giá trị`, rồi các dòng `giai_doan`, `tu_dang` (`tắt` trong lúc cài), `gio_dang`, `kenh_tiktok`, `page_facebook`, `ten_page_facebook` (hai dòng này điền ở bước 4), `khoa_ke_hoach_thang` (trống).
4. Danh sách chọn: cột `Duyệt` (tab `Kế hoạch tháng`) và `Anh quyết` (tab `Tiến độ`) = `Duyệt`, `Sửa`, `Bỏ`; cột `Trạng thái` và `Trạng thái trước` = các giá trị của `STATUSES`:

```bash
node --input-type=module -e "import {STATUSES} from 'REPO/scripts/lib/state.mjs'; console.log(JSON.stringify(STATUSES))"
```

5. Ghi `sheetId` (đoạn giữa `/d/` và `/edit` của link) vào `config.json` bằng lệnh ở bước 2.

**Kiểm:** đọc lại hàng 1 của từng tab bằng công cụ đọc giá trị: khớp từng chữ với danh sách trên; `loadConfig()` có `sheetId` đúng.

## Bước 4: Fanpage Facebook

Qua Composio (ToolSearch `COMPOSIO_MANAGE_CONNECTIONS`): kết nối toolkit `facebook` nếu chưa có (chủ kênh tự đăng nhập ở trang Meta mở ra). Chạy `FACEBOOK_LIST_MANAGED_PAGES` bằng `COMPOSIO_MULTI_EXECUTE_TOOL`, đưa danh sách tên trang cho chủ kênh chọn.

Ghi vào tab `Cấu hình`: `page_facebook` = mã số (id) của trang, `ten_page_facebook` = tên hiển thị.

**Kiểm:** chạy lại `FACEBOOK_LIST_MANAGED_PAGES`, thấy trang có đúng id đã ghi.

## Bước 5: TikTok (trình duyệt riêng)

TikTok được đăng bằng một trình duyệt riêng dùng hồ sơ `profileDir` (mặc định `~/VideoAgent/browser-profile`), không qua công cụ Chrome của Claude. Cần Google Chrome đã cài. Chủ kênh tự đăng nhập một lần:

```bash
cd "REPO" && node scripts/tiktok-login.mjs
```

Cửa sổ Chrome mở trang đăng nhập TikTok; chủ kênh tự đăng nhập rồi đóng cửa sổ. Em không gõ gì vào trang đó. Ghi `kenh_tiktok` vào tab `Cấu hình`.

**Kiểm:** tạo một clip thử 5 giây rồi tải thử không xác nhận (`--dry-run`, không đăng gì):

```bash
mkdir -p "<workDir>/_setup" && ffmpeg -hide_banner -loglevel error -y -f lavfi -i color=c=black:s=1080x1920:r=30:d=5 -f lavfi -i anullsrc=r=48000:cl=stereo -t 5 -c:v libx264 -pix_fmt yuv420p -c:a aac "<workDir>/_setup/thu.mp4" && printf 'Thử tải lên
' > "<workDir>/_setup/thu.txt"
cd "REPO" && node scripts/tiktok-upload.mjs --file "<workDir>/_setup/thu.mp4" --caption-file "<workDir>/_setup/thu.txt" --schedule "<ISO +07:00 của ngày mai 19:30>" --account "<kenh_tiktok>" --dry-run; echo "mã thoát $?"
```

Mã 0 là đạt. Mã 2: đăng nhập lại; 3: sai tài khoản (sửa `kenh_tiktok` hoặc đăng nhập đúng tài khoản); 4: giao diện TikTok chưa khớp script, báo người bảo trì repo kèm ảnh trong `<workDir>/_tiktok_debug/`.

## Bước 6: Telegram

Cần plugin Telegram đã ghép đôi (`/telegram:configure <token>`, chạy Claude Code với `--channels plugin:telegram@claude-plugins-official`, rồi `/telegram:access pair <mã>`). Chủ kênh tự làm các lệnh này; em chỉ hướng dẫn.

```bash
node -e 'console.log(require(process.env.HOME + "/.claude/channels/telegram/access.json").allowFrom.length)'
```

Gửi bằng công cụ `reply` của plugin, `chat_id` = phần tử đầu của `allowFrom`, nội dung `Thử kết nối đội agent video: nếu anh/chị thấy tin này là xong.`

**Kiểm:** lệnh trên in số ≥ 1 và chủ kênh xác nhận đã nhận tin.

## Bước 7: Hồ sơ nhân vật

Phỏng vấn chủ kênh, mỗi lần một câu, ghi lại nguyên ý họ kể. Câu nào họ nói "bỏ qua" thì ghi "bỏ qua". Không thêm chi tiết họ không nói.

1. Nghề chính, bao nhiêu năm, còn làm song song không?
2. Vì sao tìm thêm một nghề? Chuyện gì khiến mình quyết?
3. Đã cân nhắc hướng nào khác, vì sao bỏ?
4. Khoảnh khắc quyết định bắt đầu: khi nào, ở đâu?
5. Nỗi sợ lớn nhất lúc đó; ai nghi ngờ, họ nói gì?
6. Các mốc đã qua, kèm ngày tháng nếu nhớ.
7. Một ngày bây giờ trôi qua thế nào?
8. Điều bất ngờ nhất, điều khó hơn tưởng tượng?
9. Việc còn đang loay hoay?
10. Người xem là ai (tuổi, nghề, đang lo gì)?
11. Xem xong muốn họ làm gì? Khi lộ diện muốn công bố gì?
12. Những điều tuyệt đối không kể hoặc để lộ (tên, nơi làm, gia đình, khu vực, con số, người quen)?

Câu 12: hỏi thêm từ nào nên đưa vào `bannedTerms` và cập nhật `config.json`.

Lưu vào `<docsDir>/ho-so-nhan-vat.md`. Đưa bản tóm tắt cho chủ kênh đọc.

Hỏi thêm: có muốn để vài ảnh mặt mình vào `<docsDir>/mat-chu-kenh/` không (giúp Kiểm duyệt nhận ra mặt ở giai đoạn ẩn danh; không có thì mọi mặt người lớn kiểu tự quay đều bị gắn cờ).

**Kiểm:** file tồn tại và chủ kênh trả lời "duyệt" hồ sơ.

## Bước 8: Bảng phong cách

1. Hỏi 3–5 link clip mẫu họ thích (không bắt buộc). Có thì tải vào `<driveMedia>/Video mẫu/`: `yt-dlp -o "<driveMedia>/Video mẫu/%(title).80s.%(ext)s" "<link>"`.
2. Nạp skill `hyperframes` và `hyperframes-creative`; rút điểm chung (phông, màu, phụ đề, nhịp cắt, đồ hoạ) thành phong cách riêng, không sao chép.
3. **Nhận diện kênh `<docsDir>/kenh.json`.** Hỏi lần lượt, mỗi câu một tin, đưa giá trị mặc định của khuôn làm gợi ý: tên kênh (`ten_kenh`), tên nhân vật người que (`ten_nhan_vat`, có thể bỏ), nhãn tập (`nhan_tap`, ví dụ `Ngày {n}`), lời kêu gọi ở thẻ kết (`loi_keu_goi`, ví dụ `Theo dõi kênh`), dòng phụ thẻ kết (`dong_phu_endcard`, ≤ 6 chữ), và ba màu: nhấn `mau_nhan` (mặc định `#FFD23F`), chữ `mau_chu` (`#FFF8EA`), nền `mau_nen` (`#15171C`); tuỳ chọn màu chữ tiêu đề `mau_tieu_de` (mặc định = `mau_nhan`). Ý nghĩa từng màu: mục màu trong `REPO/template/README.md`. Ghi file:
   ```bash
   node -e 'require("fs").writeFileSync(process.argv[1], JSON.stringify(JSON.parse(process.argv[2]), null, 2)+"\n")' "<docsDir>/kenh.json" '{"ten_kenh":"…","nhan_tap":"Ngày {n}","loi_keu_goi":"…","dong_phu_endcard":"…","ten_nhan_vat":"…","mau_nhan":"#ffd23f","mau_chu":"#fff8ea","mau_nen":"#15171c"}'
   ```
4. **Xem thử khuôn** với nhận diện đó (chạy nhanh của khuôn, ngoài Drive):
   ```bash
   rm -rf "<workDir>/_setup/xem-khuon" && mkdir -p "<workDir>/_setup" && rsync -a --exclude node_modules --exclude renders --exclude .hyperframes --exclude 'media/*' "REPO/template/" "<workDir>/_setup/xem-khuon/"
   cd "<workDir>/_setup/xem-khuon" && cp "<docsDir>/kenh.json" data/kenh.json && node tools/tao-media-mau.mjs && node tools/nap-cat.mjs && node tools/nap-phu-de.mjs data/phu-de-mau.json && npx hyperframes lint
   npx hyperframes preview --background
   ```
   `lint` phải 0 lỗi. Đưa chủ kênh URL Studio để xem; sửa `kenh.json` và chạy lại tới khi họ ưng.
5. Muốn đổi phông, dáng người que hay bố cục: chép khuôn sang `<docsDir>/template/` rồi sửa bản chép, không sửa repo (Dựng dùng nó khi có).
6. Lưu bảng phong cách vào `<docsDir>/bang-phong-cach.md` (nhịp cắt, cách dùng từ khoá, người que, cách đánh số tập).

**Kiểm:** `<docsDir>/kenh.json` đọc được bằng `node -e 'console.log(require(process.argv[1]).ten_kenh)' "<docsDir>/kenh.json"`, và chủ kênh trả lời "duyệt" sau khi xem.

## Bước 8b: Nhạc nền

Nhờ chủ kênh đặt hai bài nhạc **không lời mà họ có quyền dùng** vào `<docsDir>/nhac/`: `tam_su.mp3` (êm, cho clip tâm sự) và `gon.mp3` (sáng hơn, cho clip hành trình). Em không tải hay tạo nhạc.

**Kiểm:** cả hai file có và đọc được thời lượng:

```bash
for f in tam_su gon; do ffprobe -v error -show_entries format=duration -of csv=p=0 "<docsDir>/nhac/$f.mp3" || echo "THIẾU $f.mp3"; done
```

## Bước 9: Chạy thử một clip

1. Nhờ chủ kênh thả một clip có lời nói vào `<driveMedia>/Video thô/`.
2. Giữ `tu_dang` = `tắt`. Nạp skill `ti-dieu-phoi`, chạy chế độ `hang-ngay`.
3. Clip đi luồng quay tự do: Phân cảnh gom, Biên kịch viết, dòng dừng ở `Chờ anh` (cờ 6). Chủ kênh ghi `Duyệt` ở cột `Anh quyết`, chạy lại `hang-ngay` tới khi có `Bản nháp` và `File cuối`.

**Kiểm:** thư mục inbox có `transcript.json`; tab `Nhật ký` có dòng của từng vai đã chạy; nếu có `Bản nháp` thì `node "REPO/scripts/verify-output.mjs" "<file nháp>"` ra mã 0; chủ kênh mở được bản nháp.

## Bước 10: Bảng kiểm giai đoạn 1

Ghi `<docsDir>/kiem-tra-giai-doan-1.md`; mỗi dòng có bằng chứng thật (lệnh đã chạy và kết quả), không có bằng chứng thì ghi "Chưa".

| # | Hạng mục | Trạng thái | Bằng chứng |
|---|---|---|---|
| 1.1 | Công cụ đủ (`install.sh` mã 0) | | |
| 1.2 | Model chép lời có, chép lời thử được | | |
| 1.3 | Skill `ti-*` đã liên kết | | |
| 1.4 | `config.json` đủ khoá, không còn PLACEHOLDER | | |
| 1.5 | Sheet 4 tab, tiêu đề khớp hợp đồng | | |
| 1.6 | Fanpage Facebook đã chọn | | |
| 1.7 | `tiktok-upload.mjs --dry-run` mã 0, đúng tài khoản | | |
| 1.8 | Telegram nhận được tin thử | | |
| 1.9 | Hồ sơ nhân vật đã duyệt | | |
| 1.10 | Bảng phong cách đã duyệt | | |
| 1.10b | Hai file nhạc trong `nhac/` đọc được | | |
| 1.11 | Clip thử chạy hết quy trình tới bản nháp | | |

Báo chủ kênh: cổng 1 mở khi mọi dòng là "Xong" và họ duyệt clip thử. Chưa bật tự đăng và chưa tạo lịch tự chạy ở skill này; việc đó làm sau khi duyệt kế hoạch tháng đầu (xem bảng chế độ trong `ti-dieu-phoi`).

## Lỗi thường gặp

- Hỏi dồn nhiều câu một lúc: chủ kênh trả lời thiếu.
- Tạo Sheet thứ hai khi chạy lại skill: luôn tìm file cũ trước.
- Đánh dấu "Xong" vì "chắc là được" mà không chạy phép kiểm.
- Ghi tên kênh hay từ cấm vào file trong repo.
