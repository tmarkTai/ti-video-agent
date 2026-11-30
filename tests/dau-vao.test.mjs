import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { kiemDauVao } from "../scripts/lib/dau-vao.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

const QUY_DINH = "# Quy định\n\n## Cấm\n- a (nguồn)\n\n## Phải có\n- b\n\n## Phải xin duyệt trước\n- c\n\n## Chưa rõ\n- d\n";

/** Dựng một máy giả đã cài đủ; `sua(ctx)` cho phép làm thiếu một thứ trước khi kiểm. */
function may(sua = () => {}) {
  const home = mkdtempSync(join(tmpdir(), "va-dauvao-"));
  roots.push(home);
  const media = join(home, "Drive", "Media");
  const docs = join(home, "Drive", "tai-lieu");
  const va = join(home, "VideoAgent");
  const skills = join(home, ".claude", "skills");
  for (const d of [join(media, "Video thô"), join(docs, "nhac"), va, skills]) mkdirSync(d, { recursive: true });
  writeFileSync(join(docs, "ho-so-nhan-vat.md"), "# Hồ sơ nhân vật\n\nLộ mặt: chưa\n\n## Không kể\n- tên con\n");
  writeFileSync(join(docs, "quy-dinh-cong-ty.md"), QUY_DINH);
  writeFileSync(join(docs, "bang-phong-cach.md"), "# Bảng phong cách\n");
  writeFileSync(join(docs, "kenh.json"), JSON.stringify({ ten_kenh: "Bếp Nhà Hạnh", ten_nhan_vat: "Hạnh" }));
  writeFileSync(join(docs, "nhac", "tam_su.mp3"), "x");
  writeFileSync(join(docs, "nhac", "gon.mp3"), "y");
  writeFileSync(join(docs, "tu-nhay-cam.json"), "[]");
  writeFileSync(join(docs, "tuong-tac.json"), JSON.stringify({ tiktok: "@bepnhahanh", dashboard_url: "https://example.invalid/d" }));
  writeFileSync(join(va, "telegram.env"), "TELEGRAM_BOT_TOKEN=x\n");
  writeFileSync(join(va, "model.bin"), "m");
  for (const s of ["hyperframes", "hyperframes-core", "hyperframes-cli", "hyperframes-studio", "hyperframes-audio", "hyperframes-creative"]) mkdirSync(join(skills, s));
  for (const s of readdirSync(join(REPO, "skills"))) symlinkSync(join(REPO, "skills", s), join(skills, s));
  const config = {
    driveMedia: media, docsDir: docs, workDir: join(va, "work"), modelPath: join(va, "model.bin"), repoPath: REPO,
    sheetId: "abc123", phase: "lo_dien", tiktokMode: "thu_cong", postTimeTiktok: "20:00", postTimeFacebook: "12:00",
    facebookPageId: "111", composioFacebookAccount: "facebook_x", channelHashtag: "#bepnhahanh",
    bannedTerms: ["Công ty X"], sensitiveList: join(docs, "tu-nhay-cam.json"),
    telegram: { chatId: "42", tokenFile: join(va, "telegram.env") },
  };
  const ctx = { home, media, docs, va, skills, config };
  sua(ctx);
  const configPath = join(va, "config.json");
  if (ctx.config !== null) writeFileSync(configPath, JSON.stringify(ctx.config));
  return { ...ctx, configPath };
}
const thieu = (r) => r.muc.filter((m) => m.trang_thai === "thieu").map((m) => m.id);
const cli = (m, ...args) => spawnSync("node", [join(REPO, "scripts", "kiem-dau-vao.mjs"), "--config", m.configPath, ...args], { encoding: "utf8", env: { ...process.env, HOME: m.home } });

test("máy đã cài đủ: ok, không mục bắt buộc nào thiếu, trả về tên kênh chủ kênh đặt", () => {
  const m = may();
  const r = kiemDauVao({ configPath: m.configPath, home: m.home });
  assert.deepEqual(r.muc.filter((x) => x.trang_thai === "thieu" && x.bat_buoc).map((x) => x.id), []);
  assert.equal(r.ok, true);
  assert.equal(r.ten_kenh, "Bếp Nhà Hạnh");
});

test("mỗi mục có câu hỏi cho chủ kênh và bước ti-setup để làm", () => {
  const m = may();
  for (const x of kiemDauVao({ configPath: m.configPath, home: m.home }).muc) {
    assert.ok(x.hoi && x.hoi.length > 10, `${x.id}: thiếu câu hỏi`);
    assert.match(x.buoc, /^Bước \d+/, `${x.id}: thiếu bước`);
    assert.ok(["co", "thieu", "tu_kiem"].includes(x.trang_thai), x.id);
  }
});

test("config vừa tạo từ mẫu: không ok, liệt kê đủ các mục bắt buộc còn thiếu", () => {
  const m = may((c) => { c.config = JSON.parse(JSON.stringify(JSON.parse(require_example()))); });
  const r = kiemDauVao({ configPath: m.configPath, home: m.home });
  assert.equal(r.ok, false);
  for (const id of ["thu-muc-media", "thu-muc-tai-lieu", "sheet", "facebook", "hashtag", "tu-cam", "tu-nhay-cam", "telegram", "model-chep-loi", "ten-kenh", "ho-so-nhan-vat", "quy-dinh-cong-ty", "bang-phong-cach", "nhac-nen"]) assert.ok(thieu(r).includes(id), `phải báo thiếu ${id}`);
});
function require_example() { return spawnSync("cat", [join(REPO, "config.example.json")], { encoding: "utf8" }).stdout; }

test("tên kênh còn là tên mẫu của khuôn thì coi là chưa đặt", () => {
  const m = may((c) => writeFileSync(join(c.docs, "kenh.json"), JSON.stringify({ ten_kenh: "Kênh Mẫu Hư Cấu" })));
  const r = kiemDauVao({ configPath: m.configPath, home: m.home });
  assert.ok(thieu(r).includes("ten-kenh"));
  assert.equal(r.ok, false);
});

test("lộ mặt và cách đăng TikTok phải do chủ kênh chọn: thiếu trong config thì báo thiếu dù có giá trị mặc định", () => {
  const m = may((c) => { delete c.config.phase; delete c.config.tiktokMode; });
  const t = thieu(kiemDauVao({ configPath: m.configPath, home: m.home }));
  assert.ok(t.includes("lo-mat") && t.includes("cach-dang-tiktok"), t.join(","));
});

test("từ cấm trống thì báo thiếu", () => {
  const m = may((c) => { c.config.bannedTerms = []; });
  assert.ok(thieu(kiemDauVao({ configPath: m.configPath, home: m.home })).includes("tu-cam"));
});

test("quy định công ty thiếu một trong bốn mục thì báo thiếu và nói mục nào", () => {
  const m = may((c) => writeFileSync(join(c.docs, "quy-dinh-cong-ty.md"), QUY_DINH.replace("## Chưa rõ", "## Khác")));
  const x = kiemDauVao({ configPath: m.configPath, home: m.home }).muc.find((i) => i.id === "quy-dinh-cong-ty");
  assert.equal(x.trang_thai, "thieu");
  assert.match(x.ly_do, /Chưa rõ/);
});

test("hồ sơ nhân vật chưa có ô Không kể hoặc dòng Lộ mặt thì báo thiếu", () => {
  const m = may((c) => writeFileSync(join(c.docs, "ho-so-nhan-vat.md"), "# Hồ sơ\n\n## Bây giờ\n- x\n"));
  const x = kiemDauVao({ configPath: m.configPath, home: m.home }).muc.find((i) => i.id === "ho-so-nhan-vat");
  assert.equal(x.trang_thai, "thieu");
  assert.match(x.ly_do, /Không kể|Lộ mặt/);
});

test("thiếu một skill HyperFrames thì báo thiếu và nêu tên skill", () => {
  const m = may((c) => rmSync(join(c.skills, "hyperframes-audio"), { recursive: true }));
  const x = kiemDauVao({ configPath: m.configPath, home: m.home }).muc.find((i) => i.id === "skill-hyperframes");
  assert.equal(x.trang_thai, "thieu");
  assert.match(x.ly_do, /hyperframes-audio/);
});

test("phần chăm sóc kênh không bắt buộc: tuong-tac.json còn PLACEHOLDER thì báo thiếu nhưng vẫn ok", () => {
  const m = may((c) => writeFileSync(join(c.docs, "tuong-tac.json"), JSON.stringify({ tiktok: "@PLACEHOLDER" })));
  const r = kiemDauVao({ configPath: m.configPath, home: m.home });
  assert.ok(thieu(r).includes("cham-soc-kenh"));
  assert.equal(r.ok, true);
});

test("các kết nối máy không tự kiểm được nằm ở trạng thái tu_kiem, không tính là có", () => {
  const m = may();
  const ids = kiemDauVao({ configPath: m.configPath, home: m.home }).muc.filter((i) => i.trang_thai === "tu_kiem").map((i) => i.id);
  for (const id of ["ket-noi-google", "ket-noi-facebook", "claude-in-chrome", "tac-vu-dinh-ky", "dashboard"]) assert.ok(ids.includes(id), id);
});

test("lệnh: đủ thì mã 0 và in tên kênh của chủ kênh; thiếu thì mã 1 và in câu hỏi cần hỏi", () => {
  const du = cli(may());
  assert.equal(du.status, 0, du.stderr);
  assert.match(du.stdout, /Bếp Nhà Hạnh/);
  assert.match(du.stdout, /Đủ để lên kế hoạch/);
  const th = cli(may((c) => { c.config.bannedTerms = []; }));
  assert.equal(th.status, 1);
  assert.match(th.stdout, /Chưa đủ để lên kế hoạch/);
  assert.match(th.stdout, /tu-cam/);
  assert.match(th.stdout, /\?/);
});

test("lệnh --json in ra đúng một đối tượng JSON đọc được", () => {
  const r = cli(may(), "--json");
  const j = JSON.parse(r.stdout);
  assert.equal(j.ok, true);
  assert.ok(Array.isArray(j.muc) && j.muc.length >= 20);
});

test("lệnh: không có file cấu hình thì mã 2 và nói rõ", () => {
  const m = may((c) => { c.config = null; });
  const r = cli(m);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /config/i);
});

test("lệnh không ghi gì lên máy", () => {
  const m = may();
  const truoc = spawnSync("find", [m.home, "-type", "f"], { encoding: "utf8" }).stdout;
  cli(m);
  assert.equal(spawnSync("find", [m.home, "-type", "f"], { encoding: "utf8" }).stdout, truoc);
});

test("phần bài hình không bắt buộc: chưa có bộ dựng hình thì báo thiếu nhưng vẫn ok; có khuon.json thì coi là có", () => {
  const m = may();
  const r = kiemDauVao({ configPath: m.configPath, home: m.home });
  const x = r.muc.find((i) => i.id === "bai-hinh");
  assert.equal(x.trang_thai, "thieu");
  assert.equal(x.bat_buoc, false);
  assert.equal(r.ok, true);
  const m2 = may((c) => { const d = join(c.docs, "ho-so-kenh", "nhan-dien", "bo-dung-hinh"); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "khuon.json"), "{}"); });
  assert.equal(kiemDauVao({ configPath: m2.configPath, home: m2.home }).muc.find((i) => i.id === "bai-hinh").trang_thai, "co");
});

test("kết nối Canva là mục trợ lý tự kiểm và không bắt buộc", () => {
  const m = may();
  const x = kiemDauVao({ configPath: m.configPath, home: m.home }).muc.find((i) => i.id === "ket-noi-canva");
  assert.equal(x.trang_thai, "tu_kiem");
  assert.equal(x.bat_buoc, false);
});

test("lệnh --cau-hoi: chỉ in các câu cần hỏi chủ kênh, đánh số, mục bắt buộc trước, mã 0", () => {
  const m = may((c) => { c.config.bannedTerms = []; delete c.config.phase; });
  const r = cli(m, "--cau-hoi");
  assert.equal(r.status, 0, r.stderr);
  const dong = r.stdout.trim().split("\n");
  assert.match(dong[0], /^1\. /);
  assert.ok(dong.every((d) => /^\d+\. .+\?/.test(d)), r.stdout);
  assert.ok(r.stdout.includes("lộ mặt") && r.stdout.includes("không được xuất hiện"));
  const iBatBuoc = dong.findIndex((d) => d.includes("lộ mặt")), iTuyChon = dong.findIndex((d) => d.includes("(không bắt buộc)"));
  assert.ok(iTuyChon < 0 || iBatBuoc < iTuyChon, "mục bắt buộc đứng trước mục tuỳ chọn");
  assert.ok(!r.stdout.includes("Tên kênh do chủ kênh đặt"), "không in mục đã có");
});
