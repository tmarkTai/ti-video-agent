# Dự án mẫu clip dọc (HyperFrames)

Khuôn dựng clip dọc **1080×1920, 30 khung/giây**, dài 15–90 giây, gồm:

- tiêu đề mở clip (cụm nhấn trên nền màu nhấn của kênh);
- cảnh quay (A-roll), có zoom nhấn (punch-in);
- phụ đề theo nhóm 2–4 từ, tô màu nhấn cho từ khoá;
- thẻ số liệu;
- nhân vật người que của kênh với 12 tư thế, và cảnh người que trên nền màu kênh (20 đồ vật tự vẽ nét)
  cho đoạn chỉ có giọng kể;
- khối che vùng nhạy cảm;
- thẻ kết "Theo dõi";
- ảnh bìa 1080×1920 (`tools/tao-bia.mjs`), có thể làm luôn khung hình đầu của clip.

Mỗi clip thật: **chép cả thư mục này** sang thư mục mới, bỏ media vào `media/`, sửa **dữ liệu** trong
`data/`, rồi chạy công cụ. Không phải viết lại giao diện.

Nội dung mẫu (kênh "Kênh Mẫu Hư Cấu", nhân vật "Bin") là hư cấu, chỉ để xem khuôn chạy.

## Chạy nhanh (máy mới)

Cần Node ≥ 22 (như repo) và ffmpeg. `npx` tự tải HyperFrames CLI (ghim `hyperframes@0.9.77`).

**Phần cần repo mẹ.** Dựng clip (`nap-cat`, `nap-phu-de`, lint, render) chạy được với riêng thư mục
khuôn. Riêng **ảnh bìa** cần repo `video-agent-kit`:

- bộ quét từ cấm `scripts/lib/flags.mjs` — `tao-bia` luôn cần; `nap-cat` cần khi `cat.json` có `cover`;
- gói `playwright-core` (dependency của repo, có sau `npm ci` ở thư mục repo) — `tao-bia` dùng để chụp;
- Chrome của HyperFrames: `npx --yes hyperframes@0.9.77 browser ensure` (tải một lần).

Khuôn nằm ngay trong repo (`<repo>/template`) thì công cụ tự tìm. Dự án là **bản sao** ở chỗ khác
(mỗi clip một thư mục) thì chỉ đường bằng `--repo <thư mục repo>` hoặc biến môi trường
`VIDEO_AGENT_REPO=<thư mục repo>`. Không tìm được thì công cụ thoát mã 2 và in đúng câu hướng dẫn này.

```bash
node tools/tao-media-mau.mjs && node tools/nap-cat.mjs && node tools/nap-phu-de.mjs data/phu-de-mau.json && npx hyperframes lint
```

Bốn lệnh trên lần lượt:

1. Tạo media giả.
2. Dựng `index.html` từ `data/cat.json`.
3. Nạp phụ đề mẫu.
4. Kiểm lỗi (phải ra 0 lỗi, 0 cảnh báo).

Sau đó:

```bash
npx hyperframes preview                     # mở Studio để xem và sửa (mỗi hàng timeline có nhãn tiếng Việt)
npx hyperframes check --snapshots           # kiểm kỹ + chụp vài khung hình
npx hyperframes render --quality draft --output ban-nhap.mp4
node --test tools/*.test.mjs                # tự kiểm các công cụ (cần repo mẹ cho phần ảnh bìa)
```

## Quy trình một clip thật

1. Chép thư mục, đặt media vào `media/`:
   - cảnh quay `.mp4` (tiếng máy quay **không dùng**);
   - lời đọc **một file riêng** `media/loi.wav`;
   - nhạc nền tuỳ chọn `media/nhac.mp3`.
   Mọi `src` phải nằm **trong** thư mục dự án (thường là `media/…`): đường tuyệt đối, `../` hay liên kết
   trỏ ra ngoài đều bị từ chối, vì chép dự án sang máy khác sẽ vỡ.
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
| 5 | Cảnh người que (nền màu kênh, hoặc đè cảnh quay) | `cat.json → scenes` | `index.html`: `canh-nen-N` (`compositions/canh-nen.html`) |
| 6 | Ảnh bìa làm khung hình 0 (đúng 1 khung) | `cat.json → cover.asFirstFrame` | `index.html`: `bia` (`compositions/bia.html`) |
| 7 | Dòng tiến độ nghề (dải nhỏ góc trên, thẻ to 2 s cuối khi `cuoi`) | `cat.json → tien_do` | `index.html`: `tien-do` (`compositions/tien-do.html`) |
| 10 | Lời đọc `media/loi.wav` | `cat.json → voice` | `index.html`: `<audio id="loi">` |
| 11 | Nhạc nền `media/nhac.mp3` (tuỳ chọn) | `cat.json → music` | `index.html`: `<audio id="nhac">` |
| 12 | Tiếng hiệu ứng `media/hieu-ung.wav` (tuỳ chọn) | `cat.json → sfx` (file do `scripts/am-thanh.mjs` của repo ghi) | `index.html`: `<audio id="hieu-ung">` |

**Lớp trên/dưới** (đặt bằng CSS, không theo số track), từ dưới lên:

1. cảnh quay;
2. khối che;
3. cảnh người que (`scenes`);
4. thẻ;
5. người que;
6. phụ đề;
7. ảnh bìa (chỉ khung 0).

Cảnh quay và khối che nằm chung trong khung `#khung-quay` (khung này không có thời gian) nên zoom
cùng nhau.

**Tiếng:** chỉ có lời (track 10), nhạc (track 11) và tiếng hiệu ứng (track 12, tuỳ chọn). Thẻ `<video>` luôn `muted`, và không có thẻ
`<audio>` nào lấy tiếng máy quay.

## Công cụ

Tất cả nằm trong `tools/` và là JavaScript thuần chạy bằng Node. Không cần cài gói, trừ `tao-bia`
(cần `playwright-core` và bộ quét từ cấm của repo mẹ — xem [Chạy nhanh](#chạy-nhanh-máy-mới)).
Dữ liệu sai, thiếu repo / phần mềm thì công cụ **thoát mã 2** và in lỗi tiếng Việt, chưa ghi gì.
`npm run cat`, `npm run phu-de`, `npm run bia`, `npm test` là lối tắt của các lệnh dưới.

### `tools/tao-media-mau.mjs` — media giả cho máy mới

```bash
node tools/tao-media-mau.mjs            # chỉ tạo file còn thiếu
node tools/tao-media-mau.mjs --ghi-de   # tạo lại các file mau-* (không đụng media thật)
```

Dùng ffmpeg tổng hợp các file sau:

| File | Độ dài | Nội dung |
| --- | --- | --- |
| `media/mau-1.mp4` | 12 s | nền chuyển màu, có khối chạy |
| `media/mau-2.mp4` | 10 s | "tờ giấy" có dòng kẻ cuộn dần |
| `media/mau-loi.wav` | 21 s | tín hiệu giống giọng |
| `media/mau-nhac.mp3` | 21 s | hợp âm nhỏ |

Tên file mẫu luôn bắt đầu bằng `mau-` nên không bao giờ trùng (và không ghi đè) media thật như
`loi.wav`, `nhac.mp3`. Không có ffmpeg thì thoát mã 2.

### `tools/nap-cat.mjs` — dựng `index.html` từ danh sách cắt

```bash
node tools/nap-cat.mjs                          # đọc data/cat.json + data/kenh.json
node tools/nap-cat.mjs data/cat-tap-12.json     # file cắt khác
node tools/nap-cat.mjs --kenh data/kenh-b.json  # file kênh khác
node tools/nap-cat.mjs --kiem                   # chỉ kiểm dữ liệu, không ghi
node tools/nap-cat.mjs --repo ~/duong/toi/repo  # bản sao ngoài repo, có cover (hoặc VIDEO_AGENT_REPO)
```

Công cụ:

- Ghi các khối `mau` (màu kênh), `canh-quay`, `che`, `canh-nen`, `the`, `nguoi-que`, `phu-de`, `bia`,
  `am-thanh` và `punch-in`.
- Đặt `data-duration` của `#root` bằng `duration`.
- Mỗi hàng timeline có nhãn tiếng Việt (`data-timeline-label`): "Cảnh quay 1 — tên file", "Che 2 — nhãn",
  "Người que — chỉ tay", "Cảnh nền 3 — ngồi gục", "Tiêu đề", "Thẻ số liệu", "Màn kết", "Phụ đề", "Bìa",
  "Giọng kể", "Nhạc nền".
- Chạy hai lần cho cùng một kết quả.
- Chữ người dùng (tiêu đề, nhãn, tên file) được mã hoá trong thuộc tính, nên không phá được dấu khối.
  Trước khi ghi, công cụ so lại các dấu `CAT:BAT-DAU/KET-THUC`: lệch (thiếu, trùng) thì thoát mã 2, không ghi.
- Thiếu file lời, nhạc hoặc hiệu ứng: chỉ cảnh báo và bỏ thẻ `<audio>` đó, dự án vẫn lint và render được.
- Thiếu file cảnh quay, hoặc `src` nằm ngoài thư mục dự án: báo lỗi.
- Có `cover`: quét từ cấm trong `cover.title` bằng bộ quét của repo; không tìm được repo thì thoát mã 2.

### `tools/nap-phu-de.mjs` — nạp lời chép vào phụ đề

```bash
node tools/nap-phu-de.mjs data/phu-de.json [--tu-khoa "học lại, 90 ngày"] [--toi-da 4] [--ky-tu 15] [--gap 0.35]
```

| Tuỳ chọn | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `--tu-khoa "a, b"` | — | thêm từ khoá tô màu nhấn (cộng với `tu_khoa` trong file) |
| `--toi-da N` | 4 | tối đa N từ một nhóm (≥ 1) |
| `--ky-tu N` | 15 | tối đa N ký tự một nhóm, tính cả dấu cách (≥ 4) |
| `--gap S` | 0.35 | chỉ chỗ nghỉ dài hơn S giây mới tách nhóm; khoảng lặng giả ngắn hơn (máy chép đặt giờ từng chữ lệch) không tách (≥ 0) |

Định dạng file vào (thời gian tính bằng giây từ đầu clip):

```json
{ "tu_khoa": ["học lại", "90 ngày"],
  "cum": ["chịu khổ"],
  "segments": [ { "start": 4.05, "end": 5.95, "text": "…",
                  "words": [ { "start": 4.05, "end": 4.15, "text": "Bốn", "p": 0.98 } ] } ] }
```

Cách công cụ làm việc:

- **Lọc và sắp từ.** Sắp từ theo `start`. Bỏ từ có thời gian không phải số hoặc `end < start`.
- **Sau thẻ tiêu đề.** Có `data/cat.json` với `title` thì phụ đề không bao giờ bắt đầu trước lúc thẻ tắt (`title.end`, bỏ
  trống = `start` + 2.8 s): từ kết thúc trước lúc đó bị bỏ, từ vắt qua thì dời điểm đầu tới đúng lúc đó.
- **Chia nhóm.** Luôn ngắt ở dấu câu (kể cả `…` và ngoặc kép cong `“ ”`), ở ranh giới hai `segments` và ở chỗ nghỉ > `--gap`.
  Trong mỗi đoạn nói liền, công cụ chọn chỗ ngắt sao cho mỗi nhóm vừa `--toi-da`/`--ky-tu`, ít nhóm nhất, và **không cắt giữa
  một cụm**: cụm từ khoá, từ ghép trong danh sách có sẵn (`COMPOUNDS` trong `tools/nap-phu-de.mjs`: "điện thoại", "bây giờ",
  "mọi người"…) và các cụm trong `cum` của file. Từ ghép không có trong danh sách thì công cụ không biết: thêm vào `cum`, hoặc
  chia `segments` bằng tay.
- **Không có nhóm một chữ.** Chữ lẻ được gộp vào nhóm bên cạnh (cách ≤ 1 s) khi còn chỗ, hoặc mượn một chữ của nhóm bên cạnh;
  chữ mở câu đi với nhóm sau, chữ kết câu đi với nhóm trước. Không gộp được mà không vượt `--ky-tu` hay cắt cụm thì giữ, và
  công cụ in ra các nhóm một chữ còn lại.
- **Nối liền.** Mỗi nhóm hiện tới hết chữ cuối + 0.3 s (ít nhất 0.4 s). Hai nhóm cách nhau dưới 0.3 s thì nhóm trước kéo tới
  đúng lúc nhóm sau hiện (không có khung trống); chỗ ngừng dài hơn thì phụ đề tắt.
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

**Công cụ của người làm khuôn**, không phải bước dựng clip. Mọi hình (tư thế + đồ vật) nằm ở
**một chỗ**: `tools/hinh-nguoi-que.mjs`. Lệnh này sinh `assets/stickman/<tư thế>.svg` + `dau.svg`,
**chép đè** phần hình giữa các dấu `NGUOI-QUE` / `DO-VAT` trong `compositions/stickman.html`,
`compositions/canh-nen.html`, `compositions/cover.html`, `compositions/bia.html`, và vẽ ảnh tổng hợp
`docs/nguoi-que-va-do-vat.svg`. Muốn đổi dáng nhân vật thì sửa số đo trong `hinh-nguoi-que.mjs`
rồi chạy lại (chạy nhiều lần cho cùng kết quả). **Đừng chạy** nếu đã sửa tay phần hình trong các
composition đó — phần sửa tay sẽ mất.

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
  "voice":   { "src": "media/mau-loi.wav" },
  "music":   { "src": "media/mau-nhac.mp3", "level_db": -19 },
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
| `tap` | không | số tập (hay chuỗi như `"4/90"`); điền vào `{n}` của `nhan_tap`. Chuỗi đã có "/" thì phần `/90` ngay sau `{n}` trong `nhan_tap` không lặp lại |

**Cảnh quay, tiếng, zoom**

| Trường | Bắt buộc | Luật |
| --- | --- | --- |
| `video[]` | có, ≥ 1 (trừ khi đã có cảnh `scenes` nền `nen` phủ kín) | `src` phải có file, nằm trong thư mục dự án (đường tương đối, vd. `media/canh-1.mp4`). `0 ≤ in < out` (giây trong file gốc). `at` = giây đặt lên timeline. `at + (out − in) ≤ duration`. Các đoạn **không chồng nhau** và phải **phủ kín 0..duration**, không hở chỗ nào (chỗ hở sẽ ra màn hình đen; `nap-cat` báo lỗi và chỉ ra chỗ hở). **Luật phủ kín:** mỗi thời điểm phải có một đoạn cảnh quay **hoặc** một cảnh `scenes` nền `nen` — đoạn chỉ có tiếng thì dùng cảnh người que (xem [Clip chỉ có giọng kể](#clip-chỉ-có-giọng-kể)) |
| `voice` | không | `{src, start?}`, hoặc `null`. `src` trong thư mục dự án. Phát từ 0 (hoặc `voice.start`) tới hết clip, âm lượng 1 |
| `music` | không | `{src, level_db?}`, hoặc `null`. `src` trong thư mục dự án. `level_db` từ −30 tới −12, mặc định **−19** (thấp hơn lời ~19 dB). Lên dần 0.5 s ở đầu, xuống dần 1.5 s ở cuối, cắt đúng độ dài clip. **Khuôn không lặp nhạc**: bên gọi phải tự nối/lặp file nhạc cho đủ dài trước khi đưa vào. `tron: true` = file là stem đã trộn sẵn mức (`scripts/am-thanh.mjs` của repo): phát ở 0 dB, vẫn lên/xuống dần như trên; `tron` đi kèm `level_db` là lỗi |
| `sfx` | không | `{src}`, hoặc `null`. `src` trong thư mục dự án (vd. `media/hieu-ung.wav`, file dài đúng clip do `scripts/am-thanh.mjs` ghi). Phát từ 0 tới hết clip, âm lượng 1, track 12. Thiếu file thì cảnh báo và bỏ |
| `punchIn[]` | không | `scale` 1–2, tâm zoom `x` 0–1080, `y` 0–1920. Các lần zoom không chồng nhau. Vào/ra 0.15 s |

**Che và người que**

| Trường | Bắt buộc | Luật |
| --- | --- | --- |
| `covers[]` | không | `box` = `[x, y, rộng, cao]`, phải nằm trong 0..1080 × 0..1920; `null` = che **cả khung** (0, 0, 1080, 1920). Toạ độ tính trên khung cảnh quay chưa zoom; khối che nằm trong khung zoom nên khi punch-in nó phóng to cùng cảnh quay và vẫn che đúng vùng đó. `kind` là `hinh` (khối màu nền, viền màu nhấn) hoặc `dau` (đầu người que, dùng che mặt). `label` là chữ nhỏ (phải là chữ), `""` để trống |
| `stickman[]` | không | `pose` là một trong 12 tư thế: `dung_ke`, `chi_tay`, `vay`, `gai_dau`, `gio_tay`, `ngoi`, `cui_dau`, `nhin_len`, `di_bo`, `om_dau`, `giang_tay`, `cam_dien_thoai`. `side` là `left`, `right` hoặc `center`. `height` 200–900, không bắt buộc (mặc định 300) |

**Thẻ và phụ đề**

| Trường | Bắt buộc | Luật |
| --- | --- | --- |
| `title` | không | `end` bỏ trống = `start` + **2.8 s** (nghiên cứu kênh: thẻ tiêu đề giữ 2.5–3 s, phụ đề chỉ hiện sau khi thẻ tắt). `text` không chứa `[` `]`, tối đa 120 ký tự. `highlight` là cụm trong `text` được đặt trên nền màu nhấn. Nhãn nhỏ phía trên tự ghép từ `kenh.json`. `nap-cat` ước hộp chữ của thẻ (ngắt dòng như trình duyệt, lệch vài px) và báo lỗi khi người que, đồ vật hay `stickman[]` nằm dưới chữ trong lúc thẻ còn hiện: để cảnh dưới thẻ trống (`figure: null`) hoặc cho người que vào từ `title.end` |
| `stat` | không | `value` là số; `source` **bắt buộc**. Không bắt buộc (đều là chữ): `unit`, `label`, `prefix` (chữ trước số); `decimals` (0–2) |
| `endcard` | không | Hiện từ `start` tới hết clip; ngắn hơn 2 s thì cảnh báo. Tự thêm người que vẫy tay góc phải (tắt bằng `"stickman": false`). Cảnh cuối (đoạn cảnh quay, hoặc cảnh `scenes` có người que / đồ vật / chữ) phải kéo tới `start`: hở hơn 0.05 s chỉ có nền trống trước thẻ kết thì `nap-cat` báo lỗi |
| `captions` | không | `day_phu_de`, `co_chu` (xem [Biến](#biến-của-từng-thành-phần)). `data/kenh.json` có `captions` (vị trí chủ kênh đã duyệt) mà khác giá trị này thì cảnh báo — xem [Nhận diện kênh](#nhận-diện-kênh--datakenhjson) |
| `cover` | không | Ảnh bìa — xem [Ảnh bìa](#ảnh-bìa). `asFirstFrame: true` = khung hình 0 của clip chính là ảnh bìa (khi đó lời nên bắt đầu từ 0 s; `voice.start` khác 0 thì cảnh báo) |
| `tien_do` | không | `{text, cuoi?}` — dòng tiến độ nghề (lấy bằng `scripts/tien-do.mjs` của repo từ tab `Tiến độ nghề`). `text` không rỗng, tối đa 48 ký tự, quét từ cấm như `cover.title`. Lúc thẻ tiêu đề hiện, dòng này ghép vào nhãn nhỏ của thẻ (`Ngày 12 · Tháng 1 nghề mới · 1 hợp đồng`); sau đó là dải nhỏ góc trên (track 7, `compositions/tien-do.html`) tới thẻ kết. `cuoi: true` = 2 s cuối trước thẻ kết hiện to giữa khung (dùng cho clip mốc) |

**Cảnh báo nhịp** (không chặn dựng): khoảng > 2.5 s không đổi hình (đoạn cảnh quay mới, punch-in, người que, cảnh, đồ vật) trước thẻ kết; độ dài ngoài 40–60 s (clip mốc tối đa 80 s).

Mọi `start`/`end` đều phải thoả `0 ≤ start < end ≤ duration`.

## Clip chỉ có giọng kể

Khi chỉ có giọng (không có cảnh quay), **người que đóng vai hình ảnh**: mỗi đoạn là một cảnh
`scenes[]` trên nền màu kênh, người que lớn ở giữa khung, vài đồ vật tự vẽ nét. Có thể trộn với
cảnh quay thật trong cùng một clip (đoạn có hình dùng `video`, đoạn không có hình dùng `scenes`).

![Tư thế và đồ vật](docs/nguoi-que-va-do-vat.svg)

### Bố cục (khung 1080×1920, phụ đề ở vị trí mặc định)

| Vùng | y (px) | Ghi chú |
| --- | --- | --- |
| Chữ lớn (`text.big`) | 300–620 | x 120–888. Chỉ dùng khi phụ đề ở thấp (mặc định) |
| Người que + đồ vật | trên dải phụ đề | sàn mặc định = mép trên dải phụ đề − 40 ≈ **1061**; đầu không lên quá y 150 |
| Dải phụ đề | 1101–1240 (`day_phu_de` 692, `co_chu` 76) | x 120–780; suy từ `captions` — đổi cỡ chữ/độ cao thì dải đổi theo |
| Chữ của nền tảng | dưới 1246 | để trống |

Chiều cao người que mặc định: lớn nhất có thể (tối đa 900 px) mà vẫn nằm giữa trần (y 200, hoặc
650 khi có chữ lớn) và sàn. Đặt `figure.height` (300–1200) để chỉnh; tư thế ngồi chỉ chiếm ~2/3
chiều cao khung nên ngồi thường đặt 1000–1150. `figure.side`: `left` (tâm x 330), `center`
(540), `right` (750). **`nap-cat` báo lỗi** khi hộp người que hoặc hộp một đồ vật chạm dải phụ đề
(hay vùng chữ lớn khi có `text.big`), khi đồ vật tràn mép khung quá 4 px (trừ `mua`), và cảnh báo
khi đầu lên quá y 150 hoặc đồ vật nằm hẳn ngoài khung. Tư thế `gai_dau` đã có sẵn dấu hỏi trên đầu:
thêm đồ vật `dau_hoi` vào cùng cảnh (hay bìa) là lỗi.
Đồ vật lớp trước đè lên thân người que, hoặc hai đồ vật đè lên nhau (> 8 % hộp nhỏ hơn): cảnh báo;
hai đồ vật cùng lớp che nhau quá nửa: lỗi. Đồ vật lớp sau (ghế, bàn…) nằm sau lưng người que và `mua`
(phủ cả khung) không tính.

### Cú pháp

```json
"captions": { "day_phu_de": 1300, "co_chu": 76 },
"scenes": [
  { "start": 0, "end": 13.3, "bg": "nen", "transition": "cut",
    "figure": { "pose": "ngoi", "side": "left", "height": 1150, "floor": 1480, "enter": "fade" },
    "props": [
      { "name": "ghe",     "x": 330, "y": 1480, "enter": "none" },
      { "name": "hoa_don", "x": 800, "y": 1180, "scale": 0.7, "enter": "draw", "at": 0.4 }
    ] },
  { "start": 13.3, "end": 16.2, "bg": "nen",
    "figure": { "pose": "ngoi", "side": "left", "height": 1150, "floor": 1480, "enter": "none" },
    "props": [
      { "name": "ghe",           "x": 330, "y": 1480, "enter": "none" },
      { "name": "hoa_don",       "x": 800, "y": 1180, "scale": 0.7, "enter": "none",
        "leave": { "at": 0, "kind": "fade" } },
      { "name": "vi_tien_rong",  "x": 800, "y": 1470, "scale": 0.6,  "at": 0.3 },
      { "name": "mui_ten_xuong", "x": 815, "y": 1200, "scale": 0.65, "at": 1.6 }
    ] },
  { "start": 16.2, "end": 21, "bg": "nen",
    "figure": { "pose": "ngoi", "side": "left", "height": 1150, "floor": 1480, "enter": "none" },
    "props": [
      { "name": "ghe",      "x": 330, "y": 1480, "enter": "none" },
      { "name": "gia_dinh", "x": 820, "y": 1470, "scale": 0.6, "enter": "none",
        "leave": { "at": 2.0, "kind": "ghost" } }
    ] }
]
```

(Ví dụ trên là clip "tâm sự" 21 s: phụ đề đặt cao (`day_phu_de` 1300 → dải ~y 489–632) để
người que ngồi lớn ở nửa dưới (sàn 1480), đồ vật ở cột phải. Hoá đơn tự vẽ ra; tới "tài chính
thì âm" hoá đơn được giữ sang cảnh sau (`enter: "none"`) rồi mờ đi 0.6 s trong lúc ví rỗng tự vẽ
và mũi tên xuống hiện ra — không bị mất đột ngột ở chỗ cắt; tới "gia đình thì gần như không" ba
người nhỏ hiện sẵn, giữ rõ 2 s rồi mới mờ thành nét mảnh. Ghế (`ghe`) có mặt ngồi ngắn để ống
chân người que `ngoi` không cắt qua chân ghế. Không cần `video`.)

| Trường | Bắt buộc | Luật |
| --- | --- | --- |
| `start`, `end` | có | giây trên timeline; các cảnh không chồng nhau |
| `bg` | không | `nen` (mặc định — nền màu kênh, **tự phủ hình** cho luật phủ kín) hoặc `video` (người que đè lên cảnh quay; vẫn cần `video` phủ thời gian đó) |
| `transition` | không | `cut` (mặc định) hoặc `gat` — thanh màu nhấn quét ngang 0.42 s, cảnh mới lộ ra sau thanh. Phần phía trước thanh là những gì nằm dưới: sau một đoạn cảnh quay, cho đoạn đó chạy dài thêm ~0.5 s qua `start` của cảnh (cảnh quay được phép trùng cảnh nền) để thanh quét lên hình cũ; giữa hai cảnh nền thì phía trước thanh là màu nền |
| `figure` | không | `{pose, side?, height?, floor?, enter?}`; `null`/bỏ trống = cảnh không có người que (thường dùng cho cảnh nằm dưới thẻ tiêu đề). `pose`: 12 tư thế ở dưới. `floor` (600–1900) = y của bàn chân. `enter`: `none` (mặc định), `fade`, `pop`, `walk_in` (đi từ mép vào) |
| `props[]` | không | `{name, x, y, scale?, enter?, at?, flip?, layer?, leave?}`. `x, y` = **điểm giữa đáy** đồ vật (px). `scale` 0.2–3, nhân với tỉ lệ của người que trong cảnh (scale 1 = cùng tỉ lệ với người que). `enter`: `draw` (mặc định — tự vẽ nét), `pop`, `fade`, `none` (có sẵn — dùng để giữ một đồ vật qua lần cắt cảnh). `at` = giây tính từ đầu cảnh. `flip: true` lật ngang. `layer`: `back`/`front` (mặc định ghế, bàn, cửa, đèn đường, nhà, cầu thang, mưa nằm sau người que). `leave: {at, kind}`: `fade` (mờ hẳn) hoặc `ghost` (mờ một nửa, nét mảnh còn ~1/3 — "chỉ còn đường viền"); sau giây `leave` đồ vật không còn tính là đè đồ vật khác |
| `text` | không | `{big, highlight?}` — chữ lớn ≤ 60 ký tự ở vùng 300–620. Không dùng khi phụ đề đặt cao |

Tên sai (tư thế, đồ vật) → `nap-cat` thoát mã 2 và in danh sách tên hợp lệ.

**Tư thế (12):** `dung_ke`, `chi_tay`, `vay`, `gai_dau`, `gio_tay`, `ngoi` (ngồi gục, khuỷu tay
trên gối — đặt ghế ở cùng `x` với tâm người que, `y` = sàn), `cui_dau`, `nhin_len`, `di_bo` (đi
bộ, chân tay đưa đều, lặp được), `om_dau`, `giang_tay`, `cam_dien_thoai`. Tư thế nào cũng thở nhẹ
và chớp mắt suốt cảnh, kể cả cảnh dài tới 600 s (`nap-cat` truyền độ dài cảnh vào biến `dai`; theo
timeline, tua tới đâu cũng đúng).

**Đồ vật (20):** `ghe`, `ban`, `dien_thoai`, `hoa_don`, `vi_tien_rong`, `canh_cua`, `dong_ho`,
`den_duong`, `trai_tim_nut`, `dau_hoi`, `bong_den`, `mui_ten_len`, `mui_ten_xuong`, `nha`,
`gia_dinh`, `sach`, `to_giay_thi`, `mua`, `con_dao`, `cau_thang`. Nét = `mau_chu`, điểm nhấn = `mau_nhan`
(từ `kenh.json`), cùng độ dày nét với người que.

**Cảnh nền và màu:** trên nền `nen`, người que đổi sang nét `mau_chu` (mặt tô `mau_nen`). Trên
`video`, người que giữ nét mực + viền sáng như lớp `stickman`.

### Thêm một đồ vật

1. Mở `tools/hinh-nguoi-que.mjs`, thêm một mục vào `PROPS`:
   ```js
   coc: {
     ten: "Cốc",
     box: [-60, -150, 60, 0],            // [x0, y0, x1, y1] — gốc (0,0) là giữa đáy, y âm là lên trên
     draw: (p) =>
       p.line("M-50 -140 L-40 0 L40 0 L50 -140", W, "chu") +  // nét chính: vai "chu"
       p.accent("M-30 -100 L30 -100"),                    // điểm nhấn: màu nhấn
   },
   ```
   Đơn vị giống người que (khung 400×600, chân ở y 560, nét `W` = 12). Dùng `p.line` cho nét,
   `p.shape` cho hình kín (tô `"nen"`), `p.accent` cho điểm nhấn, `p.dot` cho chấm. `box` phải bao
   trọn hình — `nap-cat` dùng nó để kiểm tra đè phụ đề.
2. Chạy `node tools/ve-nguoi-que.mjs` (chèn vào `canh-nen.html` + vẽ lại ảnh tổng hợp), rồi
   `node --test tools/*.test.mjs`.
3. Đồ vật "đứng sau" người que: thêm tên vào danh sách lớp sau trong `compositions/canh-nen.html`
   (`SAU`), hoặc đặt `"layer": "back"` trong `cat.json`.

### Mẹo dựng

- Giữ ít chuyển động: một tư thế cho cả đoạn, đồ vật hiện đúng chữ then chốt (`at` = giây của chữ
  đó trừ `start` của cảnh). Đo giây chữ bằng ffmpeg (`silencedetect`), đừng tin giờ từng chữ của
  bản chép.
- Muốn đồ vật vẫn còn khi sang cảnh sau (ví dụ cái ghế): lặp lại nó ở cảnh sau với `enter: "none"`
  và cùng `x, y, scale`; người que để `enter: "none"`.
- Không đặt `stickman[]` trùng thời gian một cảnh nền (sẽ có hai người que; `nap-cat` cảnh báo).

## Ảnh bìa

Mỗi clip có một ảnh bìa 1080×1920 (JPG chất lượng 90) cùng một kiểu, để lưới hồ sơ đọc như một bộ
truyện. Bìa vẽ bằng `compositions/bia.html` — cùng phông, cùng màu kênh, cùng người que với clip.

```bash
# tâm sự: khung trong clip làm tối gần đen
node tools/tao-bia.mjs --title "Ai mà nghe|một thằng|[Bin khóc?]" --kieu toi --tap 1 --pose cui_dau \
     --src media/canh-1.mp4 --at 3.2 --banned <repo>/config.json --out bia.jpg
# hành trình: khung trong clip làm tối vừa
node tools/tao-bia.mjs --title "Thi xong:|mình [ẩu]|thiệt." --kieu canh --tap 12 --pose gai_dau --still khung.jpg --out bia.jpg
# clip chỉ có người que (không có cảnh quay): nền phẳng + người que + 1 đồ vật
node tools/tao-bia.mjs --title "Tài chính|thì [âm]" --kieu nen --pose ngoi --prop vi_tien_rong --out bia.jpg
# lấy mọi thứ từ cat.json → cover (và ghi media/bia-nen.jpg nếu cover.asFirstFrame)
node tools/tao-bia.mjs --cat data/cat.json --out bia.jpg --json
# dự án là bản sao ngoài repo
node tools/tao-bia.mjs --repo ~/duong/toi/repo --cat data/cat.json --out bia.jpg   # hoặc VIDEO_AGENT_REPO
```

| Tuỳ chọn | Ý nghĩa |
| --- | --- |
| `--title` | tiêu đề (luật bên dưới) |
| `--kieu` | `toi` (mặc định), `canh`, `nen` |
| `--still <ảnh>` / `--src <video> --at <giây>` | khung hình lấy từ clip (bắt buộc với `toi`/`canh`) |
| `--tap N` | số tập → nhãn chuỗi; không có thì không có nhãn |
| `--pose`, `--prop` | tư thế (mặc định `cui_dau`); đồ vật cạnh người que (chỉ `nen`) |
| `--kenh` | file kênh (mặc định `data/kenh.json`); sai màu / sai kiểu → mã 2 |
| `--banned` | file cấu hình có `bannedTerms`, hoặc mảng JSON viết thẳng |
| `--cat` | đọc `cover` trong `cat.json`; `cover.still` phải nằm trong thư mục dự án |
| `--nen-out <file>` | ghi thêm ảnh nền đã làm tối (cái clip dùng làm khung đầu). Với `--cat` + `asFirstFrame` thì tự ghi `media/bia-nen.jpg` |
| `--out <file.jpg>` | file bìa ra (bắt buộc) |
| `--repo <thư mục>` | repo video-agent-kit (bộ quét từ cấm + `playwright-core`); hoặc biến `VIDEO_AGENT_REPO` |
| `--json` | in kết quả dạng JSON |

Biến môi trường: `VIDEO_AGENT_REPO` (như `--repo`), `VIDEO_AGENT_CHROME` (file chạy Chrome khác,
thay cho Chrome của HyperFrames).

`--json` in `{out, variant, lines, fontSize, figureHeight, feetY, checks, brightness, contrast, label, boxes}`
(+ `nenOut` khi có ghi ảnh nền).
Mã thoát 2 = bị từ chối hoặc thiếu repo / `playwright-core` / Chrome (in lý do và lệnh sửa). Bìa được
chụp ra file tạm; `--out` và ảnh nền chỉ bị thay khi **mọi** kiểm tra đạt — lỗi thì bìa cũ còn nguyên.
File tạm luôn được dọn.

**Ba kiểu**

| `--kieu` | Dùng cho | Nền |
| --- | --- | --- |
| `toi` | clip tâm sự | khung trong clip, độ sáng **20 %**, nhạt màu 0.8, mờ nhẹ (sigma 6) — gần đen, thấp thoáng cảnh thật |
| `canh` | clip hành trình | khung trong clip, độ sáng **38 %**, nhạt màu 0.85, mờ nhẹ (sigma 4) |
| `nen` | **chỉ** clip không có cảnh quay | màu nền kênh; người que + một đồ vật (`--prop`) bên trái; tư thế `ngoi` tự có ghế. Với `--cat`, lấy tư thế + đồ vật của cảnh người que đầu tiên |

Khung hình: `--still <ảnh>` hoặc `--src <video> --at <giây>` (ffmpeg cắt cho đầy khung 9:16). Chọn
khung không có mặt người gần, biển số, chữ/biển hiệu đọc được. Lớp mờ nhẹ giúp chữ nhỏ ở xa không
đọc được, nhưng không thay được việc chọn khung.

**Chắn tương phản.** Sau khi làm tối, công cụ đo vùng chữ (x 96–900, y 330–1250; phân vị 95 % độ sáng)
và so với `mau_chu`. Dưới 4.5:1 thì làm tối thêm từng 2 % tới sàn (toi 10 %, canh 20 %); vẫn không đạt thì
từ chối. Độ sáng thật sự đã dùng ghi ở `brightness`. (Với chữ trắng, khung trắng toát làm tối 38 % vẫn
đạt ~6:1 — rào chắn chủ yếu cắn khi kênh đổi `mau_chu` sang màu kém sáng.)

**Bố cục (khung 1080×1920)**

| Phần | Vị trí | Luật |
| --- | --- | --- |
| Lưới hồ sơ thấy | y 240–1680 (3:4 ở giữa) | — |
| Nhãn chuỗi | x 96, y 330–390 | khung trắng (`mau_chu`), chữ mực (`mau_nen`), ExtraBold 44. Chữ = `ten_nhan_vat · nhan_tap` (`{n}` = `--tap`). **Không có `--tap` thì không có nhãn** |
| Tiêu đề | bắt đầu y 440, trong x 96–900, đáy ≤ 1250 | Be Vietnam Pro Black **150 → 110 px** (tự thu cho vừa), giãn dòng 1.05, `mau_chu` viền `mau_nen` 8 px |
| Cụm nhấn | trong tiêu đề | **đúng một** cụm trong `[ ]`, 1–3 chữ (nên 1–2): khối `mau_nhan` bo 18 px, đệm 12/24 px, chữ `mau_nen` không viền. Khối vẽ dưới mọi chữ nên không che chân chữ dòng trên |
| Người que | tâm x 750, chân y 1500, cao **645 px** (đỉnh đầu → chân) | nét mực viền kem như trong clip. Chạm khối chữ (+24 px) → hạ chân dần tới y 1580, rồi thu nhỏ dần tới 430 px; vẫn chạm → từ chối |

**Luật chữ tiêu đề** (`tools/bia-chu.mjs`): tối đa **7 chữ**, tối đa **3 dòng**, mỗi dòng tối đa
**3 chữ**. `"|"` ép xuống dòng; không có `"|"` thì công cụ tự ngắt (ưu tiên ngắt sau dấu câu, các dòng dài
gần bằng nhau, không để cụm nhấn bị ngắt). Câu nào quá rộng ở 110 px thì bị từ chối — thêm `"|"` khác.

**Không bao giờ lên bìa:** phụ đề đang chạy, mặt người, tên công ty / sản phẩm, số tiền thu nhập, chữ
"tuyển". Tiêu đề được quét bằng bộ quét từ cấm của repo (`scripts/lib/flags.mjs`; tìm theo `--repo`,
rồi `VIDEO_AGENT_REPO`, rồi đi ngược lên từ chỗ đặt khuôn), với danh sách `--banned` (file cấu hình có `bannedTerms`, hoặc mảng JSON)
+ `tu_cam` trong `kenh.json` (nếu có) + "tuyển". Không tìm thấy bộ quét thì công cụ từ chối làm bìa.

**`cat.json → cover`**

```json
"cover": { "title": "Thi xong:|mình [ẩu]|thiệt.", "kieu": "canh", "pose": "gai_dau",
           "still": { "src": "media/canh-2.mp4", "at": 3 }, "asFirstFrame": true }
```

| Trường | Luật |
| --- | --- |
| `title` | như `--title` |
| `kieu` | `toi` (mặc định), `canh`, `nen` (cảnh báo nếu clip có cảnh quay) |
| `pose`, `prop` | tên tư thế / đồ vật (sai → lỗi kèm danh sách). `prop` chỉ dùng cho `nen` |
| `still` | `"media/khung.jpg"` hoặc `{ "src": "media/x.mp4", "at": 3 }` — bắt buộc với `toi`/`canh` |
| `asFirstFrame` | `true` = khung hình 0 của clip là ảnh bìa (khối dài 1/30 s ≈ 0.033 s: đúng một khung ở 30 fps, hai khung nếu render 60 fps; trên timeline Studio khối này rất hẹp, ở đầu track 6 "Bìa"). Theo nghiên cứu kênh: khung 0 là bìa, **lời bắt đầu ngay từ 0 s**, thẻ tiêu đề giữ 2.5–3 s (mặc định 2.8 s). Với `toi`/`canh` cần chạy `tao-bia --cat` trước để có `media/bia-nen.jpg`; thiếu file thì `nap-cat` báo lỗi |

Số tập lấy từ `cat.json → tap`. `nap-cat` kiểm `cover` và quét từ cấm (bắt buộc: không tìm được repo thì
thoát mã 2 — thêm `--repo` hoặc đặt `VIDEO_AGENT_REPO`).

**Cách chụp.** `tao-bia` mở `compositions/bia.html` trong Chrome không đầu của HyperFrames
(`npx hyperframes browser path`; chưa có thì báo chạy `npx --yes hyperframes@0.9.77 browser ensure`, công cụ
không tự tải) qua `playwright-core` — dependency của repo, có sau `npm ci` ở thư mục gốc repo. Không dùng `hyperframes snapshot` vì cần đọc lại số đo trong trang (cỡ chữ,
hộp chữ, hộp người que) để kiểm và báo cáo.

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
| `nguoi_que` (không bắt buộc) | `false` = kênh thấy mặt: bìa và thẻ kết không vẽ người que, `nap-cat` từ chối `stickman[]` và cảnh có `figure`. Không có hoặc `true` = dùng người que như thường |
| `tu_cam` (không bắt buộc) | mảng từ không được lên ảnh bìa (tên công ty, sản phẩm…), cộng với `--banned` của `tao-bia` |
| `captions` (không bắt buộc) | vị trí phụ đề chủ kênh đã duyệt. Theo kiểu hình, ví dụ dạng ghi (giá trị là của từng kênh, không phải giá trị đã duyệt sẵn): `{"canh": {"day_phu_de": 692, "co_chu": 76}, "nguoi_que": {"day_phu_de": 1300, "co_chu": 64}}` — `canh` cho clip có cảnh quay (kể cả trộn cảnh người que), `nguoi_que` cho clip chỉ có cảnh người que. Dạng phẳng cũ `{"day_phu_de", "co_chu"}` vẫn đọc được, dùng cho mọi clip. `nap-cat` cảnh báo khi `cat.json.captions` khác vị trí đã duyệt; sai dạng thì thoát mã 2 |

Các trường chữ phải là chữ (`"…"`), `tu_cam` phải là mảng chữ; sai kiểu thì `nap-cat` / `tao-bia` thoát mã 2.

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
| `co_chu` | 76 | 56–96 | cỡ chữ (px). Nhóm quá dài tự thu nhỏ (không dưới 48 px) cho vừa một dòng; ở 48 px vẫn không vừa thì xuống hai dòng |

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
| `tu_the` | `dung_ke` | `dung_ke`, `chi_tay`, `vay`, `gai_dau`, `gio_tay`, `ngoi`, `cui_dau`, `nhin_len`, `di_bo`, `om_dau`, `giang_tay`, `cam_dien_thoai` | tư thế |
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

- **Tìm khối:** mỗi hàng timeline có tên tiếng Việt ("Cảnh quay 1 — tên file", "Che 1 — nhãn",
  "Người que — chỉ tay", "Cảnh nền 2 — ngồi gục", "Tiêu đề", "Phụ đề", "Giọng kể", "Nhạc nền"…).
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
- **Chỉ cho ảnh bìa** (không đi kèm khuôn, lấy từ repo `video-agent-kit`): `playwright-core` (cài bằng
  `npm ci` ở thư mục repo), bộ quét từ cấm `scripts/lib/flags.mjs`, và Chrome của HyperFrames
  (`npx --yes hyperframes@0.9.77 browser ensure`). Xem [Chạy nhanh](#chạy-nhanh-máy-mới).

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
- **Phụ đề thường một dòng, không phải luôn luôn.** Nhóm dài tự thu nhỏ chữ, không dưới 48 px. Ở 48 px vẫn không vừa
  thì nhóm xuống **hai dòng**. Muốn một dòng thì giảm `--ky-tu` hoặc `--toi-da`.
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
- **Ảnh bìa khung đầu dài 1/30 s.** Render 60 fps thì bìa hiện 2 khung.
