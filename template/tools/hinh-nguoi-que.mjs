// Bộ hình chung của nhân vật người que và đồ vật — MỘT nguồn duy nhất cho:
//   tools/ve-nguoi-que.mjs (sinh SVG, chép vào composition, ảnh tổng hợp docs/)
//   tools/nap-cat.mjs      (tên tư thế/đồ vật hợp lệ, kích thước để kiểm bố cục)
//
// Hệ toạ độ người que: hộp 400×600 đơn vị, bàn chân chạm sàn ở y = 560, nét thân W = 12.
// Đồ vật vẽ CÙNG đơn vị (1 đơn vị đồ vật = 1 đơn vị người que khi scale = 1), gốc (0, 0) là
// điểm giữa đáy (chỗ chạm sàn), y âm hướng lên. Nhờ vậy nét đồ vật dày bằng nét người que.
//
// Màu theo VAI TRÒ (giống style.css):
//   người que: nét = "nen", mặt = "chu", nét nhấn = "nhan"  (trên nền tối, composition cảnh tự đảo)
//   đồ vật:    nét = "chu", phần nhấn = "nhan", phần tô kín = "nen"
//
// THÊM MỘT ĐỒ VẬT: viết một mục trong PROPS = { ten, box: [x0, y0, x1, y1], draw: (p) => chuỗi SVG },
// dùng p.line(d, độ_dày, vai_trò) / p.dot(x, y, r, vai_trò) / p.shape(thẻ, thuộc_tính, {fill, stroke}).
// Rồi chạy: node tools/ve-nguoi-que.mjs  (tự chép vào composition và vẽ lại ảnh tổng hợp).

export const HEX = { nhan: "#FFD23F", nen: "#15171C", chu: "#FFF8EA" };
export const W = 12; // nét thân
export const VB = "0 0 400 600";
export const FLOOR = 560; // y bàn chân trong hộp người que

/** Bộ bút vẽ. mode "hex": mã màu (file SVG độc lập); "var": biến CSS (composition). */
export function painter(mode = "hex", hex = HEX) {
  const paint = (o) =>
    mode === "hex"
      ? Object.entries(o)
          .map(([k, r]) => `${k}="${hex[r]}"`)
          .join(" ")
      : `style="${Object.entries(o)
          .map(([k, r]) => `${k}: var(--mau-${r})`)
          .join("; ")}"`;
  const line = (d, w = W, role = "nen", cls = "") =>
    `<path${cls ? ` class="${cls}"` : ""} d="${d}" fill="none" ${paint({ stroke: role })} stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const dot = (x, y, r, role = "nen") => `<circle cx="${x}" cy="${y}" r="${r}" ${paint({ fill: role })}/>`;
  // nét nhấn có lót mực bên dưới để đọc được trên nền sáng lẫn tối (lớp lót có class sm-lot)
  const accent = (d, w = 9) => line(d, w + 9, "nen", "sm-lot") + line(d, w, "nhan");
  // hình kín: shape("circle", 'cx="0" cy="-20" r="10"', { fill: "nen", stroke: "chu" }, 12)
  const shape = (tag, attrs, roles, w = W) =>
    `<${tag} ${attrs} ${paint(roles)}${roles.stroke ? ` stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"` : ""}/>`;
  return { paint, line, dot, accent, shape };
}

// ======================= NGƯỜI QUE =======================

function mouths(p) {
  return {
    cuoi: p.line("M182 170 Q200 184 218 170", 7),
    ke: p.line("M184 172 Q200 180 216 172", 7),
    mo: `<path d="M178 166 Q200 200 222 166 Z" ${p.paint({ fill: "nen", stroke: "nen" })} stroke-width="5" stroke-linejoin="round"/>`,
    ngo: p.line("M184 176 Q192 170 200 176 Q208 182 216 176", 6),
    buon: p.line("M186 180 Q200 170 214 180", 7),
    o: `<circle cx="200" cy="176" r="9" fill="none" ${p.paint({ stroke: "nen" })} stroke-width="6"/>`,
  };
}

/** Đầu: tròn, kính tròn, một lọn tóc dựng. o = { dx, dy, rot, ex, ey } để cúi/ngẩng/liếc. */
export function head(p, mouth = "cuoi", o = {}) {
  const { dx = 0, dy = 0, rot = 0, ex = 0, ey = 0 } = o;
  const inner = [
    p.line("M196 64 C186 26 226 12 238 38", 10), // lọn tóc
    `<circle cx="200" cy="130" r="68" ${p.paint({ fill: "chu", stroke: "nen" })} stroke-width="${W}"/>`,
    // kính tròn
    `<circle cx="172" cy="128" r="20" ${p.paint({ fill: "chu", stroke: "nen" })} stroke-width="7"/>`,
    `<circle cx="228" cy="128" r="20" ${p.paint({ fill: "chu", stroke: "nen" })} stroke-width="7"/>`,
    p.line("M192 126 Q200 119 208 126", 6),
    `<g class="sm-mat">${p.dot(174 + ex, 130 + ey, 5.5)}${p.dot(226 + ex, 130 + ey, 5.5)}</g>`,
    mouths(p)[mouth],
  ].join("");
  return dx || dy || rot ? `<g transform="translate(${dx} ${dy}) rotate(${rot} 200 198)">${inner}</g>` : inner;
}

/**
 * Các tư thế. Mỗi tư thế: armL (chuỗi), armR { shoulder, elbow, fore }, mouth, head (lệch đầu),
 * legs / torso (nếu khác dáng đứng), extra (phụ kiện), top = mép trên hình (đơn vị, để kiểm bố cục).
 */
export function poses(p) {
  const { line, dot, accent } = p;
  const ARM_DOWN_L = () => line("M200 252 L160 322 L152 392") + dot(152, 392, 10);
  return {
    dung_ke: {
      ten: "Đứng kể",
      top: 10,
      mouth: "ke",
      armL: ARM_DOWN_L(),
      armR: { shoulder: "M200 252 L258 318", elbow: [258, 318], fore: line("M258 318 L300 262") + dot(300, 262, 11) },
      extra: "",
    },
    chi_tay: {
      ten: "Chỉ tay",
      top: 10,
      mouth: "cuoi",
      armL: ARM_DOWN_L(),
      armR: {
        shoulder: "M200 252 L272 214",
        elbow: [272, 214],
        fore: line("M272 214 L338 166") + dot(338, 166, 10) + line("M338 166 L366 146", 9),
      },
      extra: "",
    },
    vay: {
      ten: "Vẫy tay",
      top: 10,
      mouth: "mo",
      armL: ARM_DOWN_L(),
      armR: {
        shoulder: "M200 252 L274 232",
        elbow: [274, 232],
        fore: line("M274 232 L300 150") + dot(300, 146, 14) + accent("M330 120 Q342 136 334 156", 6) + accent("M350 106 Q368 134 354 166", 6),
      },
      extra: "",
    },
    gai_dau: {
      ten: "Gãi đầu",
      top: 4,
      mouth: "ngo",
      armL: line("M200 252 L150 304 L188 350") + dot(188, 350, 10), // chống hông
      armR: { shoulder: "M200 252 L292 262", elbow: [292, 262], fore: line("M292 262 L262 84") + dot(262, 82, 11) },
      extra: `<g class="sm-fx">${accent("M304 40 C304 14 344 14 344 40 C344 58 324 60 324 80", 8)}${dot(324, 100, 9, "nen")}${dot(324, 100, 5, "nhan")}</g>`,
    },
    gio_tay: {
      ten: "Giơ tay mừng",
      top: 10,
      mouth: "mo",
      armL: line("M200 252 L130 200 L104 112") + dot(104, 110, 12),
      armR: { shoulder: "M200 252 L270 200", elbow: [270, 200], fore: line("M270 200 L296 112") + dot(296, 110, 12) },
      extra: `<g class="sm-fx">${accent("M80 74 L58 52", 7)}${accent("M72 112 L42 112", 7)}${accent("M320 74 L342 52", 7)}${accent("M328 112 L358 112", 7)}</g>`,
    },
    // ---- tư thế kể chuyện ----
    ngoi: {
      ten: "Ngồi gục",
      top: 158,
      mouth: "buon",
      // lưng còng, khuỷu tay chống lên đầu gối, hai tay buông thõng, đầu gục
      head: { dx: 32, dy: 142, rot: 24, ex: 3, ey: 9 },
      torso: line("M190 478 Q194 404 232 340"),
      legs: line("M190 480 L290 470 L298 554 L324 558") + line("M190 484 L276 482 L272 554 L296 558"),
      armL: line("M228 358 L264 438 L258 506") + dot(258, 508, 10),
      armR: { shoulder: "M228 358 L280 430", elbow: [280, 430], fore: line("M280 430 L276 500") + dot(276, 502, 10) },
      extra: "",
    },
    cui_dau: {
      ten: "Cúi đầu",
      top: 36,
      mouth: "buon",
      head: { dx: 4, dy: 26, ey: 9 },
      armL: line("M200 254 L170 328 L164 398") + dot(164, 400, 10),
      armR: { shoulder: "M200 254 L230 328", elbow: [230, 328], fore: line("M230 328 L236 398") + dot(236, 400, 10) },
      extra: "",
    },
    nhin_len: {
      ten: "Nhìn lên",
      top: 6,
      mouth: "o",
      head: { dy: -4, rot: -10, ex: 3, ey: -9 },
      armL: line("M200 252 L160 316 L148 384") + dot(148, 386, 10),
      armR: { shoulder: "M200 252 L240 316", elbow: [240, 316], fore: line("M240 316 L252 384") + dot(252, 386, 10) },
      extra: "",
    },
    di_bo: {
      ten: "Đi bộ",
      top: 10,
      mouth: "ke",
      head: { dx: 6 },
      // hai chân là hai nhóm riêng để đưa qua lại (xoay quanh hông 200,398)
      legs:
        `<g class="sm-leg-l" transform="rotate(18 200 398)">${line("M200 398 L200 556 L226 560")}</g>` +
        `<g class="sm-leg-r" transform="rotate(-18 200 398)">${line("M200 398 L200 556 L226 560")}</g>`,
      armL: `<g class="sm-swing-l" transform="rotate(-16 200 252)">${line("M200 252 L196 326 L202 392")}${dot(202, 394, 10)}</g>`,
      armR: {
        shoulder: "M200 252 L204 326",
        elbow: [204, 326],
        fore: line("M204 326 L198 392") + dot(198, 394, 10),
        swing: true,
      },
      extra: "",
    },
    om_dau: {
      ten: "Ôm đầu",
      top: 6,
      mouth: "ngo",
      head: { dy: 4, ey: 2 },
      armL: line("M200 252 L118 198 L146 98") + dot(146, 96, 11),
      armR: { shoulder: "M200 252 L282 198", elbow: [282, 198], fore: line("M282 198 L254 98") + dot(254, 96, 11) },
      extra: "",
    },
    giang_tay: {
      ten: "Giang tay",
      top: 10,
      mouth: "ke",
      head: { rot: 8 },
      armL: line("M200 248 L150 318 L88 290") + dot(86, 290, 10),
      armR: { shoulder: "M200 248 L250 318", elbow: [250, 318], fore: line("M250 318 L312 290") + dot(314, 290, 10) },
      extra: "",
    },
    cam_dien_thoai: {
      ten: "Cầm điện thoại",
      top: 16,
      mouth: "ke",
      head: { dx: 4, dy: 6, rot: 10, ex: 6, ey: 7 },
      armL: ARM_DOWN_L(),
      armR: {
        shoulder: "M200 252 L258 338",
        elbow: [258, 338],
        fore:
          line("M258 338 L264 270") +
          `<rect x="244" y="196" width="46" height="78" rx="9" ${p.paint({ fill: "chu", stroke: "nen" })} stroke-width="8"/>` +
          dot(278, 210, 5, "nhan") +
          dot(264, 272, 10),
      },
      extra: "",
    },
  };
}

export const POSE_NAMES = Object.keys(poses(painter("hex")));
export const POSE_TEN = Object.fromEntries(Object.entries(poses(painter("hex"))).map(([k, v]) => [k, v.ten]));
export const POSE_TOP = Object.fromEntries(Object.entries(poses(painter("hex"))).map(([k, v]) => [k, v.top]));

/** Một người que hoàn chỉnh (nhóm sm-fig). */
export function figure(p, key, { filterId } = {}) {
  const pose = poses(p)[key];
  const [ex, ey] = pose.armR.elbow;
  const LEGS = p.line("M200 398 L160 556 L136 560") + p.line("M200 398 L240 556 L264 560");
  const armR =
    `${p.line(pose.armR.shoulder)}<g class="sm-fore-r" data-ex="${ex}" data-ey="${ey}">${pose.armR.fore}</g>`;
  const body = [
    `<g class="sm-legs">${pose.legs || LEGS}</g>`,
    `<g class="sm-torso">${pose.torso || p.line("M200 198 L200 398")}</g>`,
    `<g class="sm-arm-l">${pose.armL}</g>`,
    pose.armR.swing
      ? `<g class="sm-arm-r"><g class="sm-swing-r" transform="rotate(16 200 252)">${armR}</g></g>`
      : `<g class="sm-arm-r">${armR}</g>`,
    `<g class="sm-head">${head(p, pose.mouth, pose.head)}</g>`,
    pose.extra,
  ].join("");
  return `<g class="sm-fig"${filterId ? ` filter="url(#${filterId})"` : ""}>${body}</g>`;
}

// ======================= ĐỒ VẬT =======================
// box = [x0, y0, x1, y1] (đơn vị), gốc (0,0) là giữa đáy. Nét chính W = 12 như người que.

function miniPerson(p, cx, h) {
  const r = Math.round(h * 0.13);
  const top = -h;
  const neck = top + 2 * r;
  const hip = Math.round(-h * 0.36);
  const sh = neck + Math.round(h * 0.08);
  return [
    p.line(`M${cx} ${neck} L${cx} ${hip}`, 10, "chu"),
    p.line(`M${cx} ${hip} L${cx - Math.round(h * 0.12)} 0`, 10, "chu"),
    p.line(`M${cx} ${hip} L${cx + Math.round(h * 0.12)} 0`, 10, "chu"),
    p.line(`M${cx - Math.round(h * 0.2)} ${sh + Math.round(h * 0.28)} L${cx} ${sh} L${cx + Math.round(h * 0.2)} ${sh + Math.round(h * 0.28)}`, 10, "chu"),
    p.shape("circle", `cx="${cx}" cy="${top + r}" r="${r}"`, { fill: "nen", stroke: "chu" }, 10),
  ].join("");
}

export const PROPS = {
  ghe: {
    ten: "Ghế",
    box: [-110, -330, 48, 0],
    draw: (p) =>
      // mặt ghế ngắn phía trước (tới x 36) để ống chân của tư thế "ngoi" (x ≈ 72–98) nằm hẳn ngoài ghế
      p.line("M-96 -84 L40 -84", W, "chu") +
      p.line("M-96 -84 L-108 -320", W, "chu") +
      p.line("M-88 -84 L-88 0", W, "chu") +
      p.line("M32 -84 L32 0", W, "chu") +
      p.line("M-88 -38 L32 -38", 8, "chu"),
  },
  ban: {
    ten: "Bàn",
    box: [-190, -230, 190, 0],
    draw: (p) => p.line("M-184 -220 L184 -220", W, "chu") + p.line("M-150 -220 L-150 0", W, "chu") + p.line("M150 -220 L150 0", W, "chu"),
  },
  dien_thoai: {
    ten: "Điện thoại",
    box: [-66, -232, 66, 0],
    draw: (p) =>
      p.shape("rect", 'x="-58" y="-226" width="116" height="220" rx="20"', { fill: "nen", stroke: "chu" }) +
      p.line("M-16 -202 L16 -202", 6, "chu") +
      p.line("M-34 -160 L30 -160", 6, "chu") +
      p.line("M-34 -130 L12 -130", 6, "chu") +
      p.dot(34, -196, 9, "nhan"),
  },
  hoa_don: {
    ten: "Hoá đơn",
    box: [-104, -300, 104, 0],
    draw: (p) =>
      p.shape(
        "path",
        'd="M-96 -292 L96 -292 L96 -26 L72 -8 L48 -26 L24 -8 L0 -26 L-24 -8 L-48 -26 L-72 -8 L-96 -26 Z"',
        { fill: "nen", stroke: "chu" },
      ) +
      p.line("M-64 -248 L40 -248", 8, "chu") +
      p.line("M-64 -210 L64 -210", 6, "chu") +
      p.line("M-64 -178 L20 -178", 6, "chu") +
      p.line("M-64 -146 L52 -146", 6, "chu") +
      p.line("M-64 -104 L64 -104", 5, "chu") +
      p.line("M8 -68 L64 -68", W, "nhan"),
  },
  vi_tien_rong: {
    ten: "Ví tiền rỗng",
    box: [-136, -196, 160, 0],
    draw: (p) =>
      p.shape("rect", 'x="-128" y="-186" width="256" height="180" rx="24"', { fill: "nen", stroke: "chu" }) +
      p.line("M-100 -186 L-100 -6", 6, "chu") +
      p.shape("rect", 'x="40" y="-128" width="112" height="66" rx="18"', { fill: "nen", stroke: "chu" }) +
      p.dot(82, -95, 11, "nhan"),
  },
  canh_cua: {
    ten: "Cánh cửa",
    box: [-166, -528, 166, 0],
    draw: (p) =>
      p.line("M-120 0 L-120 -520 L120 -520 L120 0", W, "chu") +
      p.line("M-84 -480 L84 -480 L84 -290 L-84 -290 Z", 6, "chu") +
      p.line("M-160 0 L160 0", W, "chu") +
      p.dot(84, -238, 13, "nhan"),
  },
  dong_ho: {
    ten: "Đồng hồ",
    box: [-112, -228, 112, 0],
    draw: (p) =>
      p.shape("circle", 'cx="0" cy="-114" r="104"', { fill: "nen", stroke: "chu" }) +
      p.line("M0 -204 L0 -186", 8, "chu") +
      p.line("M0 -24 L0 -42", 8, "chu") +
      p.line("M-90 -114 L-72 -114", 8, "chu") +
      p.line("M90 -114 L72 -114", 8, "chu") +
      p.line("M0 -114 L0 -174", 10, "chu") +
      p.line("M0 -114 L46 -94", 10, "nhan") +
      p.dot(0, -114, 9, "chu"),
  },
  den_duong: {
    ten: "Đèn đường",
    box: [-52, -846, 172, 0],
    draw: (p) =>
      p.line("M-44 0 L44 0", W, "chu") +
      p.line("M0 0 L0 -790 Q0 -836 52 -836 L92 -836", W, "chu") +
      p.shape("path", 'd="M64 -836 L124 -836 L110 -802 L78 -802 Z"', { fill: "nen", stroke: "chu" }, 10) +
      p.line("M84 -770 L40 -620", 6, "nhan") +
      p.line("M94 -770 L94 -610", 6, "nhan") +
      p.line("M104 -770 L148 -620", 6, "nhan"),
  },
  trai_tim_nut: {
    ten: "Trái tim nứt",
    box: [-128, -226, 128, 0],
    draw: (p) =>
      p.shape(
        "path",
        'd="M0 -12 C-60 -60 -120 -100 -120 -150 C-120 -196 -80 -220 -48 -216 C-24 -214 -8 -198 0 -180 C8 -198 24 -214 48 -216 C80 -220 120 -196 120 -150 C120 -100 60 -60 0 -12 Z"',
        { fill: "nen", stroke: "chu" },
      ) + p.line("M0 -180 L-16 -142 L14 -112 L-10 -74 L4 -40", 10, "nhan"),
  },
  dau_hoi: {
    ten: "Dấu hỏi",
    box: [-56, -232, 58, 0],
    draw: (p) => p.line("M-42 -168 C-42 -232 52 -232 50 -170 C48 -130 0 -126 0 -80", 14, "chu") + p.dot(0, -24, 13, "nhan"),
  },
  bong_den: {
    ten: "Bóng đèn ý tưởng",
    box: [-112, -304, 112, 0],
    draw: (p) =>
      p.shape(
        "path",
        'd="M-40 -62 C-40 -100 -76 -122 -76 -172 C-76 -222 -40 -250 0 -250 C40 -250 76 -222 76 -172 C76 -122 40 -100 40 -62 Z"',
        { fill: "nen", stroke: "chu" },
      ) +
      p.line("M-34 -40 L34 -40", 10, "chu") +
      p.line("M-24 -14 L24 -14", 10, "chu") +
      p.line("M-20 -102 L-10 -142 L10 -112 L20 -152", 8, "nhan") +
      p.line("M0 -270 L0 -296", 8, "nhan") +
      p.line("M-86 -238 L-104 -256", 8, "nhan") +
      p.line("M86 -238 L104 -256", 8, "nhan"),
  },
  mui_ten_len: {
    ten: "Mũi tên lên",
    box: [-76, -306, 76, 0],
    draw: (p) => p.line("M0 -10 L0 -290", 16, "nhan") + p.line("M-66 -222 L0 -294 L66 -222", 16, "nhan"),
  },
  mui_ten_xuong: {
    ten: "Mũi tên xuống",
    box: [-76, -306, 76, 0],
    draw: (p) => p.line("M0 -296 L0 -16", 16, "nhan") + p.line("M-66 -84 L0 -12 L66 -84", 16, "nhan"),
  },
  nha: {
    ten: "Nhà",
    box: [-170, -326, 170, 0],
    draw: (p) =>
      p.shape("path", 'd="M-130 0 L-130 -180 L130 -180 L130 0 Z"', { fill: "nen", stroke: "chu" }) +
      p.line("M-162 -168 L0 -318 L162 -168", W, "chu") +
      p.line("M-30 0 L-30 -100 L30 -100 L30 0", 10, "chu") +
      p.shape("rect", 'x="60" y="-150" width="44" height="44"', { stroke: "nhan" }, 8).replace("<rect ", '<rect fill="none" '),
  },
  gia_dinh: {
    ten: "Gia đình",
    box: [-200, -296, 200, 0],
    draw: (p) => miniPerson(p, -126, 286) + miniPerson(p, 20, 264) + miniPerson(p, 140, 170),
  },
  sach: {
    ten: "Sách",
    box: [-150, -176, 150, 0],
    draw: (p) =>
      p.shape("path", 'd="M0 -24 Q-70 -54 -140 -34 L-140 -150 Q-70 -170 0 -140 Z"', { fill: "nen", stroke: "chu" }, 10) +
      p.shape("path", 'd="M0 -24 Q70 -54 140 -34 L140 -150 Q70 -170 0 -140 Z"', { fill: "nen", stroke: "chu" }, 10) +
      p.line("M-118 -118 Q-70 -134 -22 -116", 6, "chu") +
      p.line("M-118 -88 Q-70 -104 -22 -86", 6, "chu") +
      p.line("M22 -116 Q70 -134 118 -118", 6, "chu") +
      p.line("M22 -86 Q70 -104 118 -88", 6, "chu") +
      p.line("M84 -150 L84 -100 L94 -112 L104 -100 L104 -154", 6, "nhan"),
  },
  to_giay_thi: {
    ten: "Tờ giấy thi",
    box: [-118, -330, 118, 0],
    draw: (p) =>
      p.shape("rect", 'x="-112" y="-324" width="224" height="318" rx="6"', { fill: "nen", stroke: "chu" }, 10) +
      p.line("M-84 -290 L30 -290", 10, "chu") +
      p.line("M-84 -262 L-14 -262", 6, "chu") +
      [-214, -170, -126, -82]
        .map(
          (y, i) =>
            p.shape("rect", `x="-84" y="${y - 13}" width="26" height="26"`, { stroke: "chu" }, 6).replace("<rect ", '<rect fill="none" ') +
            p.line(`M-42 ${y} L${70 - i * 18} ${y}`, 6, "chu"),
        )
        .join("") +
      p.shape("circle", 'cx="70" cy="-272" r="24"', { stroke: "nhan" }, 8).replace("<circle ", '<circle fill="none" '),
  },
  mua: {
    ten: "Mưa",
    box: [-300, -520, 300, 0],
    draw: (p) =>
      [
        [-260, -500], [-150, -470], [-40, -510], [80, -480], [200, -505], [-210, -340], [-90, -360], [30, -330],
        [150, -350], [260, -320], [-260, -170], [-140, -190], [-20, -150], [110, -180], [230, -160],
      ]
        .map(([x, y]) => p.line(`M${x} ${y} l-20 58`, 7, "chu"))
        .join(""),
  },
  con_dao: {
    ten: "Con dao",
    box: [-42, -340, 42, 0],
    draw: (p) =>
      // dao bếp dựng đứng, mũi lên: sống dao thẳng bên trái, lưỡi cong bên phải; chuôi có hai đinh tán
      p.shape("path", 'd="M-22 -118 L-22 -326 Q30 -300 26 -200 L26 -118 Z"', { fill: "nen", stroke: "chu" }) +
      p.line("M-36 -118 L36 -118", W, "chu") +
      p.shape("rect", 'x="-18" y="-112" width="36" height="104" rx="12"', { fill: "nen", stroke: "chu" }) +
      p.line("M4 -150 L4 -262", 6, "chu") +
      p.dot(0, -84, 7, "nhan") +
      p.dot(0, -40, 7, "nhan"),
  },
  cau_thang: {
    ten: "Cầu thang",
    box: [-206, -306, 206, 0],
    draw: (p) => p.line("M-200 0 L-120 0 L-120 -75 L-40 -75 L-40 -150 L40 -150 L40 -225 L120 -225 L120 -300 L200 -300", W, "chu"),
  },
};

export const PROP_NAMES = Object.keys(PROPS);
