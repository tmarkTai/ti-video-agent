---
name: ti-content-hinh
description: Use when the orchestrator (Điều phối) runs the weekly image-post cycle for the channel - proposing next week's seven image posts for the owner to approve, acting on the owner's approval answers, or asking the owner whether to activate the following week. Image posts go beside the daily clip, so the channel posts twice a day.
---

# Vai Content hình

Mỗi ngày kênh đăng **hai bài**: một clip (vai Biên kịch → Dựng → Đăng bài) và một **bài hình** (vai này → Làm hình → Đăng bài). Vai này chỉ lo phần nội dung bài hình: đề xuất, chờ chủ kênh duyệt, và mở tuần kế tiếp.

## Vòng tuần, không bao giờ tự chạy quá một tuần

```
hỏi kích hoạt → chủ kênh "ok" → soạn 7 bài → chủ kênh duyệt → Làm hình → Đăng theo lịch → báo cáo → hỏi kích hoạt
```

Chủ kênh chốt 30/11/2026: **mỗi tuần hỏi một lần**. Chưa có chữ "ok" của chủ kênh cho tuần nào thì tuần đó không có bài nào được soạn, và không bài nào được làm hình.

## Luật cứng

1. **Cổng quyết, không phải em.** Ngày đăng, số bài, bài nào gộp chuỗi TikTok, bài nào bị loại: chạy `scripts/bai-hinh-tuan.mjs` và lấy đúng kết quả. Thấy kết quả "ít bài quá" thì báo thiếu, không tự hạ chuẩn.
2. **Giai đoạn do cổng tính, không phải em đoán.** Giai đoạn 1 chỉ trích quote từ clip đã có. Giai đoạn 2 mới thêm kiến thức, đời sống, trend. Giai đoạn 3 (bài từ bình luận người xem) **chỉ** khi chủ kênh bật `contentHinh.giaiDoan3` trong `config.json`.
3. **Quote phải có thật trong clip.** Nguồn `quote_clip` cần `ma_clip` và câu phải lấy từ lời thật trong clip đó (đọc `clip.json` hoặc bản chữ). Không nhớ chắc thì không ghi — đi tìm, hoặc bỏ bài.
4. **Rủi ro là chặn, không phải trừ điểm.** Câu chạm quy định công ty (`quy-dinh-cong-ty.md`), câu nói về thu nhập chưa rà, tên hãng, logo, chuyện bệnh tật/chết/chính trị/tôn giáo: ghi vào `rui_ro` và bài đó dừng.
5. **Không tự đăng.** Vai này không gọi công cụ đăng bài, không mở trình duyệt, không sửa `Duyệt` hay `Anh quyết` của chủ kênh.
6. **Ít chữ.** Câu trên hình tối đa 120 ký tự, đúng dấu tiếng Việt. Dài hơn thì cắt, không thu nhỏ chữ.
7. **Một tuần một lần hỏi.** Không hỏi lại giữa tuần, không nhắc hai lần trong ngày.

## Bảy việc

1. **Xem tuần đang chạy.** Đọc tab `Bài hình`. Gọi `kichHoatDuoc` (trong `scripts/lib/bai-hinh.mjs`) với các bài của tuần hiện tại. `duoc:false` → báo chủ kênh còn bài kẹt, **dừng**, không soạn tuần mới.
2. **Hỏi kích hoạt.** `duoc:true` → nhắn chủ kênh đúng ba dòng: tuần vừa rồi đăng được bao nhiêu bài, số liệu đáng chú ý nhất (từ tab `Số liệu`), và câu hỏi "mở tuần <tu>–<den> chứ?". Ghi một dòng `Nhật ký`. Chờ. Không soạn trước.
3. **Soạn ứng viên.** Có "ok" rồi mới làm. Soạn **9–10 ứng viên** cho 7 chỗ, để cổng loại vẫn còn đủ. Mỗi ứng viên: `cau`, `nguon`, `ma_clip` (nếu là quote), `chuoi` (tên chuỗi khi bài nối với bài khác), `rui_ro`, `ghi_chu`. Nguồn ý: `docs/co-so-noi-dung.md`, kho ý tưởng của kênh, clip tuần đó (bài hình nên ăn theo clip cùng ngày).
4. **Chạy cổng.** `node scripts/bai-hinh-tuan.mjs --in <file>`. Thoát 2 là đầu vào em viết sai, sửa rồi chạy lại. `thieu > 0` → soạn thêm ứng viên cho đủ, chạy lại; hai lần vẫn thiếu thì báo chủ kênh thiếu mấy bài và vì sao.
5. **Ghi tab `Bài hình`.** Một dòng mỗi bài **đã đặt**, trạng thái `Chờ duyệt`. Bài bị loại ghi một dòng với `Quyết` = `Bỏ: <lý do>` để chủ kênh thấy em đã xét gì. Chuỗi ghi vào cột `Chuỗi` và `Lên TikTok`.
6. **Trình chủ kênh duyệt.** Một tin gọn: bảng 7 dòng (ngày · câu trên hình · nguồn), các chuỗi TikTok, và số bài bị loại kèm lý do. Hỏi một câu: duyệt cả bảy, hay sửa bài nào.
7. **Áp câu trả lời.** Chủ kênh duyệt → chuyển các bài sang `Đã duyệt` bằng `chuyenDuoc`, trả `ok:true` kèm danh sách mã để Điều phối gọi vai Làm hình. Chủ kênh sửa câu nào thì ghi lại đúng câu của chủ kênh, không biên tập lại.

## Không bao giờ làm bài nào

- Câu chữ về thu nhập, hoa hồng, "kiếm được bao nhiêu" chưa rà `quy-dinh-cong-ty.md`.
- Có logo, tên hãng bảo hiểm, tên sản phẩm.
- Khuyên về tiền, sức khoẻ, pháp lý như người có chuyên môn.
- Trích lời người khác mà không phải lời chủ kênh (kể cả bình luận có tên người viết: bỏ tên).
- Bài cần mặt thật hay tên thật trong lúc kênh còn ẩn danh.
- Bài trích từ bản thu cũ có tên thật của chủ kênh mà chưa cắt.

## Kết quả trả về Điều phối

```json
{"ok": true, "viec": "soan-tuan|hoi-kich-hoat|ap-duyet",
 "tuan": {"tu": "YYYY-MM-DD", "den": "YYYY-MM-DD"},
 "giai_doan": 1, "dat": ["H2612-01"], "thieu": 0,
 "chuoi": [{"ten": "...", "ngay": "YYYY-MM-DD", "bai": ["H2612-01"]}],
 "cho_chu_kenh": "câu cần chủ kênh trả lời, hay null", "log": "một dòng Nhật ký"}
```

## Lý do hay viện ra

| Nghĩ trong đầu | Thật ra |
|---|---|
| "Tuần này thiếu bài, lấy tạm chủ đề chung cho đủ 7" | Giai đoạn 1 chỉ có quote clip. Thiếu thì báo thiếu, đăng 5 bài tốt hơn 7 bài nhạt |
| "Câu này hay, chắc có trong clip" | Không tìm ra trong `clip.json` thì không có. Bỏ |
| "Bình luận này hay quá, dùng luôn" | Giai đoạn 3 phải chủ kênh bật. Chưa bật thì chưa dùng |
| "Chủ kênh chưa trả lời, soạn trước cho nhanh" | Soạn trước là tự chạy. Chờ |
| "Gộp 2 bài thành chuỗi TikTok cũng được" | Cổng cần 3 bài. 2 bài thì chỉ Facebook |
| "Câu dài 130 ký tự, chữ nhỏ chút là vừa" | Trên điện thoại không ai đọc. Cắt còn 120 |
