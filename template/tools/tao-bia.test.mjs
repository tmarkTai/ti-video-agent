// Tự kiểm ảnh bìa: node --test tools/*.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { breakTitle, loadScanner, scanTitle } from "./bia-chu.mjs";
import { applyBlocks, buildBlocks, validateCut } from "./nap-cat.mjs";
import { darken, darkenForContrast, publish, renderCover, validateCover, zoneLuminance } from "./tao-bia.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TMP = mkdtempSync(join(tmpdir(), "tao-bia-test-"));
after(() => rmSync(TMP, { recursive: true, force: true }));
const KENH = { ten_nhan_vat: "Bin", nhan_tap: "Ngày {n}", mau_chu: "#FFFFFF", mau_nen: "#15171C", mau_nhan: "#E87722" };
const W = 1080, H = 1920;
const solid = (v) => Buffer.alloc(W * H * 3, v);
const jpegSize = (p) => execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height,codec_name", "-of", "csv=p=0", p], { encoding: "utf8" }).trim();

test("ngắt dòng: tự ngắt tối đa 3 chữ/dòng, ưu tiên sau dấu câu, không cắt cụm nhấn", () => {
  assert.deepEqual(breakTitle("Ai mà nghe một thằng [Bin khóc?]").lines, ["Ai mà nghe", "một thằng", "[Bin khóc?]"]);
  assert.deepEqual(breakTitle("Thi xong: mình [ẩu] thiệt.").lines, ["Thi xong:", "mình [ẩu] thiệt."]);
  assert.deepEqual(breakTitle("Có tiền đâu mà [sợ mất]").lines, ["Có tiền đâu", "mà [sợ mất]"]);
  // 7 chữ → 3 dòng, không dòng nào quá 3 chữ
  const r = breakTitle("một hai ba bốn năm [sáu] bảy");
  assert.equal(r.lines.length, 3);
  r.lines.forEach((l) => assert.ok(l.replace(/[\[\]]/g, "").split(" ").length <= 3, l));
  // cụm nhấn hai chữ không bị tách
  const s = breakTitle("ba bốn [năm sáu] bảy");
  assert.ok(s.lines.some((l) => l.includes("[năm sáu]")), JSON.stringify(s.lines));
});

test('ngắt dòng ép bằng "|" được giữ nguyên; dòng > 3 chữ hoặc > 3 dòng bị từ chối', () => {
  assert.deepEqual(breakTitle("Ai mà nghe|một thằng|[Bin khóc?]").lines, ["Ai mà nghe", "một thằng", "[Bin khóc?]"]);
  assert.deepEqual(breakTitle("Thi xong:|mình [ẩu]|thiệt.").lines, ["Thi xong:", "mình [ẩu]", "thiệt."]);
  assert.match(breakTitle("một hai ba bốn|[năm]").errors.join(), /dòng 1 .* 4 chữ/);
  assert.match(breakTitle("a|b|c|[d]").errors.join(), /4 dòng/);
  assert.match(breakTitle("a||[b]").errors.join(), /dòng trống/);
  assert.match(breakTitle("a [b|c]").errors.join(), /bên trong cụm nhấn/);
});

test("quá 7 chữ bị từ chối", () => {
  assert.match(breakTitle("một hai ba bốn năm sáu bảy [tám]").errors.join(), /8 chữ — tối đa 7/);
  assert.deepEqual(breakTitle("một hai ba bốn năm sáu [bảy]").errors, []);
});

test("phải có đúng MỘT cụm nhấn", () => {
  assert.match(breakTitle("không nhấn gì").errors.join(), /đúng MỘT cụm nhấn/);
  assert.match(breakTitle("[hai] cụm [nhấn]").errors.join(), /đúng MỘT cụm nhấn/);
  assert.match(breakTitle("cụm [] trống").errors.join(), /trống/);
  assert.match(breakTitle("[một hai ba bốn] năm").errors.join(), /tối đa 3/);
});

test("từ cấm trên bìa bị từ chối (tên công ty, thu nhập, \"tuyển\")", async () => {
  const sc = await loadScanner();
  assert.ok(sc.scanText, sc.error);
  assert.deepEqual(scanTitle(sc.scanText, "Ai mà nghe|[Bin khóc?]", ["ACME"]), []);
  assert.ok(scanTitle(sc.scanText, "Vào [ACME] rồi", ["ACME"]).length);
  assert.ok(scanTitle(sc.scanText, "Đang [tuyển] người", []).length); // luôn cấm
  assert.ok(scanTitle(sc.scanText, "Tháng đầu [30 triệu]", []).length);
  const v = validateCover({ title: "Đang [tuyển] người", kieu: "nen" }, { scanText: sc.scanText });
  assert.match(v.errors.join(), /không được lên bìa/);
});

test("kiểm dữ liệu bìa: kiểu, tư thế, đồ vật, khung hình", () => {
  const ok = (c) => validateCover({ title: "Ai mà [nghe]", ...c }).errors;
  assert.deepEqual(ok({ kieu: "nen", pose: "ngoi", prop: "vi_tien_rong" }), []);
  assert.match(ok({ kieu: "den" }).join(), /kieu "den" không có/);
  assert.match(ok({ kieu: "toi" }).join(), /cần một khung hình/);
  assert.match(ok({ kieu: "canh", still: { src: "a.mp4" } }).join(), /still phải là/);
  assert.match(ok({ kieu: "nen", pose: "bay" }).join(), /Tư thế hợp lệ: .*cui_dau/);
  assert.match(ok({ kieu: "nen", prop: "xe" }).join(), /Đồ vật hợp lệ: .*vi_tien_rong/);
});

test("chắn tương phản: làm tối thêm từng bước, quá sáng thì từ chối", () => {
  // chữ trắng trên khung trắng đã làm tối còn 38 % vẫn đạt (~6:1) — rào chắn chỉ cắn khi màu chữ kém sáng
  assert.ok(darkenForContrast(solid(255), "canh", "#FFFFFF").contrast >= 4.5);
  // chữ xám nhạt trên khung trắng: mức đầu chưa đạt → làm tối thêm từng bước 2 %
  const r = darkenForContrast(solid(255), "canh", "#CCCCCC");
  assert.ok(r.brightness < 0.38 && r.brightness >= 0.2, String(r.brightness));
  assert.ok(r.contrast >= 4.5);
  assert.ok(r.steps.length > 1);
  // chữ xám đậm: tới sàn 20 % vẫn không đạt → từ chối
  assert.throws(() => darkenForContrast(solid(255), "canh", "#888888"), /quá sáng ở vùng chữ/);
  // ảnh tối: đạt ngay ở mức đầu
  const d = darkenForContrast(solid(60), "toi", "#FFFFFF");
  assert.equal(d.brightness, 0.2);
  // đo đúng vùng chữ: điểm sáng ngoài vùng không tính
  const img = darken(solid(0), 1, 1);
  for (let y = 1500; y < 1900; y++) for (let x = 0; x < 1080; x++) img.fill(255, (y * W + x) * 3, (y * W + x) * 3 + 3);
  assert.ok(zoneLuminance(img) < 0.01);
});

test("ba kiểu bìa đều ra JPEG 1080×1920; người que không đè chữ", { timeout: 120000 }, async () => {
  const still = join(TMP, "khung.jpg");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1080x1920", "-frames:v", "1", still]);
  const { readFrame, writeJpeg } = await import("./tao-bia.mjs");
  for (const kieu of ["toi", "canh"]) {
    const bg = darkenForContrast(readFrame(still, ROOT, 4), kieu, "#FFFFFF");
    const anh = join(TMP, `nen-${kieu}.jpg`);
    writeJpeg(bg.rgb, anh);
    const out = join(TMP, `bia-${kieu}.jpg`);
    const info = await renderCover({ tieu_de: "Ai mà nghe|một thằng|[Bin khóc?]", nhan: "Bin · Ngày 1", kieu, anh: "file://" + anh, tu_the: "cui_dau" }, KENH, out);
    assert.equal(jpegSize(out), "mjpeg,1080,1920");
    assert.ok(Object.values(info.checks).every(Boolean), JSON.stringify(info.checks));
    assert.ok(info.fontSize >= 110 && info.fontSize <= 150);
  }
  const out = join(TMP, "bia-nen.jpg");
  const info = await renderCover({ tieu_de: "Tài chính|thì [âm]", nhan: "", kieu: "nen", tu_the: "ngoi", do_vat: "vi_tien_rong" }, KENH, out);
  assert.equal(jpegSize(out), "mjpeg,1080,1920");
  assert.equal(info.propBoxes.length, 2); // ghế (tự có với tư thế ngồi) + ví
  assert.ok(info.checks.nguoi_khong_de_chu && info.checks.chu_trong_vung);
  assert.equal(info.labelBox, null);
  // tiêu đề 3 dòng dài: người que phải hạ chân / thu nhỏ để không chạm chữ
  const tall = await renderCover({ tieu_de: "Ai mà nghe|một thằng|[Bin khóc?]", nhan: "Bin · Ngày 1", kieu: "nen", tu_the: "gio_tay", chan_y: 1300 }, KENH, join(TMP, "b3.jpg"));
  assert.ok(tall.figureShrunk || tall.feetY > 1300, JSON.stringify(tall));
  assert.ok(tall.checks.nguoi_khong_de_chu, JSON.stringify(tall));
});

test("dòng lệnh: từ cấm → mã 2, không tạo file", () => {
  const out = join(TMP, "cam.jpg");
  const r = spawnSync(process.execPath, [join(ROOT, "tools/tao-bia.mjs"), "--title", "Vào [ACME] rồi", "--kieu", "nen", "--banned", '["ACME"]', "--out", out], { encoding: "utf8" });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /không được lên bìa/);
  assert.throws(() => readFileSync(out));
});

// ---------------- cat.json → cover ----------------
const SKELETON = readFileSync(join(ROOT, "index.html"), "utf8");
const cut = () => ({
  duration: 10,
  tap: 3,
  video: [{ src: "media/a.mp4", in: 0, out: 10, at: 0 }],
  title: { text: "Bắt đầu lại", start: 0 },
  cover: { title: "Thi xong:|mình [ẩu]|thiệt.", kieu: "canh", pose: "gai_dau", still: { src: "media/a.mp4", at: 2 }, asFirstFrame: true },
});

test("cat.json cover: kiểm dữ liệu, khung 0 là ảnh bìa, thẻ tiêu đề mặc định 2.8 s", () => {
  assert.deepEqual(validateCut(cut(), KENH).errors, []);
  const html = applyBlocks(SKELETON, buildBlocks(cut(), KENH));
  const bia = html.match(/<!-- CAT:BAT-DAU bia -->([\s\S]*?)<!-- CAT:KET-THUC bia -->/)[1];
  assert.match(bia, /compositions\/bia\.html/);
  assert.match(bia, /data-start="0"/);
  assert.match(bia, /data-duration="0.033"/);
  assert.match(bia, /"anh":"media\/bia-nen.jpg"/);
  assert.match(bia, /"nhan":"Bin · Ngày 3"/);
  assert.match(html, /id="title"[\s\S]*?data-duration="2.8"/);
  // thiếu ảnh nền đã làm tối → báo chạy tao-bia trước
  const miss = validateCut(cut(), KENH, { exists: (p) => p !== "media/bia-nen.jpg" }).errors;
  assert.ok(miss.some((m) => /tao-bia/.test(m)), JSON.stringify(miss));
  // lỗi tiêu đề bìa đi qua nap-cat
  const bad = cut();
  bad.cover.title = "không nhấn";
  assert.ok(validateCut(bad, KENH).errors.some((m) => /cover\.title/.test(m)));
  // không có cover → khối bìa rỗng
  const none = cut();
  delete none.cover;
  assert.match(applyBlocks(SKELETON, buildBlocks(none, KENH)), /<!-- CAT:BAT-DAU bia -->\n\s*<!-- CAT:KET-THUC bia -->/);
});

// ---------------- an toàn file ----------------
test("bìa chỉ thay file --out khi mọi kiểm tra đạt; lỗi thì giữ nguyên bìa cũ", () => {
  const dir = join(TMP, "pub");
  mkdirSync(dir, { recursive: true });
  const out = join(dir, "bia.jpg");
  const nen = join(dir, "bia-nen.jpg");
  writeFileSync(out, "BIA-CU");
  const cover = join(dir, "moi.jpg");
  const bg = join(dir, "nen-moi.jpg");
  writeFileSync(cover, "BIA-MOI");
  writeFileSync(bg, "NEN-MOI");
  assert.throws(() => publish({ cover, out, checks: { vua_chu: false, tuong_phan: true }, bg, nenOut: nen }), /vừa vùng chữ/);
  assert.equal(readFileSync(out, "utf8"), "BIA-CU");
  assert.equal(existsSync(nen), false);
  publish({ cover, out, checks: { vua_chu: true, tuong_phan: true }, bg, nenOut: nen });
  assert.equal(readFileSync(out, "utf8"), "BIA-MOI");
  assert.equal(readFileSync(nen, "utf8"), "NEN-MOI");
  assert.deepEqual(readdirSync(dir).sort(), ["bia-nen.jpg", "bia.jpg", "moi.jpg", "nen-moi.jpg"]);
});

test("dòng lệnh: thiếu Chrome → mã 2, không rò thư mục tạm, không ghi ảnh nền, bìa cũ còn nguyên", () => {
  const tmp = join(TMP, "tmpdir");
  mkdirSync(tmp, { recursive: true });
  const still = join(TMP, "khung-cli.jpg");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x202020:s=1080x1920", "-frames:v", "1", still]);
  const out = join(TMP, "cu.jpg");
  writeFileSync(out, "BIA-CU");
  const nen = join(TMP, "nen-cli.jpg");
  const r = spawnSync(process.execPath, [join(ROOT, "tools/tao-bia.mjs"), "--title", "Ai mà [nghe]", "--kieu", "toi", "--still", still, "--nen-out", nen, "--out", out], {
    encoding: "utf8",
    env: { ...process.env, TMPDIR: tmp, VIDEO_AGENT_CHROME: join(TMP, "khong-co-chrome") },
  });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /Chrome/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
  assert.deepEqual(readdirSync(tmp), []);
  assert.equal(existsSync(nen), false);
  assert.equal(readFileSync(out, "utf8"), "BIA-CU");
});

test("dòng lệnh: màu kênh sai dạng → mã 2 trước khi dựng trang", () => {
  const kenh = join(TMP, "kenh-xau.json");
  writeFileSync(kenh, JSON.stringify({ mau_nhan: "red;}</style><script>x()</script>" }));
  const r = spawnSync(process.execPath, [join(ROOT, "tools/tao-bia.mjs"), "--kenh", kenh, "--title", "Ai mà [nghe]", "--kieu", "nen", "--out", join(TMP, "x.jpg")], { encoding: "utf8" });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /mau_nhan.*#RRGGBB/);
  assert.equal(existsSync(join(TMP, "x.jpg")), false);
});

// ---------------- Task 20 ----------------
test("B8 nền nhấn chạm dấu của dòng trên (\"Điện\"): tự giãn khoảng dòng đó tới khi hở; không có dấu chạm thì giữ khoảng dòng", { timeout: 120000 }, async () => {
  // 0912-02: dấu nặng dưới chữ "Điện" chạm nền cam của chữ "hết", mọi phép kiểm vẫn báo đạt
  const info = await renderCover({ tieu_de: "Điện thoại|[hết]|dung lượng", nhan: "Bin · Ngày 5", kieu: "nen", tu_the: "gai_dau", do_vat: "dien_thoai" }, KENH, join(TMP, "b8.jpg"));
  assert.ok(info.chamLucDau.some((c) => c.dong === 1 && c.chu === "ệ"), "phải phát hiện dấu nặng của ệ ở khoảng dòng gốc: " + JSON.stringify(info.chamLucDau));
  assert.ok(info.gianDong.some((g) => g.dong === 2 && g.px > 0), "phải tự giãn khoảng giữa dòng 1 và dòng nhấn: " + JSON.stringify(info.gianDong));
  assert.deepEqual(info.cham, [], "sau khi giãn dòng không còn dấu nào chạm nền nhấn");
  assert.equal(info.checks.nhan_khong_cham_dau, true);
  assert.ok(Object.values(info.checks).every(Boolean), JSON.stringify(info.checks));
  // không có dấu nào chạm → giữ khoảng dòng gốc 1.05
  const plain = await renderCover({ tieu_de: "Tài chính|thì [âm]", nhan: "", kieu: "nen", tu_the: "ngoi", do_vat: "vi_tien_rong" }, KENH, join(TMP, "b8-2.jpg"));
  assert.deepEqual(plain.chamLucDau, []);
  assert.deepEqual(plain.gianDong, []);
});

test("B8 mỗi khoảng dòng giãn không quá 0,5 em, và chỉ báo phần giãn đã áp lên chữ", { timeout: 120000 }, async () => {
  // review Task 20 m-1: "Ở|[Ấy]|Ỗ Ữ Ẫ" từng giãn 76 px ở cỡ 150 px (> 75 px = 0,5 em)
  for (const tieu_de of ["Ở|[Ấy]|Ỗ Ữ Ẫ", "Nợ nần|[chồng chất]|ở tuổi 40"]) {
    const info = await renderCover({ tieu_de, nhan: "", kieu: "nen", tu_the: "cui_dau" }, KENH, join(TMP, "b8-3.jpg"));
    assert.ok(info.gianDong.length > 0, tieu_de + JSON.stringify(info.gianDong));
    for (const g of info.gianDong) assert.ok(g.px <= 0.5 * info.fontSize, `${tieu_de}: dòng ${g.dong} giãn ${g.px} px > 0,5 em ở cỡ ${info.fontSize} px`);
    assert.deepEqual(info.gianDong, info.gianDaAp, "gianDong phải đúng phần margin đang có trên chữ");
    assert.ok(Object.values(info.checks).every(Boolean), tieu_de + JSON.stringify(info.checks));
  }
});

test("D5 dòng tràn vùng chữ: lỗi nêu dòng nào, rộng bao nhiêu so với tối đa", { timeout: 120000 }, async () => {
  // 0912-05: "Làm …,|người ta|[bảo gì]?" bị từ chối mà không nói dòng nào tràn
  const shot = join(TMP, "d5.jpg");
  const info = await renderCover({ tieu_de: "Thất nghiệp rồi,|người ta|[bảo gì]?", nhan: "Bin · Ngày 8", kieu: "nen", tu_the: "gai_dau", do_vat: "gia_dinh" }, KENH, shot);
  assert.equal(info.checks.vua_chu, false);
  assert.equal(info.fontSize, 110);
  assert.equal(info.rongToiDa, 804);
  assert.equal(info.dong[0].text, "Thất nghiệp rồi,");
  assert.ok(info.dong[0].rong > 804 && info.dong[1].rong <= 804, JSON.stringify(info.dong));
  const out = join(TMP, "d5-out.jpg");
  assert.throws(
    () => publish({ cover: shot, out, checks: info.checks, result: { dong: info.dong, rongToiDa: info.rongToiDa, fontSize: info.fontSize } }),
    (e) => /dòng 1 "Thất nghiệp rồi," rộng \d+ px, tối đa 804 px/.test(e.message) && !/dòng 2/.test(e.message),
  );
  assert.equal(existsSync(out), false);
});

test("Fix E8: loadScanner nạp nhóm giai đoạn theo config của repo (sensitiveList, phase); --giai-doan thắng config; danh sách hỏng → không quét được (đóng)", async () => {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const d = mkdtempSync(join(tmpdir(), "bia-e8-"));
  const list = join(d, "list.json"), cfg = join(d, "config.json");
  writeFileSync(list, JSON.stringify([{ tier: "B", category: "thu_nhap", giai_doan: "an_danh", patterns: ["đỗ {so} tầng"], action: "chi_ghi_chu" }]));
  writeFileSync(cfg, JSON.stringify({ phase: "an_danh", sensitiveList: list }));
  const sc = await loadScanner({ config: cfg });
  assert.ok(sc.scanText, sc.error);
  assert.ok(scanTitle(sc.scanText, "Bin [đỗ 3 tầng] rồi", []).length, "nhóm giai đoạn bắt trên bìa");
  const lo = await loadScanner({ config: cfg, phase: "lo_dien" });
  assert.deepEqual(scanTitle(lo.scanText, "Bin [đỗ 3 tầng] rồi", []), [], "giai đoạn khác: không áp nhóm");
  writeFileSync(list, "{ hỏng");
  const hong = await loadScanner({ config: join(d, "config.json"), phase: "an_danh", fresh: true });
  assert.equal(hong.scanText, null);
  assert.match(hong.error, /list\.json/);
});

// ---------------- Kênh thấy mặt: bìa không người que ----------------
test("bìa không người que (nguoi: \"khong\"): không vẽ người, không có hộp người, mọi kiểm tra đạt, chữ giữ cỡ lớn nhất", { timeout: 120000 }, async () => {
  const tieu_de = "Ai mà nghe|một thằng|[Bin khóc?]";
  const co = await renderCover({ tieu_de, nhan: "Bin · Ngày 1", kieu: "nen", tu_the: "gio_tay", chan_y: 1300 }, KENH, join(TMP, "nq-co.jpg"));
  const khong = await renderCover({ tieu_de, nhan: "Bin · Ngày 1", kieu: "nen", tu_the: "gio_tay", chan_y: 1300, nguoi: "khong" }, KENH, join(TMP, "nq-khong.jpg"));
  assert.equal(jpegSize(join(TMP, "nq-khong.jpg")), "mjpeg,1080,1920");
  assert.notEqual(co.figureBox, null);
  assert.equal(khong.figureBox, null);
  assert.deepEqual(khong.propBoxes, []);
  assert.equal(khong.figureShrunk, false);
  assert.ok(Object.values(khong.checks).every(Boolean), JSON.stringify(khong.checks));
  assert.ok(khong.fontSize >= co.fontSize, `chữ không được nhỏ đi khi bỏ người: ${khong.fontSize} < ${co.fontSize}`);
  assert.notDeepEqual(readFileSync(join(TMP, "nq-co.jpg")), readFileSync(join(TMP, "nq-khong.jpg")));
});

test("dòng lệnh: kenh.json có nguoi_que: false → bìa không người que; nguoi_que không phải true/false → mã 2", { timeout: 120000 }, () => {
  const kenh = join(TMP, "kenh-thay-mat.json");
  writeFileSync(kenh, JSON.stringify({ ten_kenh: "Kênh Thấy Mặt", nhan_tap: "Ngày {n}", nguoi_que: false }));
  const out = join(TMP, "thay-mat.jpg");
  const r = spawnSync(process.execPath, [join(ROOT, "tools/tao-bia.mjs"), "--kenh", kenh, "--title", "Ai mà [nghe]", "--kieu", "nen", "--out", out, "--json"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout.slice(r.stdout.indexOf("{")));
  assert.equal(j.boxes.figure, null);
  assert.equal(j.nguoi_que, false);
  writeFileSync(kenh, JSON.stringify({ nguoi_que: "không" }));
  const s = spawnSync(process.execPath, [join(ROOT, "tools/tao-bia.mjs"), "--kenh", kenh, "--title", "Ai mà [nghe]", "--kieu", "nen", "--out", join(TMP, "x2.jpg")], { encoding: "utf8" });
  assert.equal(s.status, 2, s.stderr);
  assert.match(s.stderr, /nguoi_que/);
});
