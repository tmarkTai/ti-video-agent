# Đọc và làm theo câu trả lời của chủ kênh

Nghĩa của từng câu trả lời ở hợp đồng (bảng `Anh quyết` theo `Chờ vì`, tab `Nguyên liệu`, dòng hỏi). File này nói **em làm gì**, theo đúng bảng đó.

## 1. Câu trả lời mới là gì (tab `Tiến độ`)

Với mỗi dòng `Chờ anh`/`Lỗi`, tìm dòng `Nhật ký` `dung_cho` mới nhất của mã (ghi lúc dừng: giá trị hai ô `Anh quyết` và `Ghi chú của anh` lúc đó). Có câu trả lời mới khi ô `Anh quyết` bây giờ **khác trống** và **ít nhất một** trong hai ô khác giá trị đã ghi. Thêm:

- `Chờ vì` = `ke_hoach`, dòng luồng 2: ô `Duyệt` của mã ở `Kế hoạch tháng` khác giá trị lúc dừng cũng là câu trả lời.
- Lời chủ kênh gõ trong phiên này có giá trị như ô `Anh quyết`.

Mỗi câu trả lời, theo thứ tự:

1. Nối `Nhật ký`: `Việc` = `anh_quyet`, `Kết quả` = Duyệt/Sửa/Bỏ, `Ghi chú` = `<Chờ vì> | <ghi chú của chủ kênh>`; chỉ với `kiem_duyet` + `Duyệt`: thêm ` | accepted=` + JSON một dòng `{"sha256":"<review.json.sha256>","flags":[<số cờ của review.json.flags, số nguyên, tăng dần>]}`. Câu hỏi về bản cắt Facebook (`Câu hỏi` mở đầu bằng "Bản Facebook:"): `Mã` của dòng `Nhật ký` = `<mã>-fb`, `review.json` là của `<workDir>/<mã>-fb/`.
2. Làm đúng ô của bảng (dưới). Mọi lần đổi `Trạng thái` qua `canTransition(từ, sang, Trạng thái trước)`.
3. Xoá ô `Anh quyết` (để trống). Không đụng `Ghi chú của anh`. Xoá `Chờ vì`, `Câu hỏi` khi dòng đi tiếp; dòng dừng lại thì làm mục "Dừng một dòng" của SKILL.md (ghi `dung_cho` mới).

## 2. Em làm gì cho từng ô

| Ô của bảng | Em làm |
|---|---|
| `kiem_duyet` Duyệt | `Trạng thái trước` phải là `Đang dựng`; `review.json.sha256` = `sha256` của `renders/nhap.json` và `review.final.pass` = `true` (không cờ nào của bản cuối là mới so với bản nháp chủ kênh vừa duyệt: kiểm nhanh so theo số cờ, kiểm đầy đủ so từng lần thấy, cùng số mà khác chỗ là cờ mới; và kỹ thuật bản cuối đạt; không thì hỏi lại về cờ mới) → xoá `Cờ` → `Sẵn sàng`. Clip **có bản cắt** (một mục của `<workDir>/<mã>/clip.json.nhay_cam` có `quyet_facebook` và `quyet_facebook` ≠ `quyet`; không xét thư mục `<mã>-fb`): chỉ `Sẵn sàng` khi đủ luật (f) của `Đang dựng` (`<mã>-fb/renders/nhap.json` mới hơn cả `<mã>/renders/nhap.json` lẫn `<mã>-fb/clip.json`, và cả `<mã>` và `<mã>-fb` có `review.json` khớp, đạt hoặc đã chấp nhận); bản cắt cũ (`nhap.json` của nó không mới hơn hai file đó) → `Đang dựng`, để (d) dựng lại bản cắt; `<mã>-fb` chưa có `review.json` khớp, hay chưa đạt mà chưa chấp nhận → `Đang dựng`, để (d)/(e) làm tiếp bản kia. Không bao giờ `Sẵn sàng` khi có bản cắt mà `<mã>-fb` chưa có `review.json` khớp. Clip là mẫu đầu tiên: nối thêm một dòng `Việc` = `mau_duyet`, `Ghi chú` = khoá, cho mỗi kiểu mới của clip |
| `kiem_duyet` Sửa | → `Đang dựng`. `review.json.flags` có cờ 9 của lời hay phụ đề (`source` là `transcript` hay `caption`; cờ 9 có `source` = `text` là chữ, đi nhánh chữ dưới) → giao `ti-bien-kich` `ghi_nhay_cam` trước, kèm các phần tử cờ 9 đó của `review.json.flags` (cụm, nguồn, giây timeline), **dự án nguồn của cờ** (`<mã>`, hay `<mã>-fb` khi câu hỏi mở đầu "Bản Facebook:"), ghi chú của chủ kênh và mọi dòng `Nguyên liệu` của mã; Biên kịch luôn ghi vào `<workDir>/<mã>/clip.json` (cờ của bản cắt vào `quyet_facebook`). `Sửa` một câu hỏi "Bản Facebook:" mà ghi chú bảo bỏ hay đổi gì chỉ trên Facebook → cũng giao `ghi_nhay_cam` để Biên kịch ghi quyết vào `<mã>` trước khi giao Dựng; không bao giờ để Dựng ghi vào `<mã>-fb/clip.json`; khối trả về `Chờ anh` (còn hit chưa quyết) → dừng lại, `Chờ vì` = `nhay_cam` (trước = `Đang dựng`). Ghi chú về lời, tiêu đề, caption, chữ trên hình → giao `ti-bien-kich` `viet_kich_ban` trước. **`Sửa` câu hỏi "Bản Facebook:" mà ghi chú chạm chữ dùng chung** (lời giữ ở cả hai bản, tiêu đề, caption, `caption.txt`, bìa, hashtag, chữ trên hình: những thứ `<mã>` và `<mã>-fb` dùng chung) → không chỉ dựng lại bản cắt: giao Biên kịch như trên rồi Dựng lại **cả `<mã>`** (bản cắt dựng lại theo trong cùng lượt), cả hai qua Kiểm duyệt lại. Rồi luật nguyên liệu (Luật cứng 10) trước khi giao `ti-dung` |
| `ke_hoach` Duyệt (trước = `Chờ duyệt kế hoạch`, dòng luồng 2: `clip.json.flow` = 2) | Gỡ cờ 6 → `Đã duyệt`. Cùng lượt: có `clip.json` và thư mục đã gán → `Có clip thô`, rồi như mọi dòng `Có clip thô` |
| `ke_hoach` Duyệt (trước = `Chờ duyệt kế hoạch` luồng 1, `Đã duyệt` hay `Có clip thô`, sau `bo_nguyen_lieu`) | → `Trạng thái trước`; nối `Nhật ký` `nguyen_lieu` `<mã>#<STT> bỏ, kế hoạch đã sửa`; ghi `Nhận xét` của dòng nguyên liệu = "Đã bỏ: kế hoạch đã sửa" |
| `ke_hoach` Sửa | Giữ `Chờ anh`; giao `ti-bien-kich` `sua_ke_hoach` (hoặc `bo_nguyen_lieu` lần nữa) kèm ghi chú; khối trả về → dừng lại với `Câu hỏi` mới |
| `nhay_cam` Duyệt / Sửa | Giao `ti-bien-kich` `ghi_nhay_cam` kèm `Câu hỏi` lúc dừng, câu trả lời, `Ghi chú của anh` và **mọi dòng `Nguyên liệu` của mã** (tên cột: giá trị; Biên kịch cần chúng để tính `thu_lai_stt`). Khối trả về `next` = `Trạng thái trước` → về đó (dòng `thu_lai` trong `outputs.nguyen_lieu` mở như mọi dòng; Luật cứng 10); về `Đang dựng` thì giao `ti-dung` `edit` (quyết mới cần dựng lại), không giao Kiểm duyệt bản cũ. `Chờ anh` (còn mục chưa quyết) → dừng lại với `Câu hỏi` mới |
| `clip_ngan` Duyệt (Dựng hỏi vì bản nháp dưới 20 s) | Ghi `Nhật ký` `Ghi chú` = `clip_ngan | đăng ngắn <D> s` → `Đang dựng`, giao `ti-kiem-duyet` như thường (Dựng không hỏi lại khi `Nhật ký` của mã có dòng này) |
| `clip_ngan` Sửa | Mở một dòng `Nguyên liệu` `Thu âm`, `Thiếu` (`Cần gì` = "CLIP <mã> · THU THÊM LỜI", `Yêu cầu` = ghi chú của chủ kênh) → `Đang dựng`; luật cứng 10 giữ clip tới khi dòng đó đóng. Đóng có `File` → luật (a0) của `Đang dựng`: `ti-bien-kich` `viet_kich_ban` (thêm cảnh lời mới, cập nhật `script`, các lượt quét, sổ đoạn đã dùng) **trước** `ti-dung` `edit`; không bao giờ giao Dựng lời mới khi Biên kịch chưa viết. Đóng không có `File` → như (a) |
| `clip_ngan` Bỏ | → `Ý tưởng` |
| `hoi` Duyệt của câu hỏi lời sửa tay (Dựng hỏi, `Câu hỏi` bắt đầu "Lời của clip <mã> có vẻ đã chỉnh tay") | `Ghi chú của anh` có "Giữ" → `Đang dựng`, giao `ti-dung` `edit` kèm "lời sửa tay: Giữ" (Dựng ghi `giuTay`, không hỏi lại khi file còn đúng sha đó). Có "Cắt lại" → `Đang dựng`, giao `ti-dung` `edit` kèm "lời sửa tay: Cắt lại" (Dựng chạy lệnh lời với `cat_lai`). Ghi chú trống, có cả hai hay chữ khác → giữ `Chờ anh`, hỏi lại đúng câu đó. `Sửa` = như "Cắt lại" khi ghi chú đòi đổi lời, không thì hỏi lại; `Bỏ` → như mọi `Bỏ` trước bước đăng |
| `hoi` Duyệt của câu hỏi trùng số Clip (Dựng hỏi, `Câu hỏi` bắt đầu "Số Clip <NN> đã là gói của mã") | `Ghi chú của anh` có "Clip <số>" → `Đang dựng`, giao `ti-dung` `edit` kèm `Số Clip: <số>` (số chủ kênh chọn, hai chữ số, thay số tính ra). Không có số → giao `ti-dung` như thường (chủ kênh đã đổi tên thư mục cũ; trùng nữa thì Dựng hỏi lại) |
| `hoi` Duyệt, `can_dang_nhap` Duyệt, `loi` Duyệt | → `Trạng thái trước`, giao vai của trạng thái đó kèm ghi chú |
| Bỏ trước bước đăng (`kiem_duyet`, `ke_hoach`, `nhay_cam`, `hoi` với trước từ `Chờ duyệt kế hoạch` tới `Đang dựng`) | → `Ý tưởng`, `Lý do` = lý do chủ kênh ghi |
| Bỏ ở bước đăng (`hoi`, `can_dang_nhap` với trước từ `Sẵn sàng`): "dừng ở đây" | → `Lỗi`, `Lý do` = "chủ kênh dừng clip này", `Chờ vì` = `loi`. Không đăng thêm gì |
| `dang_tiktok_khong_ro` Duyệt | Giao `ti-dang-bai` `ghi_lich` (chỉ ghi lịch, không tải) kèm ghi chú của chủ kênh (giờ đúng nếu anh đã sửa tay) → `Đã hẹn giờ TikTok` |
| `dang_tiktok_khong_ro` Sửa | → `Sẵn sàng`, giao `ti-dang-bai` kèm `cho_phep_chay_lai: true`. Một lần cho mỗi mã và nền tảng (đếm trong `Nhật ký`); lần thứ hai thì hỏi lại |
| `dang_tiktok_khong_ro` Bỏ | `ghi_lich` TikTok `skipped` → `Đã hẹn giờ TikTok` (Facebook đi tiếp) |
| `dang_facebook_khong_ro` Duyệt / Bỏ | `ghi_lich` Facebook (ghi lịch, hoặc `skipped`). Trước = `Sẵn sàng` (đường tay: `thu_cong`, hay `chrome` với clip nặng): chỉ đổi `Chờ vì` sang `tu_dang_tiktok`; trước = `Đã hẹn giờ TikTok` (`trinh_duyet`, `chrome` với clip nhẹ): → `Đã hẹn giờ Facebook` |
| `dang_facebook_khong_ro` Sửa | → `Trạng thái trước`, giao `ti-dang-bai` kèm `cho_phep_chay_lai: true` (một lần, như trên) |
| `tu_dang_tiktok` Duyệt | Kiểm gói (mục 3); khớp → `ti-dang-bai` `ghi_lich` TikTok kèm câu trả lời và ghi chú (giờ, link); ghi `Hẹn TikTok`, `Link TikTok` → `Đã hẹn giờ Facebook` |
| `tu_dang_tiktok` Sửa | Giữ `Chờ anh`, dừng lại (cùng `Câu hỏi`); nhắc mỗi ngày (bước 6 của SKILL.md) |
| `tu_dang_tiktok` Bỏ | `ghi_lich` TikTok `skipped`, `Hẹn TikTok` = `bỏ`. Facebook đã hẹn → `Đã hẹn giờ Facebook`; Facebook cũng đã bỏ → "dừng ở đây" |

## 3. Kiểm gói đăng trước khi ghi lịch TikTok (đường tay: `thu_cong`, hay `chrome` với clip nặng)

```bash
P="<workDir>/<mã>"; OUT="<thư mục của File cuối>"
for f in clip.mp4 cover.jpg caption.txt; do printf '%s %s\n' "$f" "$(shasum -a 256 "$OUT/$f" | cut -d' ' -f1)"; done
node -e 'const f=require(process.argv[1]).final||{};console.log("clip.mp4",f.sha256,"\ncover.jpg",f.cover_sha256,"\ncaption.txt",f.caption_sha256)' "$P/review.json"
```

Ba cặp phải giống hệt. Khác, hay thiếu mã nào → không giao `ghi_lich`; dừng lại với `Chờ vì` = `hoi`, `Câu hỏi` = "File <tên> trong gói đăng đã đổi sau khi kiểm. Anh đã đăng file nào lên TikTok? Duyệt = đã đăng đúng file đã kiểm (em ghi lịch), Bỏ = dừng ở đây".

## 4. Tab `Nguyên liệu`

Giá trị so sánh của một dòng là dòng `Nhật ký` `nguyen_lieu` `<mã>#<STT> mở | <Anh quyết> | <Ghi chú của anh>` mới nhất. Câu trả lời mới khi `Anh quyết` khác trống và một trong hai ô khác giá trị đó. Làm theo bảng của hợp đồng:

- `Sẽ làm lại` → nối `Nhật ký`, giữ dòng, nhắc theo `Hạn`.
- `Dùng luôn` → `Trạng thái` = `Dùng luôn`, `Cập nhật lúc`, `Nhật ký` `<mã>#<STT> dùng luôn: <Nhận xét>`.
- `Bỏ` → giao `ti-bien-kich` `bo_nguyen_lieu` kèm dòng đó. Khối trả về `next` = `Chờ anh`, `Chờ vì` = `ke_hoach`: dừng dòng `Tiến độ` (trước = trạng thái hiện tại, kể cả `Chờ duyệt kế hoạch`). Không đổi `Trạng thái` nào khác.
- **Dòng thu lại** (STT bằng `thu_lai_stt` của một mục `nhay_cam` có `quyet` = `thu_lai` mà chưa có `thay_bang`) nhận `Bỏ`, hay `Dùng luôn` khi `File` trống: chủ kênh không thu lại được. Không giao `bo_nguyen_lieu`, không giao lại `viet_kich_ban`. Giao `ti-bien-kich` `ghi_nhay_cam` kèm "thu lại không được: `<mã>#<STT>` `Bỏ`|`Dùng luôn`"; nó đổi `quyet` của mục đó thành `cat` (`Bỏ`) hay `giu` (`Dùng luôn`). Rồi nối `Nhật ký` `nguyen_lieu` `<mã>#<STT> không thu lại: cat` (hay `: giu`). `Dùng luôn`: `Trạng thái` = `Dùng luôn` như trên. `Bỏ`: `Nhận xét` = "Đã bỏ: cắt câu cũ" (dòng đóng bằng dòng `Nhật ký` đó). Dòng `Tiến độ` không đổi trạng thái.

Rồi xoá ô `Anh quyết` của dòng nguyên liệu. Dòng nhận một file mới (Phân cảnh trả `file` mới): xoá giá trị còn sót trong ô đó, nối dòng `mở` mới nếu dòng mở lại.

## 5. Dòng hỏi (`Mã` = `hoi`)

- Phân cảnh trả `code: null` kèm `outputs.hoi` = `{"loai","can_gi","yeu_cau","file"}` → nối một dòng hỏi (`STT` nối tiếp), `Trạng thái` = `Thiếu`, nối `Nhật ký` `nguyen_lieu` `hoi#<STT> mở | | `, và báo.
- Có câu trả lời (luật mục 4), **hoặc** `meta.json.story` của thư mục đó đã có giá trị (chủ kênh chuyển file gốc vào một thư mục câu chuyện): giao `ti-phan-canh` thư mục đó kèm câu trả lời. Khối trả về `ok` → `Trạng thái` = `Đã có`, `Nhận xét` = cách đã xử lý; xoá ô `Anh quyết`. `Bỏ` → không giao ai; `Trạng thái` = `Đã có`, `Nhận xét` = "Bỏ qua file này".
- Thư mục có dòng hỏi còn mở, hoặc dòng hỏi đã đóng bằng `Bỏ`, không bao giờ nằm trong danh sách giao Phân cảnh (dù `isNew: true`).
