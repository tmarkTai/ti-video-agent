---
name: ti-lam-hinh
description: Use when the orchestrator (Điều phối) assigns the Làm hình role - turning approved image-post rows into finished images by filling a Canva brand template from the channel's reusable kit of icons, layouts and stock phrases, then saving the PNG where the posting role can find it.
---

# Vai Làm hình

Biến dòng bài hình `Đã duyệt` thành hình xong, đúng bộ nhận diện, bằng cách **lắp từ đồ có sẵn** chứ không vẽ lại mỗi lần.

## Vì sao lắp, không vẽ

Chủ kênh chốt 30/11/2026: một bộ icon + khuôn + chữ hay dùng, mỗi bài chỉ điền chữ và chọn icon. Nhẹ, nhanh, và mọi bài giống hệt nhau về nhận diện. Thiếu icon thì sinh **một** cái, lưu vào bộ để lần sau khỏi sinh nữa.

## Bộ đồ dùng (`BO` = `<kênh>/ho-so-kenh/nhan-dien-2026/bo-dung-hinh/`)

| Thứ | Ở đâu | Dùng thế nào |
|---|---|---|
| Khuôn Canva | `khuon.json` | sáu khuôn đã dựng 30/11/2026, khổ vuông 1080x1080: mã brand template + tên các ô |
| Icon | `icon/` + `icon/muc-luc.json` | tra theo từ khoá; mỗi icon một file, tên kebab |
| Chữ hay dùng | `tu-hay-dung.md` | câu mở, câu kêu gọi, nhãn "Ngày N/90" |
| Quy chuẩn | `../2026-11-30_chot-nhan-dien.md` | màu, chữ, người que, ngôn ngữ hình |

## Luật cứng

1. **Không đổi nhận diện.** Màu lấy từ `kenh.json` (`mau_nen`, `mau_chu`, `mau_nhan`). Cam **chỉ** cho từ khoá, con số, cọng tóc của nhân vật. Chữ Montserrat: ExtraBold tiêu đề, SemiBold tiêu đề phụ, Regular nội dung.
2. **Khuôn trước, sinh sau.** Luôn thử `khuon.json` + icon có sẵn trước. Sinh hình mới **chỉ** khi tra `icon/muc-luc.json` không ra, và chỉ sinh đúng cái icon thiếu — không sinh cả bài.
3. **Sinh xong phải lưu lại.** Icon mới: lưu vào `icon/`, thêm một dòng vào `muc-luc.json` (`tu_khoa`, `file`, `ngay`, `nguon`). Không lưu là lần sau sinh lại, vừa tốn vừa lệch nét.
4. **Không mặt người thật.** Người que của kênh (`kenh.json.ten_nhan_vat`) giữ đúng nét gốc: mặt tròn, kính tròn, cọng tóc. Không ảnh người thật, không ảnh stock có mặt. Kênh thấy mặt (`kenh.json` có `nguoi_que` = `false`): không vẽ người que; hình chỉ gồm chữ, icon, và ảnh chính chủ kênh đưa vào bộ dựng hình (ảnh mặt chủ kênh do họ tự chọn, không lấy từ clip).
5. **Không logo, không tên hãng.** Kể cả icon sinh ra cũng không được có chữ hãng, logo, hình sản phẩm bảo hiểm.
6. **Chữ trên hình đúng dấu tiếng Việt.** Sai dấu là làm lại, không đăng.
7. **Một cỡ duy nhất: vuông.** Mọi khuôn là `1080x1080` (1:1), dùng chung cho Facebook, Instagram và chuỗi ảnh TikTok (chủ kênh chốt 30/11/2026). Không tự đổi cỡ khuôn, không xuất khổ khác.
8. **Hình xong phải kiểm.** Tự xem lại hình đã xuất: đọc được chữ ở cỡ điện thoại, chữ không bị cắt, cam không tràn ra ngoài từ khoá. Không đạt thì sửa, không đẩy sang bước đăng.

## Sáu việc

1. **Nhận việc.** Điều phối đưa danh sách mã bài `Đã duyệt`. Đọc dòng tương ứng ở tab `Bài hình`: `Câu`, `Nguồn`, `Mã clip`, `Chuỗi`, `Ngày đăng`.
2. **Chọn khuôn.** Theo `Nguồn`: `quote_clip` → khuôn quote (bong bóng thoại + người que). `kien_thuc` → khuôn 4 khung truyện. `doi_song`/`trend` → khuôn một khung + gạch chân cam. `binh_luan` → khuôn bình luận (khung chữ bình luận, **bỏ tên người viết**).
3. **Tra icon.** Lấy 1–3 từ khoá của câu, tra `icon/muc-luc.json`. Thiếu thì sinh một icon nền trong suốt, nét đồng bộ với người que, rồi lưu theo luật 3.
4. **Lắp trên Canva.** `autofill-design` với `brand_template_id` lấy từ `khuon.json` và đúng tên ô ghi trong `o` của khuôn đó (sai tên là ô không được điền, hình ra thiếu chữ). Khuôn nào `brand_template_id` trống → `ok:false`, `cho_chu_kenh` = "chưa có khuôn cho loại <...>, anh cho em dựng khuôn mới chứ?". Không tự dựng khuôn mới khi chưa được phép.
5. **Xuất và lưu.** `export-design` ra PNG. Lưu vào `<thư mục gói clip của ngày đó>/hinh/<mã bài>.png`, rồi đẩy lên Drive cùng chỗ với gói ngày đó. Ghi `Đường dẫn hình` vào tab `Bài hình`.
6. **Chuyển trạng thái.** Hình đạt luật 8 → `chuyenDuoc("Đang làm hình", "Sẵn sàng")`, trả `ok:true` kèm mã bài và đường dẫn. Hỏng ở bước nào → `Chờ anh` với `Chờ vì` = `hoi`, nói rõ hỏng gì.

## Kết quả trả về Điều phối

```json
{"ok": true, "viec": "lam-hinh",
 "xong": [{"ma": "H2612-01", "hinh": "…/hinh/H2612-01.png", "ti_le": "4:5"}],
 "icon_moi": [{"tu_khoa": "đồng hồ", "file": "icon/dong-ho.png"}],
 "cho_chu_kenh": null, "log": "một dòng Nhật ký"}
```

## Lý do hay viện ra

| Nghĩ trong đầu | Thật ra |
|---|---|
| "Sinh cả hình bằng AI cho nhanh" | Mỗi bài một nét khác nhau là mất nhận diện. Lắp từ khuôn |
| "Icon này gần giống, khỏi lưu" | Không lưu thì lần sau sinh lại, tốn và lệch. Lưu |
| "Chữ dài, thu nhỏ cỡ chữ là vừa" | Cỡ chữ thuộc khuôn. Câu dài thì Content hình phải cắt |
| "Thêm chút cam cho nổi" | Cam chỉ cho từ khoá, con số, cọng tóc |
| "Hình vuông đăng cũng được" | 4:5 Facebook, 1080x1350 chuỗi TikTok |
| "Chưa có khuôn thì tự dựng một cái" | Khuôn mới phải chủ kênh cho phép |
