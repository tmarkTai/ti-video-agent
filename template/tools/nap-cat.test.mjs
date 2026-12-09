// Tự kiểm: node --test template/tools/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyBlocks, buildBlocks, contrast, DEFAULT_COLORS, episodeLabel, nhipHinh, validateCut } from "./nap-cat.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKELETON = readFileSync(join(ROOT, "index.html"), "utf8");
const KENH = { ten_kenh: "Kênh A", nhan_tap: "Tập {n}", loi_keu_goi: "Theo dõi", dong_phu_endcard: "Mỗi ngày.", ten_nhan_vat: "Bin" };
const base = () => ({
  duration: 12,
  tap: 3,
  video: [
    { src: "media/a.mp4", in: 0, out: 6, at: 0 },
    { src: "media/b.mp4", in: 2, out: 8, at: 6 },
  ],
  voice: { src: "media/loi.wav" },
  music: { src: "media/nhac.mp3" },
  punchIn: [{ start: 2, end: 4, scale: 1.2, x: 540, y: 900 }],
  covers: [
    { start: 6, end: 9, box: [0, 100, 1080, 800], kind: "hinh", label: "Đã che" },
    { start: 6, end: 9, box: [100, 1000, 300, 300], kind: "dau", label: "" },
  ],
  stickman: [
    { start: 1, end: 3, pose: "chi_tay", side: "left" },
    { start: 7, end: 9, pose: "gai_dau", side: "right" },
  ],
  title: { text: "Bắt đầu lại từ số 0", highlight: "số 0", start: 0, end: 3 },
  stat: { value: 90, unit: "ngày", label: "Thử", source: "Nguồn: mẫu", start: 3, end: 6 },
  endcard: { start: 9.5 },
});
const ok = (cut, opt) => validateCut(cut, KENH, opt).errors;
const build = (cut, opt) => applyBlocks(SKELETON, buildBlocks(cut, KENH, opt));

test("dữ liệu mẫu hợp lệ", () => {
  assert.deepEqual(ok(base()), []);
  const sample = JSON.parse(readFileSync(join(ROOT, "data/cat.json"), "utf8"));
  assert.deepEqual(validateCut(sample, KENH).errors, []);
});

test("báo lỗi tiếng Việt khi dữ liệu sai", () => {
  const cases = [
    [(c) => (c.duration = -1), /duration/],
    [(c) => (c.video[1].at = 5), /chồng lên nhau/],
    [(c) => (c.video[1].out = 1), /in < out/],
    [(c) => (c.video[1].at = 10), /vượt quá độ dài clip/],
    [(c) => (c.covers[0].box = [0, 100, 1200, 800]), /nằm trong khung/],
    [(c) => (c.covers[0].box = [0, 1500, 100, 500]), /nằm trong khung/],
    [(c) => (c.covers[0].box = [0, 0, 100]), /box phải là/],
    [(c) => (c.covers[0].kind = "tron"), /kind/],
    [(c) => (c.stickman[0].pose = "nhay"), /pose/],
    [(c) => (c.stickman[0].side = "tren"), /side/],
    [(c) => (c.stickman[0].end = 20), /vượt quá/],
    [(c) => (c.punchIn[0].scale = 5), /scale/],
    [(c) => c.punchIn.push({ start: 3, end: 5, scale: 1.1, x: 1, y: 1 }), /punchIn.*chồng/],
    [(c) => (c.stat.source = ""), /stat.source/],
    [(c) => (c.title.text = "có [ngoặc]"), /\[ \]/],
    [(c) => (c.endcard.start = 12), /endcard/],
    [(c) => (c.music.level_db = 0), /level_db/],
    [(c) => (c.captions = { day_phu_de: 100 }), /day_phu_de/],
    [(c) => (c.captions = { co_chu: 200 }), /co_chu/],
  ];
  for (const [mut, re] of cases) {
    const c = base();
    mut(c);
    const errs = ok(c);
    assert.ok(errs.some((m) => re.test(m)), `${re} → ${JSON.stringify(errs)}`);
  }
  assert.ok(ok(base(), { exists: (p) => p !== "media/b.mp4" }).some((m) => /không thấy file media\/b\.mp4/.test(m)));
});

test("chạy hai lần cho cùng kết quả", () => {
  const once = build(base());
  assert.equal(applyBlocks(once, buildBlocks(base(), KENH)), once);
});

test("mỗi đoạn cảnh quay là một clip riêng, tắt tiếng, có data-media-start", () => {
  const html = build(base());
  assert.equal((html.match(/<video\b/g) || []).length, 2);
  assert.match(html, /id="canh-2"[\s\S]*?data-start="6"[\s\S]*?data-duration="6"[\s\S]*?data-media-start="2"[\s\S]*?muted/);
  assert.match(html, /<div\s+id="root"[\s\S]*?data-duration="12"/);
});

test("id thành phần không trùng", () => {
  const html = build(base());
  const ids = [...html.matchAll(/data-composition-id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, ids.join(","));
  assert.ok(ids.includes("che-1") && ids.includes("che-2") && ids.includes("nq-1") && ids.includes("nq-3"));
});

test("tiếng lời và nhạc nền: track riêng, nhạc có đường âm lượng, thiếu file thì bỏ", () => {
  const html = build(base());
  assert.match(html, /<audio\s+id="loi"[\s\S]*?data-track-index="10"/);
  const m = html.match(/<audio\s+id="nhac"[\s\S]*?data-automation='([^']+)'/);
  assert.ok(m);
  const auto = JSON.parse(m[1].replace(/&#39;/g, "'").replace(/&amp;/g, "&"));
  const pts = auto.lanes[0].points;
  assert.equal(auto.lanes[0].target, "volume");
  assert.deepEqual(pts.map((p) => p.t), [0, 0.5, 10.5, 12]);
  assert.ok(Math.abs(20 * Math.log10(pts[1].v) + 19) < 0.1);
  assert.ok(!/loop/.test(html));
  const noMusic = build(base(), { exists: (p) => p !== "media/nhac.mp3" });
  assert.ok(!/id="nhac"/.test(noMusic));
  assert.ok(/id="loi"/.test(noMusic));
  const c = base();
  c.music = null;
  assert.ok(!/id="nhac"/.test(build(c)));
});

test("không còn thẻ <audio> tiếng máy quay", () => {
  const html = build(base());
  assert.equal((html.match(/<audio\b/g) || []).length, 2);
});

test("chữ $& / $1 trong nhãn không làm hỏng file", () => {
  const c = base();
  c.covers[0].label = "giá $& và $1";
  c.title.text = "Lãi $1 mỗi $& ngày";
  c.title.highlight = "$&";
  const html = build(c);
  assert.ok(html.includes("giá $&amp; và $1"));
  assert.ok(html.includes("Lãi $1 mỗi [$&amp;] ngày"));
  assert.equal(html.match(/CAT:BAT-DAU che/g).length, 1);
});

test("zoom ghi vào PUNCH_IN; nhãn tập lấy từ kenh.json", () => {
  const html = build(base());
  assert.match(html, /var PUNCH_IN = \[\{"start":2,"end":4,"scale":1.2,"x":540,"y":900\}\];/);
  assert.equal(episodeLabel(KENH, 3), "Bin · Tập 3");
  assert.match(html, /"nhan":"Bin · Tập 3"/);
  assert.match(html, /"ten_kenh":"Kênh A"/);
});

test("biến phụ đề được truyền xuống", () => {
  const c = base();
  c.captions = { day_phu_de: 900, co_chu: 64 };
  assert.match(build(c), /id="captions"[\s\S]*?data-variable-values='\{"day_phu_de":900,"co_chu":64\}'/);
});

test("màu kênh: sai định dạng thì báo lỗi, đúng thì qua", () => {
  for (const bad of ["#E8772", "E87722", "#GG7722", "cam", 123, "#E87722FF"]) {
    const errs = validateCut(base(), { ...KENH, mau_nhan: bad }).errors;
    assert.ok(errs.some((m) => /mau_nhan phải là mã màu dạng #RRGGBB/.test(m)), `${bad} → ${JSON.stringify(errs)}`);
  }
  const good = { ...KENH, mau_chu: "#FFFFFF", mau_nen: "#15171C", mau_nhan: "#E87722", mau_tieu_de: "#ffffff" };
  const r = validateCut(base(), good);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings.filter((w) => /tương phản/.test(w)), []);
});

test("màu kênh: cảnh báo (không chặn) khi tương phản dưới 4.5:1", () => {
  const r = validateCut(base(), { ...KENH, mau_chu: "#BBBBBB", mau_nen: "#AAAAAA" });
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some((w) => /mau_chu .* dưới 4.5:1/.test(w)));
  assert.ok(r.warnings.some((w) => /mau_nhan .* dưới 4.5:1/.test(w)));
  assert.ok(Math.abs(contrast("#000000", "#FFFFFF") - 21) < 1e-9);
});

test("không có khoá màu → đầu ra giữ nguyên bảng màu mặc định", () => {
  const plain = build(base());
  assert.ok(!/mau-kenh/.test(plain));
  assert.match(plain, /<!-- CAT:BAT-DAU mau -->\n\s*<!-- CAT:KET-THUC mau -->/);
  // mặc định trong style.css đúng bằng bảng màu hiện tại
  const css = readFileSync(join(ROOT, "style.css"), "utf8");
  const val = (v) => css.match(new RegExp(`${v}:\\s*([^;]+);`))[1].trim().toUpperCase();
  assert.equal(val("--mau-nhan"), DEFAULT_COLORS.mau_nhan);
  assert.equal(val("--mau-chu"), DEFAULT_COLORS.mau_chu);
  assert.equal(val("--mau-nen"), DEFAULT_COLORS.mau_nen);
  assert.equal(val("--mau-tieu-de"), "VAR(--MAU-NHAN)");
  // có khoá màu → chỉ khối "mau" thay đổi
  const withColors = applyBlocks(SKELETON, buildBlocks(base(), { ...KENH, mau_nhan: "#e87722", mau_tieu_de: "#FFFFFF" }));
  assert.match(withColors, /--mau-nhan: #E87722;\s*--mau-tieu-de: #FFFFFF;/);
  assert.ok(!/--mau-chu:/.test(withColors));
  const strip = (h) => h.replace(/<!-- CAT:BAT-DAU mau -->[\s\S]*?<!-- CAT:KET-THUC mau -->/, "");
  assert.equal(strip(withColors), strip(plain));
});

test("không còn mã màu cứng cho các vai trò trong composition", () => {
  for (const f of ["captions", "title", "stat-card", "cover", "endcard", "stickman"]) {
    const html = readFileSync(join(ROOT, "compositions", f + ".html"), "utf8");
    assert.ok(!/#(FFD23F|FFF8EA|15171C)\b/i.test(html), f);
  }
});

test("video phải phủ kín 0..duration (chỗ hở = màn hình đen)", () => {
  const mid = base();
  mid.video[1].at = 7; // hở 6–7, kết thúc ở 13 > 12 → sửa cho vừa
  mid.video[1].out = 7;
  assert.ok(ok(mid).some((m) => /hở từ 6s tới 7s/.test(m)), JSON.stringify(ok(mid)));
  const tail = base();
  tail.video[1].out = 6; // hết hình ở 10s
  assert.ok(ok(tail).some((m) => /hở từ 10s tới 12s/.test(m)), JSON.stringify(ok(tail)));
  const head = base();
  head.video = [{ src: "media/a.mp4", in: 0, out: 11, at: 1 }];
  assert.ok(ok(head).some((m) => /hở từ 0s tới 1s/.test(m)));
});

test("covers[].box = null nghĩa là che cả khung", () => {
  const c = base();
  c.covers[0].box = null;
  assert.deepEqual(ok(c), []);
  assert.match(build(c), /id="che-1"[\s\S]*?data-variable-values='\{"x":0,"y":0,"rong":1080,"cao":1920,/);
});

test("khối che nằm trong khung zoom, nên theo punch-in cùng cảnh quay", () => {
  const c = base();
  c.covers[0].start = 2; // trùng lần zoom 2–4
  c.covers[0].end = 4;
  assert.deepEqual(ok(c), []);
  const html = build(c);
  const wrap = html.match(/<div id="khung-quay">([\s\S]*?)\n      <\/div>/)[1];
  assert.match(wrap, /id="che-1"/);
  assert.match(wrap, /id="che-2"/);
  assert.match(wrap, /<video/);
  // zoom tác động lên #khung-quay (chứa cả khối che), không lên từng video
  assert.match(html, /tl\.to\("#khung-quay"/);
});

// ---------------- cảnh người que (clip chỉ có giọng kể) ----------------
const voiceOnly = () => ({
  duration: 10,
  voice: { src: "media/loi.wav" },
  scenes: [
    { start: 0, end: 6, bg: "nen", figure: { pose: "ngoi", side: "left" }, props: [{ name: "ghe", x: 330, y: 1061 }, { name: "hoa_don", x: 800, y: 880, scale: 0.75, at: 0.4 }] },
    { start: 6, end: 10, bg: "nen", transition: "gat", figure: { pose: "cui_dau" }, props: [{ name: "gia_dinh", x: 800, y: 1050, scale: 0.6, leave: { at: 2, kind: "ghost" } }] },
  ],
});

test("cảnh người que: clip không có cảnh quay vẫn hợp lệ, sinh khối canh-nen", () => {
  assert.deepEqual(ok(voiceOnly()), []);
  const html = build(voiceOnly());
  assert.match(html, /id="canh-nen-1"[^>]*|id="canh-nen-1"/);
  assert.match(html, /compositions\/canh-nen\.html/);
  assert.match(html, /"tu_the":"ngoi"/);
  assert.match(html, /"chuyen":"gat"/);
  assert.match(html, /data-track-index="5"/);
});

test("cảnh người que: tư thế / đồ vật lạ → lỗi kèm danh sách tên hợp lệ", () => {
  const a = voiceOnly();
  a.scenes[0].figure.pose = "nhay_mua";
  assert.ok(ok(a).some((m) => /nhay_mua/.test(m) && /ngoi, /.test(m) && /cam_dien_thoai/.test(m)), JSON.stringify(ok(a)));
  const b = voiceOnly();
  b.scenes[0].props[0].name = "xe_hoi";
  assert.ok(ok(b).some((m) => /xe_hoi/.test(m) && /vi_tien_rong/.test(m) && /cau_thang/.test(m)), JSON.stringify(ok(b)));
});

test("cảnh người que: mọi thời điểm phải có cảnh quay HOẶC cảnh nền", () => {
  const gap = voiceOnly();
  gap.scenes[1].start = 7; // hở 6–7
  assert.ok(ok(gap).some((m) => /hở từ 6s tới 7s/.test(m)), JSON.stringify(ok(gap)));
  // trộn: cảnh quay 0–6, cảnh nền 6–10 → kín
  const mix = voiceOnly();
  mix.scenes.shift();
  mix.video = [{ src: "media/a.mp4", in: 0, out: 6, at: 0 }];
  assert.deepEqual(ok(mix), []);
  // cảnh "video" (người que đè cảnh quay) không tự phủ hình
  const ov = voiceOnly();
  ov.scenes[0].bg = "video";
  assert.ok(ok(ov).some((m) => /hở từ 0s tới 6s/.test(m)), JSON.stringify(ok(ov)));
  const overlap = voiceOnly();
  overlap.scenes[1].start = 5;
  assert.ok(ok(overlap).some((m) => /scenes.*chồng/.test(m)));
});

test("cảnh người que: người que / đồ vật không được đè dải phụ đề hay vùng chữ lớn", () => {
  const tall = voiceOnly();
  tall.scenes[0].figure.floor = 1300;
  assert.ok(ok(tall).some((m) => /người que .*dải phụ đề/.test(m)), JSON.stringify(ok(tall)));
  const prop = voiceOnly();
  prop.scenes[0].props[1].y = 1200;
  assert.ok(ok(prop).some((m) => /hoa_don.*dải phụ đề/.test(m)), JSON.stringify(ok(prop)));
  const big = voiceOnly();
  big.scenes[0].text = { big: "Tài chính thì âm" };
  big.scenes[0].figure.height = 1100;
  assert.ok(ok(big).some((m) => /vùng chữ lớn/.test(m)), JSON.stringify(ok(big)));
  big.scenes[0].figure.height = 600;
  big.scenes[0].props = [];
  assert.deepEqual(ok(big), []);
});

test("cảnh người que: giá trị enter / leave / transition sai bị chặn", () => {
  const cases = [
    [(c) => (c.scenes[0].figure.enter = "bay"), /figure.enter/],
    [(c) => (c.scenes[0].props[0].enter = "lan"), /enter phải/],
    [(c) => (c.scenes[0].props[1].at = 9), /at phải/],
    [(c) => (c.scenes[1].props[0].leave.kind = "nổ"), /leave.kind/],
    [(c) => (c.scenes[1].transition = "xoay"), /transition/],
    [(c) => (c.scenes[0].bg = "anh"), /bg phải/],
  ];
  for (const [mut, re] of cases) {
    const c = voiceOnly();
    mut(c);
    assert.ok(ok(c).some((m) => re.test(m)), `${re}: ${JSON.stringify(ok(c))}`);
  }
});

test("không có scenes → khối canh-nen rỗng (đầu ra như trước)", () => {
  const sample = JSON.parse(readFileSync(join(ROOT, "data/cat.json"), "utf8"));
  const block = (h) => h.match(/<!-- CAT:BAT-DAU canh-nen -->([\s\S]*?)<!-- CAT:KET-THUC canh-nen -->/)[1].trim();
  assert.equal(block(build(sample)), "");
  assert.equal(block(SKELETON), "");
  assert.doesNotMatch(build(sample), /canh-nen-1/);
});

test("dòng lệnh: tư thế lạ → thoát mã 2, in danh sách tên hợp lệ", async () => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtempSync, writeFileSync: wf } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "nap-cat-"));
  const c = voiceOnly();
  c.scenes[0].figure.pose = "bay";
  wf(join(dir, "cat.json"), JSON.stringify(c));
  const r = spawnSync(process.execPath, [join(ROOT, "tools/nap-cat.mjs"), join(dir, "cat.json"), "--kiem"], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /"bay" không có\. Tư thế hợp lệ: .*ngoi.*di_bo/);
});

test("đủ 12 tư thế và 20 đồ vật đã hứa", async () => {
  const { POSE_NAMES, PROP_NAMES } = await import("./hinh-nguoi-que.mjs");
  for (const k of ["dung_ke", "chi_tay", "vay", "gai_dau", "gio_tay", "ngoi", "cui_dau", "nhin_len", "di_bo", "om_dau", "giang_tay", "cam_dien_thoai"]) assert.ok(POSE_NAMES.includes(k), k);
  for (const k of ["ghe", "ban", "dien_thoai", "hoa_don", "vi_tien_rong", "canh_cua", "dong_ho", "den_duong", "trai_tim_nut", "dau_hoi", "bong_den", "mui_ten_len", "mui_ten_xuong", "nha", "gia_dinh", "sach", "to_giay_thi", "mua", "con_dao", "cau_thang"])
    assert.ok(PROP_NAMES.includes(k), k);
});

// ---------------- Task 20: bài học từ các clip đã dựng ----------------
const KENH_TAP = { ...KENH, ten_nhan_vat: "Bin", nhan_tap: "Ngày {n}" };
const nen = (start, end, extra = {}) => ({ start, end, bg: "nen", figure: { pose: "dung_ke", side: "left" }, props: [], ...extra });

test("A7 đồ vật đã leave không tính là đè đồ vật hiện sau giây leave", () => {
  const cut = (props) => ({ duration: 4, voice: null, scenes: [nen(0, 4, { figure: null, props })] });
  // hoá đơn rời cảnh ngay từ giây 0, ví hiện ở 0,5 s đúng chỗ đó (0911-01: báo che nhau 82 %)
  let r = validateCut(cut([{ name: "hoa_don", x: 760, y: 1000, leave: { at: 0 } }, { name: "vi_tien_rong", x: 760, y: 1000, at: 0.5 }]), KENH);
  assert.deepEqual(r.errors, [], JSON.stringify(r.errors));
  // mờ thành bóng ở 1 s, đồ vật kia hiện ở 2 s → không tính
  r = validateCut(cut([{ name: "nha", x: 760, y: 1000, scale: 0.6, leave: { at: 1, kind: "ghost" } }, { name: "cau_thang", x: 760, y: 1000, scale: 0.6, at: 2 }]), KENH);
  assert.deepEqual(r.errors, [], JSON.stringify(r.errors));
  // còn cùng lúc trên khung (rời ở 2 s, cái kia hiện ở 1 s) → vẫn lỗi
  r = validateCut(cut([{ name: "nha", x: 760, y: 1000, scale: 0.6, leave: { at: 2 } }, { name: "cau_thang", x: 760, y: 1000, scale: 0.6, at: 1 }]), KENH);
  assert.ok(r.errors.some((m) => /che nhau/.test(m)), JSON.stringify(r.errors));
});

test("B7 figure:null đi xuống composition là \"none\", và \"none\" có trong danh sách tư thế của canh-nen.html", () => {
  const cut = { duration: 6, voice: null, scenes: [nen(0, 3, { figure: null }), nen(3, 6)] };
  assert.deepEqual(validateCut(cut, KENH).errors, []);
  const html = applyBlocks(SKELETON, buildBlocks(cut, KENH));
  const comp = readFileSync(join(ROOT, "compositions/canh-nen.html"), "utf8");
  const decl = JSON.parse(comp.match(/data-composition-variables='([\s\S]*?)'/)[1]);
  const enums = Object.fromEntries(decl.filter((d) => d.type === "enum").map((d) => [d.id, d.options.map((o) => o.value)]));
  const hosts = [...html.matchAll(/data-composition-src="compositions\/canh-nen\.html"\s+data-variable-values='([^']*)'/g)].map((m) => JSON.parse(m[1].replace(/&#39;/g, "'").replace(/&amp;/g, "&")));
  assert.equal(hosts.length, 2);
  assert.equal(hosts[0].tu_the, "none");
  // runtime HyperFrames đổi giá trị enum lạ về mặc định (dung_ke) → người que hiện ra dưới thẻ tiêu đề
  for (const h of hosts) for (const [k, opts] of Object.entries(enums)) if (h[k] != null) assert.ok(opts.includes(h[k]), `${k}="${h[k]}" không có trong ${opts.join(",")}`);
});

test("B7 hộp thẻ tiêu đề ước đúng như Chrome (±6 px)", async () => {
  const { titleBox } = await import("./nap-cat.mjs");
  // số đo thật bằng Chrome của HyperFrames (đáy chữ, không tính viền)
  const cases = [
    ["Ở ngoài kia, ai đang gồng một mình?", "gồng", true, 760, 3],
    ["Quay clip mà điện thoại hết dung lượng", "hết dung lượng", true, 870, 3],
    ["Ai mà nghe một thằng Bin khóc?", "Bin khóc?", false, 655, 3],
    ["Thi xong rồi, mình ẩu thiệt", "ẩu", true, 643, 2],
    ["Ở tuổi 40, mình bắt đầu lại từ số 0 — được không?", "số 0", true, 877, 4],
  ];
  for (const [text, hl, tag, y1, lines] of cases) {
    const b = titleBox(text, hl, tag);
    assert.ok(Math.abs(b.y1 - 7 - y1) <= 6, `${text}: ${b.y1 - 7} ≠ ${y1}`);
    assert.equal(b.lines, lines, text);
  }
});

test("B7 --kiem bắt thẻ tiêu đề đè người que (cảnh nền và stickman)", () => {
  // 0911-02: phụ đề cao, người que nhìn lên ở giữa, sàn 1480, dưới thẻ tiêu đề 0–2,95 s
  const cut = (first) => ({
    duration: 8,
    tap: 4,
    voice: null,
    captions: { day_phu_de: 1300, co_chu: 64 },
    title: { text: "Ở ngoài kia, ai đang gồng một mình?", highlight: "gồng", start: 0, end: 2.95 },
    scenes: [first, { start: 2.95, end: 8, bg: "nen", figure: { pose: "nhin_len", side: "center", floor: 1480 }, props: [] }],
  });
  const bad = validateCut(cut({ start: 0, end: 2.95, bg: "nen", figure: { pose: "nhin_len", side: "center", floor: 1480 }, props: [] }), KENH_TAP).errors;
  assert.ok(bad.some((m) => /scenes #1: .*thẻ tiêu đề/.test(m)), bad.join("\n"));
  // cảnh trống dưới thẻ (cách đã sửa ở 0911-02) → sạch
  assert.deepEqual(validateCut(cut({ start: 0, end: 2.95, bg: "nen", figure: null, props: [] }), KENH_TAP).errors, []);
  // đồ vật cao dưới thẻ tiêu đề, hiện trong lúc thẻ còn → lỗi; hiện sau title.end → không
  const prop = (at) => cut({ start: 0, end: 2.95, bg: "nen", figure: null, props: [{ name: "den_duong", x: 300, y: 1450, at }] });
  assert.ok(validateCut(prop(0.5), KENH_TAP).errors.some((m) => /den_duong.*thẻ tiêu đề/.test(m)));
  // người que nhỏ (stickman) cao 900 trong lúc thẻ tiêu đề còn hiện → lỗi; cao 300 (mặc định) → không
  const c = base();
  c.stickman[0].height = 900;
  assert.ok(ok(c).some((m) => /stickman #1: .*thẻ tiêu đề/.test(m)), JSON.stringify(ok(c)));
  assert.deepEqual(ok(base()), []);
});

test("A19 không để hở hình trước thẻ kết: cảnh cuối phải kéo tới endcard.start (hở > 0,05 s → lỗi)", () => {
  // 0911-01: cảnh quay hết ở 55,43, thẻ kết từ 55,61, phần giữa chỉ là nền trống
  const cut = (videoEnd) => ({
    duration: 12,
    voice: null,
    video: [{ src: "media/a.mp4", in: 0, out: videoEnd, at: 0 }],
    scenes: [{ start: videoEnd, end: 12, bg: "nen", figure: null, props: [] }],
    endcard: { start: 9.5 },
  });
  const errs = ok(cut(9.32));
  assert.ok(errs.some((m) => /hở hình 0.18s trước thẻ kết/.test(m)), JSON.stringify(errs));
  assert.deepEqual(ok(cut(9.46)), []); // hở 0,04 s: bỏ qua
  assert.deepEqual(ok(cut(9.5)), []);
  // cảnh người que (có người que hoặc đồ vật) kéo tới thẻ kết cũng được
  const s = cut(9.32);
  s.scenes = [{ start: 9.32, end: 12, bg: "nen", figure: { pose: "vay", side: "left" }, props: [] }];
  assert.deepEqual(ok(s), []);
});

test("D2 --kiem bắt đồ vật tràn mép khung", () => {
  // 0912-05: gia_dinh scale 1.2 tràn mép phải; đã sửa thành scale 0.75, x 760
  const cut = (p) => ({ duration: 4, voice: null, captions: { day_phu_de: 1300, co_chu: 64 }, scenes: [nen(0, 4, { figure: { pose: "gai_dau", side: "left", floor: 1480 }, props: [p] })] });
  const errs = validateCut(cut({ name: "gia_dinh", x: 860, y: 1480, scale: 1.2 }), KENH).errors;
  assert.ok(errs.some((m) => /gia_dinh.*tràn mép phải/.test(m)), errs.join("\n"));
  assert.deepEqual(validateCut(cut({ name: "gia_dinh", x: 760, y: 1480, scale: 0.75 }), KENH).errors, []);
  // mưa phủ cả khung là chủ ý
  assert.deepEqual(validateCut(cut({ name: "mua", x: 540, y: 1480, scale: 2 }), KENH).errors.filter((m) => /tràn/.test(m)), []);
});

test("D3 tư thế gai_dau đã có dấu hỏi: thêm đồ vật dau_hoi thì báo (cảnh và bìa)", () => {
  const cut = (pose) => ({ duration: 4, voice: null, scenes: [nen(0, 4, { figure: { pose, side: "left" }, props: [{ name: "dau_hoi", x: 800, y: 1000 }] })] });
  assert.ok(validateCut(cut("gai_dau"), KENH).errors.some((m) => /gai_dau.*dau_hoi/.test(m)));
  assert.deepEqual(validateCut(cut("nhin_len"), KENH).errors, []);
  const cv = validateCut({ ...cut("nhin_len"), cover: { title: "Ai mà [nghe]", kieu: "nen", pose: "gai_dau", prop: "dau_hoi" } }, KENH).errors;
  assert.ok(cv.some((m) => /cover\..*gai_dau.*dau_hoi/.test(m)), cv.join("\n"));
});

test("D4 có đồ vật con_dao, dùng được trong cảnh và trên bìa", async () => {
  const { PROPS, PROP_NAMES } = await import("./hinh-nguoi-que.mjs");
  assert.ok(PROP_NAMES.includes("con_dao"));
  assert.equal(PROPS.con_dao.ten, "Con dao");
  for (const f of ["canh-nen.html", "bia.html"]) assert.match(readFileSync(join(ROOT, "compositions", f), "utf8"), /data-prop="con_dao"/, f);
  assert.match(readFileSync(join(ROOT, "docs/nguoi-que-va-do-vat.svg"), "utf8"), />con_dao</);
  assert.deepEqual(validateCut({ duration: 4, voice: null, scenes: [nen(0, 4, { props: [{ name: "con_dao", x: 800, y: 1000, at: 1 }] })] }, KENH).errors, []);
});

test("D6 vị trí phụ đề đã duyệt theo kiểu hình: kenh.json.captions {canh, nguoi_que} hoặc dạng phẳng cũ", async () => {
  const { approvedCaptions } = await import("./nap-cat.mjs");
  const theoKieu = { ...KENH, captions: { canh: { day_phu_de: 692, co_chu: 76 }, nguoi_que: { day_phu_de: 1300, co_chu: 64 } } };
  const phang = { ...KENH, captions: { day_phu_de: 692, co_chu: 76 } };
  const quay = base();
  const nq = { duration: 4, voice: null, scenes: [nen(0, 4)] };
  assert.deepEqual(approvedCaptions(theoKieu, quay), { kieu: "canh", day_phu_de: 692, co_chu: 76 });
  assert.deepEqual(approvedCaptions(theoKieu, nq), { kieu: "nguoi_que", day_phu_de: 1300, co_chu: 64 });
  assert.deepEqual(approvedCaptions(phang, nq), { kieu: "nguoi_que", day_phu_de: 692, co_chu: 76 });
  assert.equal(approvedCaptions(KENH, nq), null);
  // clip người que đặt phụ đề khác vị trí đã duyệt → cảnh báo (không chặn)
  const lech = { ...nq, captions: { day_phu_de: 692, co_chu: 76 } };
  assert.ok(validateCut(lech, theoKieu).warnings.some((m) => /captions.*đã duyệt.*nguoi_que.*1300/.test(m)));
  assert.ok(!validateCut({ ...nq, captions: { day_phu_de: 1300, co_chu: 64 }, scenes: [nen(0, 4, { figure: { pose: "dung_ke", side: "left", floor: 1480 } })] }, theoKieu).warnings.some((m) => /đã duyệt/.test(m)));
  // dạng sai → lỗi kenh.json
  assert.ok(validateCut(nq, { ...KENH, captions: { canh: { day_phu_de: "cao" } } }).errors.some((m) => /kenh\.json: captions/.test(m)));
});

test("D6 kiểu hình chưa duyệt (vắng, null hay {}) là hợp lệ: chưa có vị trí đã duyệt cho kiểu đó", async () => {
  const { approvedCaptions, kenhCaptionsOk } = await import("./nap-cat.mjs");
  const canh = { day_phu_de: 692, co_chu: 76 };
  const nq = { duration: 4, voice: null, scenes: [nen(0, 4)] };
  for (const captions of [{ canh }, { canh, nguoi_que: null }, { canh, nguoi_que: {} }, {}]) {
    assert.equal(kenhCaptionsOk(captions), true, JSON.stringify(captions));
    const k = { ...KENH, captions };
    assert.equal(approvedCaptions(k, nq), null, JSON.stringify(captions));
    const r = validateCut(nq, k);
    assert.ok(!r.errors.some((m) => /kenh\.json/.test(m)), JSON.stringify(r.errors));
    assert.ok(!r.warnings.some((m) => /đã duyệt/.test(m)), JSON.stringify(r.warnings));
  }
  assert.deepEqual(approvedCaptions({ ...KENH, captions: { canh, nguoi_que: null } }, base()), { kieu: "canh", ...canh });
  // khoá lạ hay giá trị sai dạng vẫn là lỗi
  assert.equal(kenhCaptionsOk({ canh, nguoi_que: { day_phu_de: "x" } }), false);
  assert.equal(kenhCaptionsOk({ canh, nguoi: canh }), false);
  assert.equal(kenhCaptionsOk({ canh: [] }), false);
});

test("E6: nhan_tap dạng \"Ngày {n}/90\" (khung đếm ngày) điền đúng số, giữ phần /90", () => {
  assert.equal(episodeLabel({ ten_nhan_vat: "Bin", nhan_tap: "Ngày {n}/90" }, 4), "Bin · Ngày 4/90");
  assert.equal(episodeLabel({ nhan_tap: "Ngày {n}/90" }, 12), "Ngày 12/90");
});

test("Fix E6: tap đã lưu dạng chuỗi \"4/90\" không thành \"4/90/90\" khi nhan_tap là \"Ngày {n}/90\"; nhan_tap \"Ngày {n}\" + tap \"4/90\" → \"Ngày 4/90\"", () => {
  assert.equal(episodeLabel({ nhan_tap: "Ngày {n}/90" }, "4/90"), "Ngày 4/90");
  assert.equal(episodeLabel({ nhan_tap: "Ngày {n}" }, "4/90"), "Ngày 4/90");
  assert.equal(episodeLabel({ nhan_tap: "Ngày {n}/90" }, 4), "Ngày 4/90");
  assert.equal(episodeLabel({ nhan_tap: "Ngày {n}" }, 0), "Ngày 0");
});

// ---- Task 23: nhạc đã trộn sẵn mức (music.tron) và tiếng hiệu ứng (sfx) ----
test("T23 khoá: cat.json không có tron/sfx → đầu ra nap-cat y như trước (băm cả index.html)", async () => {
  const { createHash } = await import("node:crypto");
  const sample = JSON.parse(readFileSync(join(ROOT, "data/cat.json"), "utf8"));
  const h = (c) => createHash("sha256").update(applyBlocks(SKELETON, buildBlocks(c, KENH, {}))).digest("hex");
  // băm lấy từ khuôn trước Task 23; chỉ đổi khi cố ý sửa index.html khuôn
  assert.equal(h(sample), "98f924ef63870e552210a803da6a084fd65a04409336ecce7f49dee8025c9ec4");
  assert.equal(h({ ...sample, music: { src: "media/nhac.mp3", level_db: -22 } }), "eef9320edff0eb1802f7cd572f165902d7b47c6deafec46f981e6526335603d8");
  // kenh.json có am_thanh.duyet cũng không đổi gì khi cat.json chưa có tron/sfx
  assert.equal(createHash("sha256").update(applyBlocks(SKELETON, buildBlocks(sample, { ...KENH, am_thanh: { duyet: "2026-11-24" } }, {}))).digest("hex"), h(sample));
});

test("T23 music.tron: âm lượng 1 (0 dB), giữ mờ đầu/cuối; tron đi kèm level_db hay không phải boolean → lỗi", async () => {
  const { TRACK } = await import("./nap-cat.mjs");
  const c = base();
  c.music = { src: "media/nhac.mp3", tron: true };
  assert.deepEqual(ok(c), []);
  const m = build(c).match(/<audio\s+id="nhac"[\s\S]*?data-automation='([^']+)'/);
  const pts = JSON.parse(m[1].replace(/&#39;/g, "'").replace(/&amp;/g, "&")).lanes[0].points;
  assert.deepEqual(pts, [{ t: 0, v: 0 }, { t: 0.5, v: 1 }, { t: 10.5, v: 1 }, { t: 12, v: 0 }]);
  c.music = { src: "media/nhac.mp3", tron: true, level_db: -19 };
  assert.ok(ok(c).some((e) => /tron.*level_db|level_db.*tron/.test(e)), ok(c).join("\n"));
  c.music = { src: "media/nhac.mp3", tron: "co" };
  assert.ok(ok(c).some((e) => /music\.tron/.test(e)));
  c.music = { src: "media/nhac.mp3", tron: false };
  assert.deepEqual(ok(c), []);
  assert.ok(Math.abs(20 * Math.log10(JSON.parse(build(c).match(/data-automation='([^']+)'/)[1]).lanes[0].points[1].v) + 19) < 0.1);
  assert.equal(TRACK.sfx, 12);
});

test("T23 sfx: track 12, phát từ 0 hết clip, âm lượng 1; src ngoài dự án → lỗi; thiếu file → cảnh báo và bỏ", () => {
  const c = base();
  c.sfx = { src: "media/hieu-ung.wav" };
  assert.deepEqual(ok(c), []);
  const html = build(c);
  assert.match(html, /<audio\s+id="hieu-ung"\s+data-timeline-label="Hiệu ứng"\s+src="media\/hieu-ung\.wav"\s+data-start="0"\s+data-duration="12"\s+data-track-index="12"\s+data-volume="1"\s*><\/audio>/);
  assert.equal((html.match(/<audio\b/g) || []).length, 3);
  assert.equal(applyBlocks(html, buildBlocks(c, KENH)), html);
  const miss = validateCut(c, KENH, { exists: (p) => p !== "media/hieu-ung.wav" });
  assert.deepEqual(miss.errors, []);
  assert.ok(miss.warnings.some((w) => /sfx.*hieu-ung\.wav/.test(w)));
  assert.doesNotMatch(build(c, { exists: (p) => p !== "media/hieu-ung.wav" }), /id="hieu-ung"/);
  for (const bad of [{ src: "/tmp/x.wav" }, { src: "../x.wav" }]) {
    c.sfx = bad;
    assert.ok(ok(c).some((e) => /sfx.*ngoài thư mục dự án/.test(e)), JSON.stringify(bad));
  }
  c.sfx = { file: "x" };
  assert.ok(ok(c).some((e) => /sfx/.test(e)));
  c.sfx = null;
  assert.deepEqual(ok(c), []);
  assert.doesNotMatch(build(c), /id="hieu-ung"/);
});

test("T23 kênh đã duyệt am_thanh mà music chưa có tron → cảnh báo (không chặn)", () => {
  const k = { ...KENH, am_thanh: { duyet: "2026-11-24" } };
  const w = validateCut(base(), k).warnings;
  assert.ok(w.some((x) => /am_thanh.*am-thanh\.mjs/.test(x)), w.join("\n"));
  assert.ok(!validateCut(base(), KENH).warnings.some((x) => /am_thanh/.test(x)));
  // cùng cách hiểu với scripts/lib/am-thanh.mjs: duyet rỗng = chưa duyệt
  assert.ok(!validateCut(base(), { ...KENH, am_thanh: { duyet: "" } }).warnings.some((x) => /am_thanh/.test(x)));
  const c = base();
  c.music = { src: "media/nhac.mp3", tron: true };
  assert.ok(!validateCut(c, k).warnings.some((x) => /am_thanh/.test(x)));
});

// ---- chiến lược 24/11: dòng tiến độ, nhịp hình, độ dài ----
test("tien_do: chữ quá 48 ký tự là lỗi", () => {
  const c = { ...base(), tien_do: { text: "x".repeat(49) } };
  assert.ok(ok(c).some((m) => /tien_do\.text/.test(m)));
});

test("tien_do: chữ có cụm cấm (bộ quét) là lỗi", () => {
  const scanText = (t) => (t.includes("thu nhập khủng") ? [{ match: "thu nhập khủng" }] : []);
  const c = { ...base(), tien_do: { text: "Tháng 1 · thu nhập khủng" } };
  assert.ok(ok(c, { scanText }).some((m) => /tien_do.*thu nhập khủng/.test(m)));
});

test("tien_do: khi có thẻ tiêu đề, dòng tiến độ nằm trong nhãn của thẻ rồi chạy tiếp từ title.end tới thẻ kết", () => {
  const c = { ...base(), tien_do: { text: "Tháng 1 · 0 hợp đồng", cuoi: true } };
  const html = build(c);
  const blk = html.match(/<div[^>]*compositions\/tien-do\.html[^>]*>/);
  assert.ok(blk, "thiếu khối tien-do");
  assert.match(blk[0], /data-start="3"/);
  assert.match(html, /Tập 3 · Tháng 1 · 0 hợp đồng/);
});

test("tien_do: không có thẻ tiêu đề thì chạy từ 0", () => {
  const c = { ...base(), title: null, tien_do: { text: "Tháng 1 · 0 hợp đồng" } };
  const blk = build(c).match(/<div[^>]*compositions\/tien-do\.html[^>]*>/);
  assert.match(blk[0], /data-start="0"/);
});

test("nhipHinh: cảnh người que 0–4 s một tư thế là một khoảng không đổi hình", () => {
  const c = { duration: 6, scenes: [{ start: 0, end: 4, bg: "nen", figure: { pose: "dung_ke" } }, { start: 4, end: 6, bg: "nen", figure: { pose: "vay" } }], endcard: { start: 6 } };
  assert.deepEqual(nhipHinh(c), [{ start: 0, end: 4 }]);
});

test("validateCut: khoảng > 2,5 s không đổi hình thành cảnh báo", () => {
  const c = { ...base(), video: [{ src: "media/a.mp4", in: 0, out: 9.5, at: 0 }], punchIn: [], stickman: [], stat: null, covers: [] };
  const w = validateCut(c, KENH).warnings;
  assert.ok(w.some((m) => /không đổi hình/.test(m)), JSON.stringify(w));
});

test("validateCut: duration ngoài 40–60 s thì cảnh báo độ dài", () => {
  const w = validateCut(base(), KENH).warnings;
  assert.ok(w.some((m) => /40–60 s/.test(m)), JSON.stringify(w));
});

// Sửa sau duyệt toàn nhánh: dòng tiến độ phải qua cả bannedTerms của config và danh sách từ nhạy cảm (bộ quét thật).
test("tien_do: bộ quét thật bắt bannedTerms của config và cụm hứa thu nhập trong danh sách nhạy cảm", async () => {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { loadScanner } = await import("./bia-chu.mjs");
  const d = mkdtempSync(join(tmpdir(), "tdo-"));
  const list = join(d, "list.json");
  writeFileSync(list, JSON.stringify([
    { tier: "A", category: "hua", patterns: ["thu nhập khủng"], note: "", action: "canh_bao" },
    { tier: "C", category: "nghe", patterns: ["nghề"], note: "", action: "chi_ghi_chu" },
  ]));
  const cfg = join(d, "config.json");
  writeFileSync(cfg, JSON.stringify({ bannedTerms: ["HangA"], sensitiveList: list }));
  const sc = await loadScanner({ repo: join(ROOT, ".."), config: cfg, phase: "an_danh" });
  assert.ok(sc.scanText, sc.error);
  const opt = { scanText: sc.scanText, bannedTerms: sc.bannedTerms, scanSensitive: sc.scanSensitive };
  const loi = (text) => validateCut({ ...base(), tien_do: { text } }, KENH, opt).errors.filter((m) => /tien_do/.test(m));
  assert.equal(loi("Tháng 1 · thu nhập khủng").length, 1);
  assert.equal(loi("Tháng 1 ở HangA").length, 1);
  assert.deepEqual(loi("Tháng 1 nghề mới · 1 hợp đồng"), []);
});

// ---------------- Kênh thấy mặt: kenh.json nguoi_que: false ----------------
const THAY_MAT = { ...KENH, nguoi_que: false };
const khongNguoi = () => { const c = base(); delete c.stickman; return c; };

test("kênh thấy mặt (nguoi_que: false): cat.json có người que đè cảnh quay hay cảnh nền có người que thì bị từ chối", () => {
  assert.deepEqual(validateCut(khongNguoi(), THAY_MAT).errors, []);
  const e1 = validateCut(base(), THAY_MAT).errors;
  assert.ok(e1.some((m) => /stickman/.test(m) && /nguoi_que/.test(m)), JSON.stringify(e1));
  const c = khongNguoi();
  c.video = [{ src: "media/a.mp4", in: 0, out: 6, at: 0 }];
  c.scenes = [{ start: 6, end: 9.5, bg: "nen", figure: { pose: "ngoi" } }];
  const e2 = validateCut(c, THAY_MAT).errors;
  assert.ok(e2.some((m) => /scenes/.test(m) && /nguoi_que/.test(m)), JSON.stringify(e2));
  assert.ok(validateCut(base(), { ...KENH, nguoi_que: "không" }).errors.some((m) => /nguoi_que phải là true hoặc false/.test(m)));
});

test("kênh thấy mặt (nguoi_que: false): thẻ kết không tự thêm người que vẫy tay, bìa khung đầu không vẽ người; kênh thường vẫn có", () => {
  const co = applyBlocks(SKELETON, buildBlocks(khongNguoi(), KENH));
  const khong = applyBlocks(SKELETON, buildBlocks(khongNguoi(), THAY_MAT));
  assert.match(co, /\(màn kết\)/);
  assert.doesNotMatch(khong, /\(màn kết\)/);
  assert.doesNotMatch(khong, /compositions\/stickman\.html/);
  const cut = { ...khongNguoi(), cover: { title: "Ai mà [nghe]", kieu: "toi", still: "media/khung.jpg", asFirstFrame: true } };
  const bia = (k) => applyBlocks(SKELETON, buildBlocks(cut, k)).match(/id="bia"[\s\S]*?data-variable-values='([^']*)'/)[1];
  assert.equal(JSON.parse(bia(THAY_MAT).replace(/&quot;/g, '"')).nguoi, "khong");
  assert.equal(JSON.parse(bia(KENH).replace(/&quot;/g, '"')).nguoi, "co");
});

test("covers không rỗng: --kiem cảnh báo quy định 08/12 (không dùng khối che)", () => {
  const c = base();
  assert.ok(c.covers.length > 0);
  assert.ok(validateCut(c, KENH).warnings.some((m) => /không dùng khối che/.test(m)));
  c.covers = [];
  assert.ok(!validateCut(c, KENH).warnings.some((m) => /không dùng khối che/.test(m)));
});
