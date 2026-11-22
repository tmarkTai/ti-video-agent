# Cảnh người que (clip chỉ có giọng, hoặc trộn với cảnh quay)

Khuôn vẽ cảnh người que từ `cat.json.scenes` (mục "Clip chỉ có giọng kể" của `README.md` trong dự án: cú pháp, bố cục, danh sách tên). Em dựng `scenes` từ kế hoạch hình `clip.json.hinh` của Biên kịch. Không có `hinh` mà clip không có cảnh `video`/`both` → cả clip là một chuỗi cảnh người que, em tự chia theo câu với cùng luật dưới, và ghi `log` "tự chia cảnh người que".

## 1. Ra giây cho từng đoạn

1. Mỗi phần tử `hinh[i].tu` là vài chữ đầu đoạn, nguyên văn lời. Tìm cụm đó trong `data/phu-de.may.json` (so chữ thường, bỏ dấu câu, theo thứ tự, đoạn sau tìm sau đoạn trước). Giây bắt đầu đoạn = `start` của chữ đầu cụm; đoạn `0` luôn bắt đầu từ 0. Đoạn kết thúc ở giây bắt đầu của đoạn sau; đoạn cuối kết thúc ở `endcard.start`.
2. Mỗi đồ vật `props[j].tu`: tìm chữ đó trong đoạn; `at` = giây của chữ đó − `start` của cảnh. Giây lấy sau mục 3c của SKILL.md (giờ phụ đề đã đặt theo DTW trên `media/loi.wav`); `data/loi-chep.json` có `timing: token` thì sửa phụ đề xong (mục 8) rồi mới lấy giây.
3. Không tìm thấy cụm (lời đã bị cắt, chép khác chữ): không đoán. Ghép đoạn đó vào đoạn trước và ghi `log`; mất quá nửa số đoạn → `ok:false`, `outputs.can_bien_kich` = `"hinh"`.

## 2. Từ `hinh` sang `cat.json`

| `kieu` | Ghi vào `cat.json` |
|---|---|
| `quay` | `video[]` phủ đúng khoảng đó (như mục 4 của SKILL.md) |
| `nguoi_que` | một cảnh `scenes[]` `{start, end, bg: "nen", transition, figure: {pose, side, height?, floor?, enter}, props: [...], text?}`; không cần `video` trong khoảng đó |

- Tên `pose` và `props[].name` phải đúng **nguyên văn** danh sách trong `README.md` của dự án (12 tư thế, 20 đồ vật). Sai tên thì `nap-cat --kiem` thoát mã 2 và in danh sách đúng; không bịa tên mới.
- Đổi từ cảnh quay sang cảnh người que: `transition: "gat"` và cho đoạn cảnh quay trước chạy dài thêm ~0,5 s qua `start` của cảnh (cảnh quay được phép trùng cảnh nền). Giữa hai cảnh người que liền nhau: `cut`.
- Một đồ vật còn ở cảnh sau: lặp lại ở cảnh sau với `enter: "none"` và cùng `x, y, scale`; người que giữ tư thế thì `enter: "none"`.
- `text.big` (≤ 60 ký tự) chỉ khi phụ đề ở vị trí mặc định (thấp), và chỉ cho một con số hay một cụm then chốt đã nói.
- Cảnh nằm dưới thẻ tiêu đề (từ 0 s tới `title.end`) chỉ có nền: `figure: null`, không đồ vật. Người que, đồ vật hay `stickman[]` chạm hộp chữ tiêu đề lúc thẻ đang hiện thì `nap-cat --kiem` báo lỗi. `figure: null` là không có người que, không phải tư thế mặc định.
- Đồ vật có `leave` chỉ tính chỗ trên hình tới giây `leave.at`; sau đó chỗ đó trống cho đồ vật khác.
- Đồ vật không được tràn mép khung: lệch ra ngoài quá 4 px là lỗi (ví dụ `gia_dinh` `scale` 1,2 sát mép phải): giảm `scale` hay dời `x`. Đồ vật nằm hẳn ngoài khung chỉ là cảnh báo (thường là đồ vật chủ ý đi vào).
- Cảnh người que cuối kéo tới đúng `endcard.start` (hở quá 0,05 s là lỗi).

## Chọn tư thế theo cảm xúc

Chọn `pose` theo **cảm xúc của cả đoạn**, không theo một chữ trong đoạn. Đoạn tâm sự, nhắc người thân, chuyện buồn: `cui_dau` (hay `ngoi`), không bao giờ `gai_dau`. `gai_dau` chỉ khi người nói đang bí, lỡ sai, không biết làm sao (lỗi gốc: một câu kể về đứa con được vẽ `gai_dau`, đọc thành bối rối và lạc giọng tâm sự; đúng là `cui_dau`).

| Cảm xúc của đoạn | `pose` |
|---|---|
| Mở chuyện, chào | `vay` |
| Kể bình thường | `dung_ke` |
| Tâm sự, nhớ người thân, buồn, mệt | `cui_dau` hoặc `ngoi` |
| Bí, lỡ sai, không biết làm sao | `gai_dau` |
| Chỉ vào thứ đang nói (con số, đồ vật) | `chi_tay` |
| Tin vui, xong việc | `gio_tay` |

`gai_dau` đã có sẵn dấu hỏi trên đầu: không bao giờ thêm đồ vật `dau_hoi` cùng cảnh (`nap-cat --kiem` và `tao-bia` báo lỗi). Muốn dấu hỏi rời thì dùng tư thế khác (`nhin_len`, `dung_ke`).

## 3. Luật tiết chế (đạo diễn)

- **Ít chuyển động.** Một tư thế cho cả đoạn, giữ yên; người que vào cảnh đầu bằng `fade` hoặc `walk_in`, các cảnh sau `none`. Không đổi tư thế giữa câu.
- **Một đồ vật cho một ý**, tối đa hai đồ vật mới trong một cảnh. Đồ vật hiện đúng lúc chữ của nó được nói (`at`), không trước.
- **Chỉ vật được nói tới** (cảnh người que **trong** clip). Đồ vật là danh từ cụ thể có trong lời (cái ghế, hoá đơn, điện thoại, cánh cửa). Không vẽ minh hoạ ý trừu tượng bằng đồ vật lạ.
- **Bìa `nen` khác:** `bia.prop` được là một đồ vật hợp **chủ đề** của clip, kể cả khi lời không nhắc tới (ví dụ clip đi thi → cây bút). Vẫn giữ luật dưới (không hình ảnh thu nhập hay công ty) và luật `gai_dau` không kèm `dau_hoi`.
- **Không bao giờ hình ảnh thu nhập hay công ty:** không tiền, không mũi tên lên cạnh ví hay hoá đơn, không biểu đồ tăng, không biển hiệu, không chữ tên công ty, sản phẩm. Khó khăn được phép (ví rỗng, mũi tên xuống) khi lời nói đúng điều đó.
- Mỗi cảnh ≥ 2 s; cảnh ngắn hơn thì gộp vào cảnh trước.

## 4. Bố cục (khung 1080×1920)

Hai cách, chọn một cho cả clip:

| Cách | `captions` | Người que | Ghi chú |
|---|---|---|---|
| Phụ đề thấp (mặc định) | `day_phu_de` 692 → dải ~y 1101–1240 | sàn mặc định ≈ y 1061, cao tự tính | có thể dùng `text.big` (y 300–620) |
| Phụ đề cao | `day_phu_de` ~1300 → dải ~y 489–632 | `floor` ~1480, ngồi cao 1000–1150 | không dùng `text.big`; đồ vật ở cột bên kia người que |

`nap-cat --kiem` báo lỗi khi hộp người que hay hộp đồ vật chạm dải phụ đề (hoặc vùng chữ lớn), cảnh báo khi đầu lên quá y 150 hay đồ vật ra ngoài khung: sửa `x, y, scale, height, floor` tới khi sạch. Không đặt `stickman[]` trùng thời gian một cảnh nền.

## 5. Kiểm

| Kiểm | Đạt khi |
|---|---|
| `snapshot --at` giữa mỗi cảnh và ngay sau mỗi `at` của đồ vật | Một người que, đồ vật đúng chỗ, không đè phụ đề, chữ phụ đề đọc được |
| Khung ngay sau chỗ chuyển `gat` | Thanh quét lên hình cũ, không có khung đen |
| So `hinh` với lời | Mỗi đồ vật hiện cùng lúc chữ của nó; không đồ vật nào không có chữ trong lời |
| Chữ trên cảnh | Không tên riêng, không số tiền; `text.big` đã qua quét từ cấm của Biên kịch hoặc là nguyên văn lời |
