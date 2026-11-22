# Phụ đề khớp tiếng

Chạy ở mục 8 của SKILL.md, sau khi đã nạp phụ đề.

## 1. Mức kiểm theo bản chép lời

Giờ phụ đề lấy từ bản chép DTW của chính `media/loi.wav` (mục 3c của SKILL.md, `data/loi-chep.json`). Đọc `timing`, `dtw_loi`, `onsetError {median, p90, n}`, `alignment {moved, maxShift, unplaced}` của file đó (dự án cũ chưa có file này: chạy mục 3c trước):

| Thấy | Mức |
|---|---|
| `timing` = `dtw`, `onsetError.n` ≥ 5, `alignment.unplaced` = 0 | Thường: chạy `caption-sync-check`, sửa theo `offset` nếu lệch |
| `timing` = `token` (có `dtw_loi`), hoặc `onsetError.n` < 5, hoặc `alignment.unplaced` > 0 | **Kỹ**: bắt buộc `caption-sync-check` mã 0; điểm nào `khong_do_duoc`, hoặc `coverage` < 0,5, thì kiểm tay 5 điểm theo dạng sóng (mục 3) |

Ghi vào `log`: `timing`, `onsetError.p90`, `alignment.unplaced`, `coverage`, cách đã kiểm.

## 2. `caption-sync-check`

```bash
node "$REPO/scripts/caption-sync-check.mjs" "$P"; echo "mã $?"
```

Chọn điểm đo ở **chỗ bắt đầu một đoạn tiếng** trên `media/loi.wav` (trước đó lặng ≥ 0,25 s), sau thẻ tiêu đề, rải đều tối đa 5 điểm; mỗi điểm so giờ bắt đầu nhóm phụ đề gần nhất với lúc tiếng thật sự bắt đầu (`onset`, bỏ qua hơi thở), ngưỡng 0,25 s. Lời nói liền một mạch không có chỗ bắt đầu nào để so: nhóm đó là `khong_do_duoc`, không bao giờ là `tre`. In `{ok, tolerance, titleEnd, coverage, measurable, maxAbsOffset, spots:[{index,start,onset,text,offset,state}]}`. `state`: `khop`, `som` (`offset` âm, phụ đề hiện sớm), `tre` (dương, trễ), `khong_do_duoc`, `khong_co_tieng`. `coverage` = số điểm đo được / min(5, số nhóm). `ok` chỉ khi không điểm đo được nào lệch quá ngưỡng **và** `coverage` ≥ 0,5. Mã 0 đạt, 3 không đạt (lệch, hoặc đo được quá ít điểm), 1 thiếu file.

**Luôn đọc `bo_qua.n`** (in cùng kết quả: `bo_qua: {n, onsets}`). Đó là số đầu đoạn tiếng máy bỏ, không đo, vì nằm dưới đuôi nhóm phụ đề trước (nhóm trước còn hiện khi tiếng mới bắt đầu). `bo_qua.n` > 0: mở `onsets` đó, kiểm tay từng giây theo dạng sóng (mục 3) dù `ok` là `true`, vì chính chỗ đó là nơi phụ đề hay trễ hay chồng. Ghi `bo_qua.n` vào `log`.

Mỗi điểm `som`/`tre`: dời mọi từ của câu chứa `text` đó trong `data/phu-de.json` thêm `−offset` giây, nạp lại phụ đề, đo lại tới khi không còn điểm lệch. Không bao giờ sửa `captions.html` bằng tay. `timing` là `dtw` mà vẫn lệch: vẫn sửa theo `offset`, ghi `log`.

## 3. Kiểm tay 5 điểm theo dạng sóng (khi đo máy không đủ)

Chọn 5 câu rải đều (đầu, 25%, 50%, 75%, cuối); với mỗi câu, `t` = giờ bắt đầu nhóm phụ đề của nó trong `data/phu-de.json`:

```bash
cd "$P" && ffmpeg -hide_banner -loglevel error -y -ss <t − 1> -t 2 -i media/loi.wav -filter_complex "showwavespic=s=1200x240:split_channels=0" -frames:v 1 "_song-<i>.png"
npx --yes hyperframes@0.9.77 snapshot --at <t − 0.1>,<t + 0.1>
```

Mở ảnh sóng bằng Read: giữa ảnh (pixel 600) là `t`, mỗi 60 px là 0,1 s. Chỗ sóng bắt đầu nhô lên của câu đó phải nằm trong ±0,25 s quanh giữa ảnh (pixel 450–750). Khung `t − 0,1` chưa có chữ câu mới; khung `t + 0,1` đã có. Lệch thì dời câu đó như mục 2, kiểm lại. Xoá `_song-*.png` khi xong. Ghi kết quả từng điểm vào `log`.

## 4. Lỗi phụ đề khác

| Lỗi | Cách kiểm |
|---|---|
| Phụ đề đè thẻ, tiêu đề, chữ khối che, chữ lớn của cảnh người que | `check` báo `content_overlap`: dời thời gian hoặc đổi `day_phu_de` |
| Nhóm phụ đề chồng nhau | Soát `data-s`/`data-e` liên tiếp trong `captions.html`; chồng thì gộp hai câu ngắn trong `phu-de.json` |
| Từ ghép bị tách ("gia \| đình") | Chia lại câu trong `phu-de.json` cho từ ghép nằm chung một nhóm |
| Chữ tràn khung vài px | `check` báo tràn: thêm `--ky-tu 18` khi nạp phụ đề |
| Chữ đầu câu mất | Nghe đầu câu ở 5 điểm: chữ đầu phải có mặt |
