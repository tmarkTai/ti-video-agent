# Cảnh người que (clip chỉ có giọng, hoặc trộn với cảnh quay)

Khuôn vẽ cảnh người que từ `cat.json.scenes` (mục "Clip chỉ có giọng kể" của `README.md` trong dự án: cú pháp, bố cục, danh sách tên). Em dựng `scenes` từ kế hoạch hình `clip.json.hinh` của Biên kịch. Không có `hinh` mà clip không có cảnh `video`/`both` → cả clip là một chuỗi cảnh người que, em tự chia theo câu với cùng luật dưới, và ghi `log` "tự chia cảnh người que".

## 1. Ra giây cho từng đoạn

1. Mỗi phần tử `hinh[i].tu` là vài chữ đầu đoạn, nguyên văn lời. Tìm cụm đó trong `data/phu-de.may.json` (so chữ thường, bỏ dấu câu, theo thứ tự, đoạn sau tìm sau đoạn trước). Giây bắt đầu đoạn = `start` của chữ đầu cụm; đoạn `0` luôn bắt đầu từ 0. Đoạn kết thúc ở giây bắt đầu của đoạn sau; đoạn cuối kết thúc ở `endcard.start`.
2. Mỗi đồ vật `props[j].tu`: tìm chữ đó trong đoạn; `at` = giây của chữ đó − `start` của cảnh. Chữ đã căn theo `timing: dtw` dùng được thẳng; `timing: token` thì sửa phụ đề xong (mục 8 của SKILL.md) rồi mới lấy giây.
3. Không tìm thấy cụm (lời đã bị cắt, chép khác chữ): không đoán. Ghép đoạn đó vào đoạn trước và ghi `log`; mất quá nửa số đoạn → `ok:false`, `outputs.can_bien_kich` = `"hinh"`.

## 2. Từ `hinh` sang `cat.json`

| `kieu` | Ghi vào `cat.json` |
|---|---|
| `quay` | `video[]` phủ đúng khoảng đó (như mục 4 của SKILL.md) |
| `nguoi_que` | một cảnh `scenes[]` `{start, end, bg: "nen", transition, figure: {pose, side, height?, floor?, enter}, props: [...], text?}`; không cần `video` trong khoảng đó |

- Tên `pose` và `props[].name` phải đúng **nguyên văn** danh sách trong `README.md` của dự án (12 tư thế, 19 đồ vật). Sai tên thì `nap-cat --kiem` thoát mã 2 và in danh sách đúng; không bịa tên mới.
- Đổi từ cảnh quay sang cảnh người que: `transition: "gat"` và cho đoạn cảnh quay trước chạy dài thêm ~0,5 s qua `start` của cảnh (cảnh quay được phép trùng cảnh nền). Giữa hai cảnh người que liền nhau: `cut`.
- Một đồ vật còn ở cảnh sau: lặp lại ở cảnh sau với `enter: "none"` và cùng `x, y, scale`; người que giữ tư thế thì `enter: "none"`.
- `text.big` (≤ 60 ký tự) chỉ khi phụ đề ở vị trí mặc định (thấp), và chỉ cho một con số hay một cụm then chốt đã nói.

## 3. Luật tiết chế (đạo diễn)

- **Ít chuyển động.** Một tư thế cho cả đoạn, giữ yên; người que vào cảnh đầu bằng `fade` hoặc `walk_in`, các cảnh sau `none`. Không đổi tư thế giữa câu.
- **Một đồ vật cho một ý**, tối đa hai đồ vật mới trong một cảnh. Đồ vật hiện đúng lúc chữ của nó được nói (`at`), không trước.
- **Chỉ vật được nói tới.** Đồ vật là danh từ cụ thể có trong lời (cái ghế, hoá đơn, điện thoại, cánh cửa). Không vẽ minh hoạ ý trừu tượng bằng đồ vật lạ.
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
