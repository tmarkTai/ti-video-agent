// Loại chuyện và mốc của kênh. Nguồn: `kenh.json.chien_luoc` do chủ kênh duyệt lúc cài (ti-setup, bước khai mở).
//   chien_luoc = { loai_chuyen: [{so, ten, vi_du?}] (3–9 loại, `so` liền nhau từ 1, loại cuối là loại "không rõ thì ghi"),
//                  (loại có `tin_vui: true` là loại được hiện dòng tiến độ khi clip kể đúng tin vui đó)
//                  moc: ["…"] (các mốc được làm clip mốc; không khai = kênh không có clip mốc) }
// Kênh chưa khai → bộ mẫu của kênh tư vấn viên (để kênh cài trước bản này không vỡ). Khai sai → lỗi, không tự quay về bộ mẫu.

export const MAU_TU_VAN_VIEN = Object.freeze({
  loai_chuyen: [
    { so: 1, ten: "hợp đồng mới / tư vấn khách", tin_vui: true },
    { so: 2, ten: "chia sẻ nghề" },
    { so: 3, ten: "đi học cho nghề" },
    { so: 4, ten: "tiền về", tin_vui: true },
    { so: 5, ten: "tuyển được tư vấn viên mới", tin_vui: true },
    { so: 6, ten: "họp team" },
    { so: 7, ten: "đời thường" },
  ],
  moc: ["hợp đồng đầu", "hoa hồng đầu", "hết tháng"],
});

const chuoi = (x) => typeof x === "string" && x.trim() !== "";

function ra(nguon, cl) {
  const loai_chuyen = cl.loai_chuyen.map((l) => ({ so: l.so, ten: l.ten.trim(), ...(chuoi(l.vi_du) ? { vi_du: l.vi_du.trim() } : {}) }));
  return {
    ok: true,
    nguon,
    loai_chuyen,
    moc: (cl.moc ?? []).map((m) => m.trim()),
    tin_vui: cl.loai_chuyen.filter((l) => l.tin_vui === true).map((l) => l.so),
    mac_dinh: loai_chuyen[loai_chuyen.length - 1].so,
    cau: loai_chuyen.map((l) => `${l.so} ${l.ten}`).join(", "),
  };
}

/** @param {object|null} kenh nội dung kenh.json (hoặc null khi chưa có file) */
export function docChienLuoc(kenh) {
  const cl = kenh?.chien_luoc;
  if (cl == null) return ra("mau", MAU_TU_VAN_VIEN);
  const loi = [];
  const ds = cl.loai_chuyen;
  if (!Array.isArray(ds)) loi.push("chien_luoc.loai_chuyen phải là mảng [{so, ten}]");
  else {
    if (ds.length < 3 || ds.length > 9) loi.push(`chien_luoc.loai_chuyen cần 3 đến 9 loại, đang có ${ds.length}`);
    if (ds.some((l, i) => l?.so !== i + 1)) loi.push("chien_luoc.loai_chuyen: `so` phải liền nhau từ 1");
    if (ds.some((l) => !chuoi(l?.ten))) loi.push("chien_luoc.loai_chuyen: mỗi loại phải có tên");
    const ten = ds.filter((l) => chuoi(l?.ten)).map((l) => l.ten.trim().toLowerCase());
    if (new Set(ten).size !== ten.length) loi.push("chien_luoc.loai_chuyen: có tên trùng nhau");
  }
  if (cl.moc != null && (!Array.isArray(cl.moc) || cl.moc.some((m) => !chuoi(m)))) loi.push("chien_luoc.moc phải là mảng các chuỗi không rỗng");
  return loi.length ? { ok: false, loi } : ra("kenh", cl);
}
