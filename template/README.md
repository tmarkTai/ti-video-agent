# Dự án mẫu clip dọc (HyperFrames)

Khuôn dựng clip dọc **1080×1920, 30 khung/giây**, dài 15–90 giây, gồm:

- tiêu đề mở clip (mặc định chữ vàng);
- cảnh quay (A-roll), có zoom nhấn (punch-in);
- phụ đề theo nhóm 2–4 từ, tô màu nhấn cho từ khoá;
- thẻ số liệu;
- nhân vật người que của kênh với 5 tư thế;
- khối che vùng nhạy cảm;
- thẻ kết "Theo dõi".

Mỗi clip thật: **chép cả thư mục này** sang thư mục mới, bỏ media vào `media/`, sửa **dữ liệu** trong
`data/`, rồi chạy công cụ. Không phải viết lại giao diện.

Nội dung mẫu (kênh "Kênh Mẫu Hư Cấu", nhân vật "Bin") là hư cấu, chỉ để xem khuôn chạy.

## Chạy nhanh (máy mới)

Cần Node ≥ 18 và ffmpeg.

```bash
node tools/tao-media-mau.mjs && node tools/nap-cat.mjs && node tools/nap-phu-de.mjs data/phu-de-mau.json && npx hyperframes lint
```

Bốn lệnh trên lần lượt:

1. Tạo media giả.
2. Dựng `index.html` từ `data/cat.json`.
3. Nạp phụ đề mẫu.
4. Kiểm lỗi (phải ra 0 lỗi).

Sau đó:

```bash
npx hyperframes preview                     # mở Studio để xem và sửa
npx hyperframes check --snapshots           # kiểm kỹ + chụp vài khung hình
npx hyperframes render --quality draft --output ban-nhap.mp4
node --test tools/*.test.mjs                # tự kiểm các công cụ
```

## Quy trình một clip thật

1. Chép thư mục, đặt media vào `media/`:
   - cảnh quay `.mp4` (tiếng máy quay **không dùng**);
   - lời đọc **một file riêng** `media/loi.wav`;
   - nhạc nền tuỳ chọn `media/nhac.mp3`.
2. Sửa `data/kenh.json` một lần cho kênh (xem [Nhận diện kênh](#nhận-diện-kênh--datakenhjson)).
3. Viết `data/cat.json` (xem [Danh sách cắt](#danh-sách-cắt--datacatjson)), rồi chạy `node tools/nap-cat.mjs`.
4. Chép lời từ `media/loi.wav` ra JSON, rồi chạy `node tools/nap-phu-de.mjs data/phu-de.json`.
5. Chạy `npx hyperframes check --snapshots` và xem ảnh chụp.
6. Sửa nhỏ trong Studio. Muốn dựng lại từ đầu thì sửa `data/` rồi chạy lại bước 3–4.

Chạy lại `nap-cat` sẽ **ghi đè** mọi khối giữa các dấu `CAT:BAT-DAU … / CAT:KET-THUC …` trong
`index.html`. Sửa tay trong Studio ở các khối đó sẽ mất khi chạy lại. Chạy lại `nap-phu-de` cũng
ghi đè phụ đề.

## Các track trên timeline

| Track | Là gì | Sinh từ | Sửa ở đâu |
| --- | --- | --- | --- |
| 0 | Cảnh quay — mỗi đoạn một clip, **tắt tiếng** | `cat.json → video` | `index.html`: `<video id="canh-N">` |
| 1 | Khối che vùng nhạy cảm | `cat.json → covers` | `index.html`: `che-N` (`compositions/cover.html`) |
| 2 | Thẻ: tiêu đề mở, số liệu, thẻ kết | `cat.json → title, stat, endcard` | `index.html`: `title`, `stat-card`, `endcard` |
| 3 | Nhân vật người que | `cat.json → stickman` (+ 1 cái vẫy tay ở thẻ kết) | `index.html`: `nq-N` (`compositions/stickman.html`) |
| 4 | Phụ đề (một track duy nhất) | `nap-phu-de` | `compositions/captions.html` |
| 10 | Lời đọc `media/loi.wav` | `cat.json → voice` | `index.html`: `<audio id="loi">` |
| 11 | Nhạc nền `media/nhac.mp3` (tuỳ chọn) | `cat.json → music` | `index.html`: `<audio id="nhac">` |

**Lớp trên/dưới** (đặt bằng CSS, không theo số track), từ dưới lên:

1. cảnh quay;
2. khối che;
3. thẻ;
4. người que;
5. phụ đề.

Cảnh quay và khối che nằm chung trong khung `#khung-quay` (khung này không có thời gian) nên zoom
cùng nhau.

**Tiếng:** chỉ có lời (track 10) và nhạc (track 11). Thẻ `<video>` luôn `muted`, và không có thẻ
`<audio>` nào lấy tiếng máy quay.

## Công cụ

Tất cả nằm trong `tools/` và là JavaScript thuần chạy bằng Node (không cần cài gói).
Dữ liệu sai thì công cụ **thoát mã 2** và in lỗi tiếng Việt, chưa ghi gì.

### `tools/tao-media-mau.mjs` — media giả cho máy mới

```bash
node tools/tao-media-mau.mjs            # chỉ tạo file còn thiếu
node tools/tao-media-mau.mjs --ghi-de   # tạo lại hết
```

Dùng ffmpeg tổng hợp các file sau:

| File | Độ dài | Nội dung |
| --- | --- | --- |
| `media/mau-1.mp4` | 12 s | nền chuyển màu, có khối chạy |
| `media/mau-2.mp4` | 10 s | "tờ giấy" có dòng kẻ cuộn dần |
| `media/loi.wav` | 21 s | tín hiệu giống giọng |
| `media/nhac.mp3` | 21 s | hợp âm nhỏ |

Không có ffmpeg thì thoát mã 2.

### `tools/nap-cat.mjs` — dựng `index.html` từ danh sách cắt

```bash
node tools/nap-cat.mjs                          # đọc data/cat.json + data/kenh.json
node tools/nap-cat.mjs data/cat-tap-12.json     # file cắt khác
node tools/nap-cat.mjs --kenh data/kenh-b.json  # file kênh khác
node tools/nap-cat.mjs --kiem                   # chỉ kiểm dữ liệu, không ghi
```

Công cụ:

- Ghi các khối `canh-quay`, `che`, `the`, `nguoi-que`, `phu-de`, `am-thanh` và `punch-in`.
- Đặt `data-duration` của `#root` bằng `duration`.
- Chạy hai lần cho cùng một kết quả.
- Thiếu file lời hoặc nhạc: chỉ cảnh báo và bỏ thẻ `<audio>` đó, dự án vẫn lint và render được.
- Thiếu file cảnh quay: báo lỗi.

### `tools/nap-phu-de.mjs` — nạp lời chép vào phụ đề

```bash
node tools/nap-phu-de.mjs data/phu-de.json [--tu-khoa "học lại, 90 ngày"] [--toi-da 4] [--ky-tu 15]
```

| Tuỳ chọn | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `--tu-khoa "a, b"` | — | thêm từ khoá tô màu nhấn (cộng với `tu_khoa` trong file) |
| `--toi-da N` | 4 | tối đa N từ một nhóm (≥ 1) |
| `--ky-tu N` | 15 | tối đa N ký tự một nhóm, tính cả dấu cách (≥ 4) |

Định dạng file vào (thời gian tính bằng giây từ đầu clip):

```json
{ "tu_khoa": ["học lại", "90 ngày"],
  "segments": [ { "start": 4.05, "end": 5.95, "text": "…",
                  "words": [ { "start": 4.05, "end": 4.15, "text": "Bốn", "p": 0.98 } ] } ] }
```

Cách công cụ làm việc:

- **Lọc và sắp từ.** Sắp từ theo `start`. Bỏ từ có thời gian không phải số hoặc `end < start`.
- **Chia nhóm.** Ngắt ở dấu câu (kể cả `…` và ngoặc kép cong `“ ”`) và ở chỗ nghỉ > 0.35 s.
  Nhóm chỉ có 1 từ được gộp vào nhóm trước nếu không vượt `--toi-da` và `--ky-tu`.
- **Cụm từ khoá.**
  - Chỉ tô khi cả cụm nằm trong **một đoạn** và các từ cách nhau ≤ 0.6 s.
  - Cụm được giữ liền một nhóm. Cụm dài hơn sức chứa một nhóm thì được chia.
- **Lời chép rỗng** (không có từ hợp lệ): để **trống** khối phụ đề, cảnh báo, thoát 0.
- **Từ máy chép chưa chắc** (độ chắc `p` < 0.6): in ra để nghe lại.
- **Ký tự đặc biệt.** Chữ có `$&`, `$1`, `<`, `&` được giữ nguyên, không làm hỏng file.

### `tools/ve-nguoi-que.mjs` — vẽ lại nhân vật người que

```bash
node tools/ve-nguoi-que.mjs
```

Sinh các file `assets/stickman/{dung_ke,chi_tay,vay,gai_dau,gio_tay,dau}.svg` và chèn hình vào
`compositions/stickman.html` và `compositions/cover.html`. Muốn đổi dáng nhân vật thì sửa số đo
trong file này rồi chạy lại.

### Tự kiểm

```bash
node --test tools/*.test.mjs
```

## Danh sách cắt — `data/cat.json`

Thời gian tính bằng giây trên timeline clip. Toạ độ tính bằng px trên khung 1080×1920, góc trên
trái là (0, 0).

```json
{
  "duration": 20.5,
  "tap": 1,
  "video":   [ { "src": "media/mau-1.mp4", "in": 0, "out": 11.5, "at": 0 },
               { "src": "media/mau-2.mp4", "in": 1, "out": 10, "at": 11.5 } ],
  "voice":   { "src": "media/loi.wav" },
  "music":   { "src": "media/nhac.mp3", "level_db": -19 },
  "punchIn": [ { "start": 6, "end": 8.4, "scale": 1.25, "x": 540, "y": 900 } ],
  "covers":  [ { "start": 11.5, "end": 17.5, "box": [0, 176, 1080, 1560], "kind": "hinh", "label": "Đề thi — đã che" } ],
  "stickman":[ { "start": 4.05, "end": 6, "pose": "dung_ke", "side": "left" } ],
  "title":   { "text": "Ở tuổi 40, mình bắt đầu lại từ số 0 — được không?", "highlight": "số 0", "start": 0, "end": 4.05 },
  "stat":    { "value": 90, "unit": "ngày", "label": "Mình tự cho để thử lại", "source": "Nguồn: số liệu mẫu", "start": 8.5, "end": 11.5 },
  "endcard": { "start": 17.3 },
  "captions":{ "day_phu_de": 692, "co_chu": 76 }
}
```

**Chung**

| Trường | Bắt buộc | Luật |
| --- | --- | --- |
| `duration` | có | 0 < giây ≤ 600; thành `data-duration` của `#root` |
| `tap` | không | số tập; điền vào `{n}` của `nhan_tap` |

**Cảnh quay, tiếng, zoom**

| Trường | Bắt buộc | Luật |
| --- | --- | --- |
| `video[]` | có, ≥ 1 | `src` phải có file. `0 ≤ in < out` (giây trong file gốc). `at` = giây đặt lên timeline. `at + (out − in) ≤ duration`. Các đoạn **không chồng nhau** và phải **phủ kín 0..duration**, không hở chỗ nào (chỗ hở sẽ ra màn hình đen; `nap-cat` báo lỗi và chỉ ra chỗ hở). Cảnh chỉ có tiếng vẫn cần bên gọi cấp một đoạn hình phủ thời gian đó |
| `voice` | không | `{src}`, hoặc `null`. Phát từ 0 (hoặc `voice.start`) tới hết clip, âm lượng 1 |
| `music` | không | `{src, level_db?}`, hoặc `null`. `level_db` từ −30 tới −12, mặc định **−19** (thấp hơn lời ~19 dB). Lên dần 0.5 s ở đầu, xuống dần 1.5 s ở cuối, cắt đúng độ dài clip. **Khuôn không lặp nhạc**: bên gọi phải tự nối/lặp file nhạc cho đủ dài trước khi đưa vào |
| `punchIn[]` | không | `scale` 1–2, tâm zoom `x` 0–1080, `y` 0–1920. Các lần zoom không chồng nhau. Vào/ra 0.15 s |

**Che và người que**

| Trường | Bắt buộc | Luật |
| --- | --- | --- |
| `covers[]` | không | `box` = `[x, y, rộng, cao]`, phải nằm trong 0..1080 × 0..1920; `null` = che **cả khung** (0, 0, 1080, 1920). Toạ độ tính trên khung cảnh quay chưa zoom; khối che nằm trong khung zoom nên khi punch-in nó phóng to cùng cảnh quay và vẫn che đúng vùng đó. `kind` là `hinh` (khối màu nền, viền màu nhấn) hoặc `dau` (đầu người que, dùng che mặt). `label` là chữ nhỏ, `""` để trống |
| `stickman[]` | không | `pose` là `dung_ke`, `chi_tay`, `vay`, `gai_dau` hoặc `gio_tay`. `side` là `left`, `right` hoặc `center`. `height` 200–900, không bắt buộc (mặc định 300) |

**Thẻ và phụ đề**

| Trường | Bắt buộc | Luật |
| --- | --- | --- |
| `title` | không | `text` không chứa `[` `]`. `highlight` là cụm trong `text` được đặt trên nền màu nhấn. Nhãn nhỏ phía trên tự ghép từ `kenh.json` |
| `stat` | không | `value` là số; `source` **bắt buộc**. Không bắt buộc: `unit`, `label`, `prefix` (chữ trước số), `decimals` (0–2) |
| `endcard` | không | Hiện từ `start` tới hết clip. Tự thêm người que vẫy tay góc phải (tắt bằng `"stickman": false`) |
| `captions` | không | `day_phu_de`, `co_chu` (xem [Biến](#biến-của-từng-thành-phần)) |

Mọi `start`/`end` đều phải thoả `0 ≤ start < end ≤ duration`.

## Nhận diện kênh — `data/kenh.json`

```json
{ "ten_kenh": "Kênh Mẫu Hư Cấu", "nhan_tap": "Ngày {n}", "loi_keu_goi": "Theo dõi Bin",
  "dong_phu_endcard": "Kể thật, mỗi ngày một chút.", "ten_nhan_vat": "Bin" }
```

| Trường | Đi vào đâu |
| --- | --- |
| `ten_kenh` | thẻ kết, dòng nhỏ trên cùng |
| `nhan_tap` | nhãn trên tiêu đề; `{n}` được thay bằng `tap` |
| `loi_keu_goi` | thẻ kết, chữ lớn trên dải màu nhấn |
| `dong_phu_endcard` | thẻ kết, dòng dưới dải màu nhấn (nên ≤ 6 chữ để kịp đọc) |
| `ten_nhan_vat` (không bắt buộc) | ghép trước nhãn tập: `Bin · Ngày 1` |

### Màu kênh (không bắt buộc)

Thêm các khoá màu vào `data/kenh.json`, mỗi khoá là mã `#RRGGBB`, rồi chạy `node tools/nap-cat.mjs`.
Thiếu khoá nào thì khoá đó giữ màu mặc định. Không có khoá nào thì clip giống hệt bảng màu gốc.

| Khoá | Mặc định | Dùng cho |
| --- | --- | --- |
| `mau_nhan` | `#FFD23F` (vàng) | từ khoá trong phụ đề, con số thẻ số liệu, nền cụm nhấn của tiêu đề, viền khối che, dải nhấn (thẻ số liệu, thẻ kết, nút), nét nhấn của người que (sóng vẫy tay, dấu hỏi, tia mừng) |
| `mau_chu` | `#FFF8EA` (kem) | chữ phụ đề, chữ thường trên thẻ, mặt và quầng sáng người que, nhãn nhỏ trên tiêu đề |
| `mau_nen` | `#15171C` (mực) | nền thẻ, khối che, nền thẻ kết, viền chữ, nét người que, chữ trên dải nhấn |
| `mau_tieu_de` | = `mau_nhan` | chữ tiêu đề mở clip, trừ cụm nhấn |

Ví dụ chữ trắng, chỉ nhấn màu cam:

```json
{ "mau_chu": "#FFFFFF", "mau_nen": "#15171C", "mau_nhan": "#E87722", "mau_tieu_de": "#FFFFFF" }
```

**Cách hoạt động.**
- Mặc định nằm trong `style.css`, dưới dạng biến `--mau-nhan`, `--mau-chu`, `--mau-nen`, `--mau-tieu-de`.
- `nap-cat` ghi khối `<style id="mau-kenh">` (giữa dấu `CAT:… mau`) trong `index.html`, đè lên các biến đó.
- Mọi thành phần chỉ dùng các biến này, nên không phải sửa composition.

**Kiểm tra.**
- Mã màu sai dạng: `nap-cat` thoát mã 2.
- Độ tương phản dưới 4.5:1 thì `nap-cat` chỉ **cảnh báo**, vẫn ghi file. Các cặp được kiểm:
  - `mau_chu` trên `mau_nen`;
  - `mau_nhan` trên `mau_nen`;
  - `mau_tieu_de` trên `mau_nen`.

**File SVG độc lập.** Các file trong `assets/stickman/` (dùng cho Canva, thumbnail…) luôn mang màu
mặc định. Hình người que trong clip thì đổi theo màu kênh.

## Biến của từng thành phần

Sửa trong Studio (bảng biến của khối), hoặc trong `data-variable-values` của khối trong `index.html`.

**Phụ đề** — `compositions/captions.html`, khối `captions`

| Biến | Mặc định | Cho phép | Ý nghĩa |
| --- | --- | --- | --- |
| `day_phu_de` | 692 | 692–1400 | đáy dải phụ đề cách mép dưới (px). 692 = ngay trên chỗ người que; 1400 = gần trên cùng vùng an toàn |
| `co_chu` | 76 | 56–96 | cỡ chữ (px). Nhóm quá dài tự thu nhỏ (không dưới 48 px) để luôn một dòng |

Trong cả khoảng cho phép, chữ vẫn nằm trong vùng an toàn. Giá trị ngoài khoảng bị kéo về mép gần nhất.

**Tiêu đề mở** — `compositions/title.html`

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `tieu_de` | câu mẫu | đặt `[ ]` quanh cụm cần nhấn |
| `nhan` | `Ngày 1` | nhãn nhỏ phía trên; `""` để ẩn |

Câu ~12 chữ cần giữ ≥ 4 giây.

**Thẻ số liệu** — `compositions/stat-card.html`

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `so` | 90 | con số, đếm từ 0 lên |
| `so_le` | 0 | số chữ số thập phân, 0–2 |
| `truoc_so` | `""` | chữ trước số |
| `sau_so` | `ngày` | đơn vị |
| `nhan` | câu mẫu | câu giải thích, ≤ 8 chữ |
| `nguon` | `Nguồn: số liệu mẫu` | **bắt buộc ghi nguồn thật** |

**Người que** — `compositions/stickman.html`

| Biến | Mặc định | Cho phép | Ý nghĩa |
| --- | --- | --- | --- |
| `tu_the` | `dung_ke` | `dung_ke`, `chi_tay`, `vay`, `gai_dau`, `gio_tay` | tư thế |
| `ben` | `left` | `left`, `right` (tự lật để quay vào giữa), `center` | chỗ đứng |
| `cao` | 300 | 200–900 | chiều cao (px) |
| `cach_day` | 380 | 380–1400 | cách mép dưới (px); không nhỏ hơn 380 để tránh chữ của nền tảng |

**Khối che** — `compositions/cover.html`

| Biến | Mặc định | Cho phép | Ý nghĩa |
| --- | --- | --- | --- |
| `x`, `y` | 120, 300 | 0–1080, 0–1920 | góc trên trái (px) |
| `rong`, `cao` | 840, 900 | 10–1080, 10–1920 | kích thước (px) |
| `kieu` | `hinh` | `hinh`, `dau` | kiểu che |
| `chu` | `Đã che` | — | chữ nhỏ trên khối |

Khối che có góc vuông, **đục hoàn toàn** suốt thời gian hiện, không mờ dần. Viền màu nhấn vẽ **bên
ngoài** hình chữ nhật.

**Thẻ kết** — `compositions/endcard.html`

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `loi_moi` | `Theo dõi kênh` | chữ lớn |
| `dong_phu` | `Mỗi ngày một chút.` | dòng nhỏ |
| `ten_kenh` | `Tên kênh` | tên kênh |
| `nut` | `Bấm theo dõi để xem tiếp` | chữ trong nút; `""` để ẩn |

`nap-cat` điền `loi_moi`, `dong_phu` và `ten_kenh` từ `kenh.json`.

## Sửa trong Studio (cho người không rành code)

Mở bằng `npx hyperframes preview`, rồi:

- **Đổi chữ, con số, tư thế:** bấm vào khối trên timeline. Bảng **biến** hiện bên phải, sửa trực
  tiếp (danh sách chọn cho tư thế, kiểu che…).
- **Đổi thời gian:** kéo hai đầu khối trên timeline để kéo dài hoặc rút ngắn. Kéo cả khối để dời.
- **Tạm ẩn một lớp:** bấm con mắt ở đầu track.
- **Che thêm một chỗ:**
  1. Dừng ở khung hình cần che, đọc toạ độ chuột (px).
  2. Thêm một mục vào `covers` trong `data/cat.json`.
  3. Chạy lại `node tools/nap-cat.mjs`.
- **Sửa một chữ phụ đề:** mở `compositions/captions.html`. Mỗi dòng `<p class="cg">` là một nhóm;
  `data-s`/`data-e` là giây bắt đầu/kết thúc; `<b>` là từ tô màu nhấn, `<span>` là từ thường.
- **Thấy chữ đỏ báo lỗi:** chạy `npx hyperframes check`, đọc dòng đầu tiên, sửa đúng chỗ đó.
- **Sửa nhiều:** sửa `data/` rồi chạy lại công cụ, dễ hơn và không sót.

## Vùng an toàn

Chữ nằm trong y 288–1246:

- nửa trên: x 120–888;
- dưới y = 840: x 120–780, chừa cột nút của nền tảng bên phải.

Các thành phần đã tự giữ vùng này. `npx hyperframes check` báo `outside_safe_zone` nếu chữ mới bị
tràn ra.

## Phần mềm đi kèm

- **Phông Be Vietnam Pro** (SemiBold 600, ExtraBold 800, Black 900) trong `assets/fonts/`, giấy
  phép SIL OFL 1.1 (`assets/fonts/OFL.txt`).
- **GSAP 3.15.0** trong `assets/vendor/gsap.min.js`, ghim cố định, không tải từ mạng. Giấy phép
  "Standard License" của GreenSock (https://gsap.com/standard-license): miễn phí, kể cả dùng
  thương mại. Muốn nâng phiên bản thì thay file này và ghi lại số phiên bản ở đây.
- **HyperFrames CLI** được ghim `hyperframes@0.9.77` trong `package.json`.

## Giới hạn đã biết

- **Không có tiếng máy quay.** Lời phải là một file riêng `media/loi.wav`, đã khớp thời gian với
  timeline clip (bắt đầu ở giây 0, hoặc đặt `voice.start`). Công cụ không tự căn lời với hình.
- **Nhạc không tự hạ khi có lời** (không ducking). Nhạc được giữ cố định ~19 dB dưới lời.
- **Khuôn không lặp nhạc.** Bên gọi phải tự nối hoặc lặp file nhạc cho đủ dài trước khi đưa vào.
  Nhạc ngắn hơn clip thì phần cuối sẽ im.
- **Cảnh quay phải phủ kín cả clip.** Mọi khoảng 0..duration đều cần một đoạn hình, kể cả cảnh chỉ
  có tiếng. `nap-cat` báo lỗi khi có chỗ hở.
- **Khối che không bám theo chuyển động.** Khối đứng yên theo toạ độ, nên nội dung chạy trong
  khung cần che rộng ra hoặc chia nhiều khối nối tiếp. Khối che zoom cùng cảnh quay khi punch-in.
- **Toạ độ `box` tính trên khung trước khi zoom.** Khối che phóng to cùng cảnh quay, nên vùng nhạy
  cảm vẫn bị che trong lúc punch-in. Khối và nhãn trên khối cũng to lên theo.
- **Phụ đề luôn một dòng.** Nhóm dài sẽ tự thu nhỏ chữ, không dưới 48 px. Nhóm quá dài
  thì nên giảm `--ky-tu` hoặc `--toi-da`.
- **Phụ đề đặt cao có thể đè thẻ hoặc nhãn che.** Đẩy `day_phu_de` lên cao (vd. 1400) có thể đè
  lên tiêu đề, thẻ số liệu hoặc chữ trên khối che cùng thời điểm. `check` báo `content_overlap`.
  Khi đó dời thời gian, hoặc hạ `day_phu_de`.
- **Câu tiêu đề không được chứa `[` `]`.** Chỉ nhấn được một cụm `highlight`, ở lần xuất hiện
  đầu tiên.
- **Sửa tay bị ghi đè.** Sửa trong Studio ở các khối do `nap-cat` sinh ra sẽ mất khi chạy lại
  `nap-cat`. Sửa tay phụ đề sẽ mất khi chạy lại `nap-phu-de`.
- **Màu kênh chỉ đổi trong clip.** Các file `assets/stickman/*.svg` giữ màu mặc định. `color-mix`
  (dùng cho dải mờ sau tiêu đề và chữ nguồn) cần trình duyệt Chrome 111 trở lên; trình dựng của
  HyperFrames đáp ứng được.
- **Thẻ kết** luôn kéo tới hết clip. Chỉ có một tiêu đề, một thẻ số liệu, một thẻ kết mỗi clip.
- **Media mẫu là tín hiệu tổng hợp** (không phải giọng thật), chỉ để kiểm khuôn chạy được.
- **Lệnh kiểm chữ cấm** dùng `grep` với `\b`. Ở môi trường không UTF-8 (`LC_ALL=C`, hoặc ugrep),
  `\b` coi chữ có dấu như "tiếng", "tiêu" là ranh giới từ nên báo nhầm. Chạy với
  `LC_ALL=en_US.UTF-8 /usr/bin/grep …`.
