// Tự kiểm: node --test template/tools/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyBlocks, buildBlocks, contrast, DEFAULT_COLORS, episodeLabel, validateCut } from "./nap-cat.mjs";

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
