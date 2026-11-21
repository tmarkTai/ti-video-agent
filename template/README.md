# Dự án mẫu clip "Phải mua bảo hiểm kêu Ti"

Đây là khuôn cho mọi clip của kênh: dọc 1080×1920, 30 khung/giây, 30–90 giây.
Mỗi clip thật = **chép cả thư mục này** thành thư mục mới, bỏ cảnh quay vào `media/`,
rồi sửa **dữ liệu** (thời gian, chữ, toạ độ) — không phải viết lại giao diện.

Bảng phong cách (phông, màu, luật dùng) nằm ở Drive:
`FWD/Doi_Agent_Video/bang-phong-cach.md`.

## Chạy

```bash
npx hyperframes preview --background   # mở Studio để xem và sửa
npx hyperframes check                  # kiểm lỗi (phải 0 lỗi)
npx hyperframes render --quality draft --output ban-nhap.mp4
npx hyperframes render --quality delivery --output ban-dang.mp4
```

## Cảnh quay (thư mục `media/`)

Bỏ file quay vào `media/` (vd. `media/canh-1.mp4`). Thư mục này **không lên git**
(chỉ có `.gitkeep`). Clip mẫu dùng `media/canh-1.mp4` (đường phố) và
`media/canh-2.mp4` (màn hình bài thi) — máy khác cần tự chép hai file này vào mới xem được.

## Các track trên timeline Studio

| Track | Là gì | Sửa ở đâu |
| --- | --- | --- |
| 0 | Cảnh quay (A-roll) | `index.html`: thẻ `<video>` |
| 1 | Che vùng nhạy cảm | `index.html`: các khối `compositions/cover.html` |
| 2 | Thẻ: tiêu đề mở, số liệu, thẻ kết | `index.html`: `title`, `stat-card`, `endcard` |
| 3 | Người que Ti | `index.html`: các khối `compositions/stickman.html` |
| 4 | Phụ đề (một track duy nhất) | `compositions/captions.html` |
| 10 | Âm thanh | `index.html`: thẻ `<audio>` |

Trên Studio: kéo/cắt đoạn để đổi thời gian; con mắt để tạm ẩn; mọi chỉnh khác sửa
trong `data-variable-values` của khối đó.

## Các nút chỉnh

Mỗi khối trong `index.html` có `data-start` (giây bắt đầu), `data-duration` (dài bao lâu)
và `data-variable-values` (nội dung). Nhớ chỉnh `data-duration` của `#root` bằng độ dài clip.

### 1. Cảnh quay
- `src` — file trong `media/`.
- `data-media-start` — bắt đầu lấy từ giây thứ mấy của file gốc.
- `data-start`, `data-duration` — đặt lên timeline ở đâu, dài bao lâu.
- Mỗi `<video>` có một `<audio>` cùng `src`/thời gian đi kèm (track 10) để giữ tiếng.
  `data-volume`: 1 = giữ nguyên, 0.6 = nhỏ lại, 0 = tắt.

### 2. Tiêu đề vàng mở clip — `compositions/title.html`
- `tieu_de` — câu hỏi/câu móc. Đặt `[ ]` quanh cụm cần nhấn: `"…từ [số 0] — được không?"`.
- `nhan` — nhãn nhỏ phía trên, vd. `"Ti · Ngày 12"`. Để `""` nếu không cần.
- Giữ trên màn hình ≥ 4 giây với câu ~12 chữ (máy kiểm sẽ nhắc nếu ngắn quá).

### 3. Thẻ số liệu — `compositions/stat-card.html`
- `so` — con số (đếm từ 0 lên); `so_le` — số chữ số sau dấu phẩy (0–2).
- `truoc_so` — chữ trước số ("Hơn", "Gần"); `sau_so` — đơn vị ("%", "ngày", "triệu").
- `nhan` — một câu ngắn giải thích (≤ 8 chữ).
- `nguon` — **bắt buộc**: "Nguồn: …". Không có nguồn thì không dùng thẻ số liệu.

### 4. Người que Ti — `compositions/stickman.html`
- `tu_the` — `dung-ke` (đứng kể), `chi-tay` (chỉ tay), `vay` (vẫy), `gai-dau` (gãi đầu), `mung` (giơ tay mừng).
- `ben` — `trai` (góc trái dưới), `phai` (góc phải dưới, tự lật để chỉ vào giữa), `giua`.
- `cao` — chiều cao px (mặc định 300); `cach_day` — cách mép dưới (mặc định 380, không nhỏ hơn).
- Đổi tư thế = thêm một khối mới nối tiếp trên track 3.
- Sửa hình người que: sửa `tools/ve-nguoi-que.mjs` rồi chạy `node tools/ve-nguoi-que.mjs`
  (tự cập nhật 5 file `assets/stickman/*.svg`, icon đầu `dau.svg`, và hai composition).

### 5. Che vùng nhạy cảm — `compositions/cover.html`
- `x`, `y`, `rong`, `cao` — hình chữ nhật cần che, tính bằng px trên khung 1080×1920
  (góc trên trái là 0,0). Lấy toạ độ bằng cách mở một khung hình trong Studio.
- `kieu` — `khoi` (khối mực viền vàng: đề thi, màn hình nội bộ, mã QR, số tài khoản)
  hoặc `dau` (đầu người que — dùng che mặt; tự phủ trọn hình chữ nhật).
- `chu` — chữ nhỏ trên khối, vd. `"Đề thi — đã che"`; `""` để trống.
- `data-start`/`data-duration` phải **phủ trọn** đoạn có nội dung nhạy cảm (bắt đầu sớm hơn
  hoặc bằng lúc nội dung xuất hiện). Khối che hiện ngay, không mờ dần — không bao giờ làm mờ.
- Nội dung chạy/trượt trong khung thì che rộng ra cho chắc, hoặc thêm nhiều khối nối tiếp.

### 6. Phụ đề — `compositions/captions.html`
Nạp lời chép (định dạng `{segments:[{start,end,text,words:[{start,end,text,p}]}]}`,
thời gian tính từ đầu clip):

```bash
node tools/nap-phu-de.mjs data/phu-de.json --tu-khoa "học lại, 90 ngày"
```

- Tự chia nhóm 2–4 từ (≤ 15 ký tự), không cắt đôi cụm từ khoá, ngắt ở dấu câu và chỗ nghỉ.
- Từ khoá tô vàng: lấy từ `tu_khoa` trong file JSON và/hoặc `--tu-khoa`.
- Máy in ra các từ chép chưa chắc (độ chắc < 0.6) — nghe lại và sửa tay.
- Sửa tay sau khi nạp: mở `captions.html`, mỗi dòng `<p class="cg">` là một nhóm;
  `data-s`/`data-e` là giây bắt đầu/kết thúc; `<b>` = từ vàng, `<span>` = từ thường.
- Mẫu: `data/phu-de-mau.json`.

### 7. Thẻ kết — `compositions/endcard.html`
- `loi_moi` (mặc định "Theo dõi Ti"), `dong_phu` (một dòng ngắn), `ten_kenh`.
- Đặt cùng người que `vay` (vẫy) ở `ben: "giua"`, `cao: 420`.
- Giữ ≥ 3 giây.

## Lớp trên/dưới

Cảnh quay < khối che < thẻ < người que < phụ đề (đặt bằng CSS trong `index.html`:
`lop-che`, `lop-the`, `lop-nguoi-que`, `lop-phu-de`). Số track chỉ để hiển thị trong Studio.

## Vùng an toàn

Chữ nằm trong y 288–1246; x 120–880 ở nửa trên, x 120–780 khi xuống dưới y=840 (cột nút
TikTok bên phải). Các composition đã tự giữ đúng vùng này; `npx hyperframes check` sẽ báo
`outside_safe_zone` nếu chữ mới bị tràn ra.

## Phông chữ

Be Vietnam Pro (SemiBold 600, ExtraBold 800, Black 900) nằm sẵn trong `assets/fonts/`
(giấy phép OFL, xem `OFL.txt`) — dựng hình không cần mạng, đủ dấu tiếng Việt.
