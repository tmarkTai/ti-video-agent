// Cổng ngân sách một lượt chạy: quyết lượt này còn được nhận việc mới hay không.
// Luật nằm ở đây, không nằm trong lời skill, để mọi lượt cho cùng một kết quả.
//
// Vì sao có cổng này: hạn mức Claude là của cả ngày, không của một lượt. Một lượt 8h
// chạy dài có thể ăn hết hạn mức, rồi lượt 20h và các phiên chăm sóc kênh không chạy
// được — mà không ai biết trước. Trần phút chặn chuyện đó, và số phút ghi vào `Nhật ký`
// cho chủ kênh thấy lượt nào đắt.
//
// Hết trần nghĩa là **không nhận việc mới**, không phải bỏ việc đang làm: clip đang dở
// làm xong khối hiện tại rồi đóng (ghi Sheet, nhả khoá). Bỏ giữa để lại trạng thái lệch.

/** Trần phút của một lượt, theo chế độ. Đổi số ở đây, không rải ra skill. */
export const TRAN_PHUT = {
  "hang-ngay": 90,
  "soan-ke-hoach": 30,
  "nhac-duyet": 10,
  "khoa-ke-hoach": 15,
  "bao-cao-tuan": 20,
  "quet-trend": 20,
  "tuan-content-hinh": 30,
  "so-lieu-24h": 15,
  mac_dinh: 30,
};

const PHUT = 60000;

/** Trần của một chế độ; chế độ chưa có trong bảng dùng `mac_dinh` (không ai được chạy vô hạn). */
export function tranPhut(cheDo) {
  const t = TRAN_PHUT[String(cheDo ?? "")];
  return typeof t === "number" ? t : TRAN_PHUT.mac_dinh;
}

function moc(x) {
  if (typeof x !== "string" || !x) return null;
  const t = Date.parse(x);
  return Number.isNaN(t) ? null : t;
}

/**
 * Số phút đã chạy, làm tròn xuống. `null` khi không đo được (thời điểm hỏng hoặc thiếu).
 * Đồng hồ chạy lùi thì tính 0, không tính số âm.
 */
export function soPhut(batDauLuc, bayGio) {
  const a = moc(batDauLuc);
  const b = moc(bayGio) ?? Date.now();
  if (a === null) return null;
  return Math.max(0, Math.floor((b - a) / PHUT));
}

/**
 * Lượt này còn nhận việc mới không.
 *
 * Trả { nhan, da_chay_phut, tran_phut, ly_do }. `nhan` false là hết trần: không giao
 * thêm clip nào trong lượt này.
 *
 * Không đo được thời gian (thiếu hoặc hỏng thời điểm bắt đầu) thì **vẫn nhận việc**:
 * một cổng đo không được không bao giờ được phép làm dừng cả bộ. Lý do có ghi ra để
 * vào `Nhật ký`.
 *
 * Mỗi lần gọi tự tính từ `batDauLuc` truyền vào, không giữ trạng thái nào — nên ngày 25,
 * khi lượt `hang-ngay` chạy thêm `khoa-ke-hoach`, hai việc đó có hai đồng hồ riêng:
 * gọi lần sau với `batDauLuc` là lúc bắt đầu việc thêm và `cheDo` là `khoa-ke-hoach`.
 */
export function conNhanViecMoi({ batDauLuc, bayGio, cheDo } = {}) {
  const tran = tranPhut(cheDo);
  const da = soPhut(batDauLuc, bayGio);
  if (da === null) {
    return { nhan: true, da_chay_phut: null, tran_phut: tran, ly_do: "không đo được thời gian lượt, chạy tiếp" };
  }
  if (da >= tran) {
    return { nhan: false, da_chay_phut: da, tran_phut: tran, ly_do: `hết trần: đã chạy ${da} phút, trần ${tran} phút` };
  }
  return { nhan: true, da_chay_phut: da, tran_phut: tran, ly_do: `còn trần: đã chạy ${da} phút, trần ${tran} phút` };
}

/**
 * Dòng `Ghi chú` của `Nhật ký` cuối lượt: `HEAD abc1234 · 73 phút · 4 clip`.
 *
 * Thiếu sha thì bỏ hẳn đoạn đó; thời điểm hỏng thì bỏ đoạn phút. Không bao giờ in
 * `undefined` hay `NaN` vào Sheet — dòng ghi được là dòng còn đọc được.
 */
export function moTaLuot({ batDauLuc, ketThucLuc, soClip, sha } = {}) {
  const phan = [];
  const s = typeof sha === "string" ? sha.trim() : "";
  if (s) phan.push(`HEAD ${s.slice(0, 7)}`);
  const da = soPhut(batDauLuc, ketThucLuc);
  if (da !== null) phan.push(`${da} phút`);
  const n = Number(soClip);
  phan.push(`${Number.isFinite(n) && n > 0 ? Math.floor(n) : 0} clip`);
  return phan.join(" · ");
}
