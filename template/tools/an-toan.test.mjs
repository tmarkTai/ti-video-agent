// Tự kiểm phần an toàn của khuôn (vòng rà soát 3): node --test tools/*.test.mjs
//   - chữ người dùng không phá được các khối CAT trong index.html
//   - src phải nằm trong thư mục dự án
//   - mọi hàng timeline có nhãn tiếng Việt
//   - khuôn chép ra ngoài repo vẫn báo lỗi rõ ràng (--repo / VIDEO_AGENT_REPO)
//   - các cảnh báo bố cục / thời gian không có test trước đây
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { applyBlocks, buildBlocks, markerList, srcOutside, validateCut } from "./nap-cat.mjs";
import { JOBS, canOverwrite } from "./tao-media-mau.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = process.env.VIDEO_AGENT_REPO || join(ROOT, "..");
const SKELETON = readFileSync(join(ROOT, "index.html"), "utf8");
const KENH = { ten_kenh: "Kênh A", nhan_tap: "Tập {n}", loi_keu_goi: "Theo dõi", dong_phu_endcard: "Mỗi ngày.", ten_nhan_vat: "Bin" };
const TMP = mkdtempSync(join(tmpdir(), "khuon-an-toan-"));
after(() => rmSync(TMP, { recursive: true, force: true }));

const base = () => ({
  duration: 12,
  tap: 3,
  video: [
    { src: "media/a.mp4", in: 0, out: 6, at: 0 },
    { src: "media/b.mp4", in: 2, out: 8, at: 6 },
  ],
  voice: { src: "media/loi.wav" },
  music: { src: "media/nhac.mp3" },
  covers: [{ start: 6, end: 9, box: [0, 100, 1080, 800], kind: "hinh", label: "Đã che" }],
  stickman: [{ start: 1, end: 3, pose: "chi_tay", side: "left" }],
  title: { text: "Bắt đầu lại từ số 0", highlight: "số 0", start: 0, end: 3 },
  stat: { value: 90, unit: "ngày", label: "Thử", source: "Nguồn: mẫu", start: 3, end: 6 },
  endcard: { start: 9.5 },
});
const nenScene = (start, end, extra = {}) => ({ start, end, bg: "nen", figure: { pose: "dung_ke", side: "left" }, ...extra });
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#10;/g, "\n").replace(/&#13;/g, "\r").replace(/&amp;/g, "&");
const node = (args, opt = {}) => spawnSync(process.execPath, args, { encoding: "utf8", ...opt });

// ---------------- I1: chữ người dùng không phá khối ----------------
test("chữ có dấu khối CAT trong tiêu đề / nhãn không phá index.html", () => {
  const c = base();
  c.title.text = "A <!-- CAT:BAT-DAU phu-de --> kết";
  c.title.highlight = "kết";
  c.covers[0].label = "x <!-- CAT:KET-THUC che --> y";
  c.stat.label = "</script><!-- CAT:BAT-DAU am-thanh -->";
  assert.deepEqual(validateCut(c, KENH).errors, []);
  const html = applyBlocks(SKELETON, buildBlocks(c, KENH));
  assert.deepEqual(markerList(html), markerList(SKELETON));
  // chạy lần hai cho cùng kết quả (lần đầu không làm lệch dấu khối)
  assert.equal(applyBlocks(html, buildBlocks(c, KENH)), html);
  // không có "<" thô trong bất kỳ thuộc tính JSON nào
  for (const m of html.matchAll(/data-(?:variable-values|automation)='([^']*)'/g)) assert.ok(!/[<>]/.test(m[1]), m[1]);
  // và chữ vẫn ra nguyên văn
  const title = html.match(/id="title"[\s\S]*?data-variable-values='([^']*)'/)[1];
  assert.equal(JSON.parse(decode(title)).tieu_de, "A <!-- CAT:BAT-DAU phu-de --> [kết]");
});

test("nháy đơn, nháy kép, & và < trong chữ / src đi qua thuộc tính nguyên vẹn", () => {
  const c = base();
  c.title.text = `Mình's "thử" & <b>lại</b>`;
  c.title.highlight = "lại";
  c.video[0].src = `media/a"b'c&d<e>.mp4`;
  c.covers[0].label = `nhãn "che" 'x'`;
  const html = applyBlocks(SKELETON, buildBlocks(c, KENH));
  const vals = html.match(/id="title"[\s\S]*?data-variable-values='([^']*)'/)[1];
  assert.equal(JSON.parse(decode(vals)).tieu_de, `Mình's "thử" & <b>[lại]</b>`);
  const src = html.match(/id="canh-1"\s+(?:[^>]*?\s)?src="([^"]*)"/)[1];
  assert.equal(decode(src), `media/a"b'c&d<e>.mp4`);
  const che = html.match(/id="che-1"[\s\S]*?data-variable-values='([^']*)'/)[1];
  assert.equal(JSON.parse(decode(che)).chu, `nhãn "che" 'x'`);
  const lab = html.match(/id="che-1"[\s\S]*?data-timeline-label="([^"]*)"/)[1];
  assert.equal(decode(lab), `Che 1 — nhãn "che" 'x'`);
});

test("rào chắn cấu trúc: dấu khối lệch thì applyBlocks từ chối", () => {
  const built = buildBlocks(base(), KENH);
  built.blocks["che"] = "        <!-- CAT:KET-THUC che -->";
  assert.throws(() => applyBlocks(SKELETON, built), /dấu khối/);
  const dup = SKELETON.replace("<!-- CAT:BAT-DAU che -->", "<!-- CAT:BAT-DAU che -->\n<!-- CAT:BAT-DAU che -->");
  assert.throws(() => applyBlocks(dup, buildBlocks(base(), KENH)), /dấu khối/);
  // dấu mồ côi (đóng mà không mở) — ghép xong vẫn y như trước, chỉ bước kiểm đầu vào bắt được
  const orphan = SKELETON.replace("<!-- CAT:BAT-DAU che -->", "<!-- CAT:KET-THUC cu -->\n        <!-- CAT:BAT-DAU che -->");
  assert.throws(() => applyBlocks(orphan, buildBlocks(base(), KENH)), /dấu khối/);
});

// bản sao dự án (không có media/node_modules) để chạy dòng lệnh, nằm NGOÀI repo
function copyProject(name) {
  const dir = join(TMP, name);
  for (const f of ["index.html", "style.css", "hyperframes.json", "package.json"]) cpSync(join(ROOT, f), join(dir, f));
  for (const d of ["tools", "compositions", "assets", "data"]) cpSync(join(ROOT, d), join(dir, d), { recursive: true });
  mkdirSync(join(dir, "media"), { recursive: true });
  return dir;
}

test("dòng lệnh: index.html có dấu khối trùng → mã 2, file không đổi", () => {
  const dir = copyProject("p-dau-trung");
  const idx = join(dir, "index.html");
  const bad = SKELETON.replace("<!-- CAT:BAT-DAU che -->", "<!-- CAT:BAT-DAU che -->\n<!-- CAT:BAT-DAU che -->");
  writeFileSync(idx, bad);
  writeFileSync(join(dir, "media/a.mp4"), "");
  writeFileSync(join(dir, "data/cat.json"), JSON.stringify({ duration: 5, video: [{ src: "media/a.mp4", in: 0, out: 5, at: 0 }], voice: null }));
  const r = node([join(dir, "tools/nap-cat.mjs")]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /dấu khối/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
  assert.equal(readFileSync(idx, "utf8"), bad);
});

// ---------------- I2: src trong thư mục dự án ----------------
test("src tuyệt đối, ../ hoặc liên kết ra ngoài dự án bị từ chối", () => {
  const dir = copyProject("p-src");
  writeFileSync(join(TMP, "ngoai.mp4"), "");
  writeFileSync(join(dir, "media/a.mp4"), "");
  symlinkSync(join(TMP, "ngoai.mp4"), join(dir, "media/lien-ket.mp4"));
  assert.equal(srcOutside("media/a.mp4", dir), false);
  assert.equal(srcOutside("/etc/hosts", dir), true);
  assert.equal(srcOutside("../ngoai.mp4", dir), true);
  assert.equal(srcOutside("media/../../ngoai.mp4", dir), true);
  assert.equal(srcOutside("media/lien-ket.mp4", dir), true);
  assert.equal(srcOutside("https://x.com/a.mp4", dir), true);
  const c = base();
  c.video[0].src = "/etc/hosts";
  c.voice.src = "../ngoai.mp4";
  c.music.src = "media/lien-ket.mp4";
  c.cover = { title: "Ai mà [nghe]", kieu: "toi", still: { src: "/tmp/x.mp4", at: 1 } };
  const errs = validateCut(c, KENH, { root: dir }).errors.join("\n");
  for (const w of ["video #1", "voice", "music", "cover.still"]) assert.match(errs, new RegExp(w + ".*ngoài thư mục dự án"), errs);
  // dòng lệnh: mã 2, index.html không đổi
  writeFileSync(join(dir, "data/cat.json"), JSON.stringify({ duration: 5, video: [{ src: "/etc/hosts", in: 0, out: 5, at: 0 }], voice: null }));
  const before = readFileSync(join(dir, "index.html"), "utf8");
  const r = node([join(dir, "tools/nap-cat.mjs")]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /ngoài thư mục dự án/);
  assert.equal(readFileSync(join(dir, "index.html"), "utf8"), before);
});

// ---------------- I3: nhãn timeline ----------------
test("mọi host / video / audio nap-cat viết đều có data-timeline-label tiếng Việt", () => {
  const c = base();
  c.scenes = [];
  c.duration = 15;
  c.video[1].out = 8; // 6..12
  c.scenes = [nenScene(12, 15, { figure: { pose: "ngoi", side: "left" } })];
  c.endcard = { start: 12.5 };
  c.cover = { title: "Ai mà [nghe]", kieu: "nen", asFirstFrame: true };
  const html = applyBlocks(SKELETON, buildBlocks(c, KENH));
  const tags = [...html.matchAll(/<(div|video|audio)\b[^>]*?\bdata-start="[^"]*"[^>]*>/g)].map((m) => m[0]).filter((t) => !/id="root"/.test(t));
  assert.ok(tags.length >= 10, String(tags.length));
  for (const t of tags) assert.match(t, /data-timeline-label="[^"]+"/, t);
  const label = (id) => decode(html.match(new RegExp(`id="${id}"[^>]*?data-timeline-label="([^"]*)"`))[1]);
  assert.equal(label("canh-1"), "Cảnh quay 1 — a.mp4");
  assert.equal(label("che-1"), "Che 1 — Đã che");
  assert.equal(label("nq-1"), "Người que — chỉ tay");
  assert.equal(label("captions"), "Phụ đề");
  assert.equal(label("loi"), "Giọng kể");
  assert.equal(label("nhac"), "Nhạc nền");
  assert.equal(label("bia"), "Bìa");
  assert.equal(label("title"), "Tiêu đề");
  assert.equal(label("stat-card"), "Thẻ số liệu");
  assert.equal(label("endcard"), "Màn kết");
  assert.match(label("canh-nen-1"), /^Cảnh nền 1/);
});

// ---------------- I4: khuôn chép ra ngoài repo ----------------
test("bản sao ngoài repo: thiếu --repo / VIDEO_AGENT_REPO → mã 2, hướng dẫn rõ, không in stack", () => {
  const dir = copyProject("p-doc-lap");
  const env = { ...process.env };
  delete env.VIDEO_AGENT_REPO;
  const tb = join(dir, "tools/tao-bia.mjs");
  let r = node([tb, "--title", "Ai mà [nghe]", "--kieu", "nen", "--out", join(dir, "b.jpg")], { env });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /--repo/);
  assert.match(r.stderr, /VIDEO_AGENT_REPO/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
  // --repo trỏ sai chỗ
  r = node([tb, "--repo", join(TMP, "khong-co"), "--title", "Ai mà [nghe]", "--kieu", "nen", "--out", join(dir, "b.jpg")], { env });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /khong-co/);
  // có biến môi trường → tìm được bộ quét (từ cấm bị chặn đúng lý do)
  r = node([tb, "--title", "Đang [tuyển] người", "--kieu", "nen", "--out", join(dir, "b.jpg")], { env: { ...env, VIDEO_AGENT_REPO: REPO } });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /không được lên bìa/);
  // nap-cat có cover mà không tìm được repo → mã 2 (không lặng lẽ bỏ quét từ cấm)
  writeFileSync(join(dir, "data/cat.json"), JSON.stringify({ duration: 5, scenes: [nenScene(0, 5)], voice: null, cover: { title: "Ai mà [nghe]", kieu: "nen" } }));
  r = node([join(dir, "tools/nap-cat.mjs")], { env });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /VIDEO_AGENT_REPO/);
  r = node([join(dir, "tools/nap-cat.mjs"), "--repo", REPO], { env });
  assert.equal(r.status, 0, r.stderr);
});

test("repo thiếu playwright-core → mã 2 kèm lệnh sửa, không in stack", () => {
  const dir = copyProject("p-thieu-pw");
  const fake = join(TMP, "repo-gia");
  mkdirSync(join(fake, "scripts/lib"), { recursive: true });
  cpSync(join(REPO, "scripts/lib/flags.mjs"), join(fake, "scripts/lib/flags.mjs"));
  writeFileSync(join(fake, "package.json"), "{}");
  const env = { ...process.env };
  delete env.VIDEO_AGENT_REPO;
  const r = node([join(dir, "tools/tao-bia.mjs"), "--repo", fake, "--title", "Ai mà [nghe]", "--kieu", "nen", "--out", join(dir, "b.jpg")], { env });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /playwright-core/);
  assert.match(r.stderr, /npm ci/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
});

test("package.json của khuôn có script bia; README ghi rõ cần repo / playwright-core", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert.match(pkg.scripts.bia || "", /tools\/tao-bia\.mjs/);
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");
  assert.match(readme, /VIDEO_AGENT_REPO/);
  assert.match(readme, /playwright-core/);
  // không còn đường cứng tới máy của người làm khuôn
  for (const f of ["tools/bia-chu.mjs", "tools/tao-bia.mjs", "tools/nap-cat.mjs"]) assert.doesNotMatch(readFileSync(join(ROOT, f), "utf8"), /VideoAgent\/repo|homedir\(\), "VideoAgent/, f);
});

// ---------------- Minor: bố cục và cảnh báo ----------------
test("cảnh thứ 10 trở đi vẫn được kiểm bố cục khi cảnh 1 có lỗi", () => {
  const scenes = Array.from({ length: 12 }, (_, i) => nenScene(i, i + 1));
  scenes[0].figure.pose = "bay";
  scenes[9].figure = { pose: "dung_ke", side: "left", floor: 1300 }; // đè dải phụ đề mặc định
  const errs = validateCut({ duration: 12, scenes, voice: null }, KENH).errors;
  assert.ok(errs.some((m) => m.startsWith("scenes #1:")), errs.join("\n"));
  assert.ok(errs.some((m) => m.startsWith("scenes #10:") && /dải phụ đề/.test(m)), errs.join("\n"));
});

test("đồ vật đè người que / đè nhau: cảnh báo; che nhau quá nửa: lỗi", () => {
  const cut = (props) => ({ duration: 3, voice: null, scenes: [nenScene(0, 3, { figure: { pose: "dung_ke", side: "left" }, props })] });
  // đồ vật phía trước nằm ngay trên người que
  let r = validateCut(cut([{ name: "dong_ho", x: 330, y: 900, layer: "front" }]), KENH);
  assert.ok(r.warnings.some((m) => /đè lên người que/.test(m)), JSON.stringify(r));
  // nhà + cầu thang cùng chỗ (cùng lớp sau) → che nhau quá nửa
  r = validateCut(cut([{ name: "nha", x: 800, y: 1000, scale: 0.5 }, { name: "cau_thang", x: 800, y: 1000, scale: 0.5 }]), KENH);
  assert.ok(r.errors.some((m) => /che nhau/.test(m)), JSON.stringify(r));
  // hai đồ vật cách xa nhau, ghế sau lưng người ngồi → không báo
  r = validateCut({ duration: 3, voice: null, scenes: [nenScene(0, 3, { figure: { pose: "ngoi", side: "left", height: 1150, floor: 1480 }, props: [{ name: "ghe", x: 330, y: 1480 }, { name: "hoa_don", x: 800, y: 1180, scale: 0.7 }] })], captions: { day_phu_de: 1300 } }, KENH);
  assert.deepEqual(r.errors, []);
  assert.ok(!r.warnings.some((m) => /đè lên người que|che nhau|đè lên nhau/.test(m)), JSON.stringify(r.warnings));
});

test("chữ lớn đè người que → lỗi", () => {
  const sc = nenScene(0, 3, { figure: { pose: "dung_ke", side: "center", height: 1200 }, text: { big: "Một câu ngắn" } });
  const errs = validateCut({ duration: 3, voice: null, scenes: [sc] }, KENH).errors;
  assert.ok(errs.some((m) => /đè lên vùng chữ lớn/.test(m)), errs.join("\n"));
});

test("cảnh báo: thẻ kết < 2 s, bìa khung đầu + voice.start, người que trùng cảnh nền", () => {
  const c = base();
  c.endcard = { start: 10.5 };
  assert.ok(validateCut(c, KENH).warnings.some((m) => /thẻ kết ngắn hơn 2 giây/.test(m)));
  const v = base();
  v.voice.start = 1;
  v.cover = { title: "Ai mà [nghe]", kieu: "nen", asFirstFrame: true };
  assert.ok(validateCut(v, KENH).warnings.some((m) => /asFirstFrame.*voice\.start/.test(m)));
  const s = { duration: 4, voice: null, scenes: [nenScene(0, 4)], stickman: [{ start: 1, end: 2, pose: "vay", side: "right" }] };
  assert.ok(validateCut(s, KENH).warnings.some((m) => /stickman #1: trùng thời gian/.test(m)));
});

test("kiểu dữ liệu chữ: nhãn che, trường kenh.json, độ dài tiêu đề", () => {
  const c = base();
  c.covers[0].label = 5;
  assert.ok(validateCut(c, KENH).errors.some((m) => /covers #1: label/.test(m)));
  for (const k of ["ten_kenh", "loi_keu_goi", "dong_phu_endcard", "ten_nhan_vat", "nhan_tap"]) {
    assert.ok(validateCut(base(), { ...KENH, [k]: { a: 1 } }).errors.some((m) => m.includes(k)), k);
  }
  assert.ok(validateCut(base(), { ...KENH, tu_cam: "abc" }).errors.some((m) => /tu_cam/.test(m)));
  const t = base();
  t.title.text = "a".repeat(200);
  t.title.highlight = "";
  assert.ok(validateCut(t, KENH).errors.some((m) => /title\.text dài/.test(m)));
});

test("người que và đồ vật cử động suốt cảnh, tới 600 s", () => {
  const html = applyBlocks(SKELETON, buildBlocks({ duration: 600, voice: null, scenes: [nenScene(0, 600)] }, KENH));
  const vals = JSON.parse(decode(html.match(/id="canh-nen-1"[\s\S]*?data-variable-values='([^']*)'/)[1]));
  assert.equal(vals.dai, 600);
  const comp = readFileSync(join(ROOT, "compositions/canh-nen.html"), "utf8");
  assert.doesNotMatch(comp, /var N = 40/);
  assert.match(comp, /v\.dai/);
});

test("media mẫu không bao giờ trùng tên media thật; --ghi-de chỉ ghi đè file mau-*", () => {
  for (const j of JOBS) assert.match(j.file, /^mau-/);
  assert.ok(JOBS.some((j) => j.file === "mau-loi.wav") && JOBS.some((j) => j.file === "mau-nhac.mp3"));
  assert.equal(canOverwrite("loi.wav"), false);
  assert.equal(canOverwrite("nhac.mp3"), false);
  assert.equal(canOverwrite("mau-loi.wav"), true);
  const sample = JSON.parse(readFileSync(join(ROOT, "data/cat.json"), "utf8"));
  assert.equal(sample.voice.src, "media/mau-loi.wav");
  assert.equal(sample.music.src, "media/mau-nhac.mp3");
});

test("khuôn không mang tên kênh thật", () => {
  const re = new RegExp(["(?<![\\p{L}\\p{N}_])T" + "i(?![\\p{L}\\p{N}_])", "F" + "WD", "U" + "40", "bảo " + "hiểm"].join("|"), "u");
  const skip = new Set(["media", "node_modules", ".hyperframes", "renders"]);
  const walk = (d) =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      if (skip.has(n)) return [];
      if (statSync(p).isDirectory()) return walk(p);
      return /\.(mjs|js|html|css|json|md|svg)$/.test(n) && n !== "gsap.min.js" ? [p] : [];
    });
  const hits = [];
  for (const f of walk(ROOT)) {
    readFileSync(f, "utf8").split("\n").forEach((l, i) => {
      if (re.test(l)) hits.push(`${relative(ROOT, f)}:${i + 1}: ${l.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(hits, []);
});

