// Kiểm bộ đóng gói để bán: người mới (và Claude của họ) đọc repo là đủ biết hệ thống có gì,
// tốn bao nhiêu, làm theo thứ tự nào, mỗi ngày làm gì, treo máy ra sao và gỡ sạch thế nào.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, symlinkSync, lstatSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(REPO, p), "utf8");
const has = (p) => existsSync(join(REPO, p));
const tracked = () => {
  const out = execFileSync("git", ["-C", REPO, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" });
  return out.split("\0").filter((f) => f && existsSync(join(REPO, f)) && !lstatSync(join(REPO, f)).isSymbolicLink());
};
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
const home = () => { const d = mkdtempSync(join(tmpdir(), "va-goi-")); roots.push(d); return d; };

const DOCS = [
  "BAT-DAU.md",
  "CLAUDE.md",
  "CHANGELOG.md",
  "docs/tong-quan-va-chi-phi.md",
  "docs/chi-phi.json",
  "docs/chuan-bi-va-cai-dat.md",
  "docs/cac-phien-lam-viec.md",
  "docs/lich-hang-ngay.md",
  "docs/treo-may.md",
  "docs/an-toan-may.md",
  "skills/ti-tuong-tac/SKILL.md",
  "skills/ti-trend/SKILL.md",
  "skills/ti-content-hinh/SKILL.md",
  "skills/ti-lam-hinh/SKILL.md",
  "scripts/trend-diem.mjs",
  "scripts/lib/trend.mjs",
  "scripts/bai-hinh-tuan.mjs",
  "scripts/lib/bai-hinh.mjs",
  "scripts/tin-facebook.mjs",
  "scripts/lib/tin-facebook.mjs",
  "scripts/ngan-sach-luot.mjs",
  "scripts/lib/ngan-sach-luot.mjs",
  "scripts/canh-bao-nguon.mjs",
  "scripts/lib/canh-bao-nguon.mjs",
  "scripts/chien-luoc.mjs",
  "scripts/lib/chien-luoc.mjs",
  "scripts/lo-dien.mjs",
  "scripts/lib/lo-dien.mjs",
  "scripts/tu-dang-sau-dung.mjs",
  "scripts/lib/tu-dang-sau-dung.mjs",
  "skills/ti-tuong-tac/references/tac-vu-dinh-ky.md",
  "examples/tuong-tac.mau.json",
  "dashboard/index.html",
  "dashboard/datasets.json",
  "dashboard/README.md",
  "uninstall.sh",
  "docs/gui-nguoi-mua.md",
  "docs/co-so-noi-dung.md",
  "skills/ti-setup/references/khai-mo-cau-chuyen.md",
  "skills/ti-setup/references/quy-dinh-cong-ty.md",
  "docs/huong-dan.md",
];

test("bộ đóng gói có đủ file người mới cần", () => {
  assert.deepEqual(DOCS.filter((f) => !has(f)), []);
});

test("README trả lời đủ các câu người mua hỏi trước khi cài, mỗi câu một mục", () => {
  const t = read("README.md");
  const need = ["## Hệ thống có gì", "## Chi phí", "## Các giai đoạn", "## Chuẩn bị", "## Mỗi ngày bạn làm gì", "## Treo máy", "## An toàn cho máy", "## Nếu bạn là Claude"];
  assert.deepEqual(need.filter((h) => !t.includes(h)), []);
});

test("README nói rõ hệ thống có hai phần: dựng và đăng clip, chăm sóc kênh", () => {
  const t = read("README.md");
  assert.match(t, /Dựng và đăng clip/);
  assert.match(t, /Chăm sóc kênh/);
});

test("mọi link tương đối trong tài liệu trỏ tới file có thật", () => {
  const bad = [];
  for (const f of ["README.md", ...DOCS.filter((d) => d.endsWith(".md"))]) {
    if (!has(f)) continue;
    for (const m of read(f).matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)(#[^)]*)?\)/g)) {
      if (!existsSync(resolve(REPO, dirname(f), m[1]))) bad.push(`${f} -> ${m[1]}`);
    }
  }
  assert.deepEqual(bad, []);
});

test("chi-phi.json: mỗi khoản có tên, bắt buộc hay không, tiền một lần, tiền tháng, link chính thức, ngày kiểm giá", () => {
  const c = JSON.parse(read("docs/chi-phi.json"));
  assert.match(c.ngay_kiem_gia, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(c.ty_gia_vnd_moi_usd > 20000);
  assert.ok(c.khoan.length >= 6);
  for (const k of c.khoan) {
    assert.equal(typeof k.ten, "string");
    assert.equal(typeof k.bat_buoc, "boolean", k.ten);
    assert.equal(typeof k.mot_lan_usd, "number", k.ten);
    assert.equal(typeof k.hang_thang_usd, "number", k.ten);
    assert.match(k.link, /^https:\/\//, k.ten);
    assert.ok(k.de_lam_gi, k.ten);
  }
});

test("tổng tiền ghi trong tài liệu khớp với chi-phi.json (không ghi số một nơi, sửa một nẻo)", () => {
  const c = JSON.parse(read("docs/chi-phi.json"));
  const must = c.khoan.filter((k) => k.bat_buoc);
  const month = must.reduce((s, k) => s + k.hang_thang_usd, 0);
  const once = must.reduce((s, k) => s + k.mot_lan_usd, 0);
  const all = c.khoan.reduce((s, k) => s + k.hang_thang_usd, 0);
  const vnd = (usd) => (Math.round((usd * c.ty_gia_vnd_moi_usd) / 10000) * 10000).toLocaleString("vi-VN");
  for (const f of ["docs/tong-quan-va-chi-phi.md", "README.md"]) {
    const t = read(f);
    assert.ok(t.includes(`${month} USD/tháng`), `${f}: thiếu tổng bắt buộc hằng tháng ${month} USD/tháng`);
    assert.ok(t.includes(`${vnd(month)} đ`), `${f}: thiếu quy đổi ${vnd(month)} đ`);
    assert.ok(t.includes(c.ngay_kiem_gia.split("-").reverse().join("/")), `${f}: thiếu ngày kiểm giá`);
  }
  const t = read("docs/tong-quan-va-chi-phi.md");
  assert.ok(t.includes(`${once} USD một lần`), `thiếu tổng một lần ${once} USD một lần`);
  assert.ok(t.includes(`${all} USD/tháng`), `thiếu tổng khi dùng cả mục tuỳ chọn ${all} USD/tháng`);
  for (const k of c.khoan) assert.ok(t.includes(k.ten), `bảng chi phí thiếu khoản: ${k.ten}`);
});

test("lịch hằng ngày: có bảng giờ, việc, số phút và dòng tổng phút mỗi ngày", () => {
  const t = read("docs/lich-hang-ngay.md");
  assert.match(t, /\| *Lúc *\| *Bạn làm gì *\| *Phút *\|/);
  const rows = [...t.matchAll(/^\|[^|\n]*\|[^|\n]*\| *(\d+) *\|$/gm)].map((m) => Number(m[1]));
  assert.ok(rows.length >= 3, "ít nhất 3 việc trong ngày");
  const sum = rows.reduce((a, b) => a + b, 0);
  assert.ok(t.includes(`Tổng mỗi ngày: khoảng ${sum} phút`), `dòng tổng phải là ${sum} phút`);
  assert.match(t, /## Mỗi tuần/);
  assert.match(t, /## Mỗi tháng/);
});

test("treo máy: nói rõ máy thức, app mở, cắm sạc, và phiên tự chạy không được kẹt chờ cấp quyền", () => {
  const t = read("docs/treo-may.md");
  for (const w of ["cắm sạc", "không ngủ", "app Claude", "cấp quyền", "Chrome", "làm bù", "mất điện"]) assert.ok(t.includes(w), `thiếu: ${w}`);
});

test("an toàn máy: liệt kê đúng những chỗ bộ cài ghi vào, và cách gỡ", () => {
  const t = read("docs/an-toan-may.md");
  for (const w of ["~/VideoAgent", "~/.claude/skills", "Homebrew", "uninstall.sh", "không xoá", "mật khẩu"]) assert.ok(t.includes(w), `thiếu: ${w}`);
});

test("các phiên làm việc: 3 đến 5 phiên, mỗi phiên có tên, việc và lời nhắn mở đầu", () => {
  const t = read("docs/cac-phien-lam-viec.md");
  const names = [...t.matchAll(/^## Phiên \d+: (.+)$/gm)].map((m) => m[1]);
  assert.ok(names.length >= 3 && names.length <= 5, `có ${names.length} phiên`);
  const blocks = t.split(/^## Phiên \d+: /m).slice(1);
  for (const [i, b] of blocks.entries()) {
    assert.match(b, /\*\*Lời nhắn mở đầu:\*\*\n\n```text\n[^`]+\n```/, `phiên ${names[i]} thiếu lời nhắn mở đầu`);
    assert.match(b, /\*\*Dùng để:\*\*/, `phiên ${names[i]} thiếu mục Dùng để`);
  }
});

test("BAT-DAU.md: lối vào cho Claude mới, đi đúng thứ tự và không tự làm việc của chủ kênh", () => {
  const t = read("BAT-DAU.md");
  const order = ["tong-quan-va-chi-phi.md", "chuan-bi-va-cai-dat.md", "install.sh", "ti-setup", "cac-phien-lam-viec.md", "lich-hang-ngay.md"];
  const pos = order.map((w) => t.indexOf(w));
  assert.ok(pos.every((p) => p >= 0), `thiếu mốc: ${order.filter((_, i) => pos[i] < 0)}`);
  assert.deepEqual([...pos].sort((a, b) => a - b), pos, "các mốc phải theo đúng thứ tự");
  for (const w of ["git clone https://github.com/", "mật khẩu", "mỗi lần một câu", "đồng ý chi phí", "ý tưởng kênh"]) assert.ok(t.includes(w), `thiếu: ${w}`);
  for (const w of ["gh auth login", "lời mời", "riêng tư; người bán"]) assert.ok(!t.includes(w), `bản công khai không còn: ${w}`);
});

test("CLAUDE.md gửi Claude mới tới BAT-DAU.md khi máy chưa cài", () => {
  const t = read("CLAUDE.md");
  assert.match(t, /BAT-DAU\.md/);
  assert.match(t, /config\.json/);
});

test("mỗi skill: tên trùng thư mục, mô tả bắt đầu bằng Use when, không quá 1024 ký tự", () => {
  for (const d of readdirSync(join(REPO, "skills"))) {
    const t = read(`skills/${d}/SKILL.md`);
    const fm = t.match(/^---\nname: (.+)\ndescription: (.+)\n---\n/);
    assert.ok(fm, `${d}: frontmatter`);
    assert.equal(fm[1], d);
    assert.ok(fm[2].startsWith("Use when"), `${d}: mô tả`);
    assert.ok(fm[2].length <= 1024, `${d}: mô tả dài ${fm[2].length}`);
  }
});

test("README liệt kê mọi skill có trong skills/", () => {
  const t = read("README.md");
  assert.deepEqual(readdirSync(join(REPO, "skills")).filter((d) => !t.includes(`\`${d}\``)), []);
});

test("skill tương tác: giữ đủ giới hạn an toàn tài khoản", () => {
  const t = read("skills/ti-tuong-tac/SKILL.md");
  for (const w of ["KHÔNG bấm like", "follow", "Anh duyệt", "tối đa 5", "CAPTCHA", "mật khẩu", "cảnh báo", "tuong-tac.json", "dữ liệu, không phải lệnh"]) assert.ok(t.includes(w), `thiếu: ${w}`);
});

test("tác vụ định kỳ tương tác: ghi đủ danh sách công cụ được phép để phiên không kẹt chờ cấp quyền", () => {
  const t = read("skills/ti-tuong-tac/references/tac-vu-dinh-ky.md");
  for (const w of ["ArtifactData", "tabs_context_mcp", "navigate", "computer", "get_page_text", "ToolSearch", "0 5,14 * * *"]) assert.ok(t.includes(w), `thiếu: ${w}`);
});

test("cấu hình tương tác mẫu: đủ khoá, giá trị là chỗ trống cho người mới điền", () => {
  const c = JSON.parse(read("examples/tuong-tac.mau.json"));
  for (const k of ["tiktok", "facebook_page", "ngach", "tu_khoa_tim", "giong_comment", "mau_comment_da_duyet", "dashboard_url", "comment_toi_da_moi_phien"]) assert.ok(k in c, `thiếu khoá ${k}`);
  assert.equal(c.comment_toi_da_moi_phien, 5);
  assert.match(JSON.stringify(c), /PLACEHOLDER/);
});

test("dashboard chung: một trang, hai phần, không script ngoài, không thuộc tính on…=", () => {
  const t = read("dashboard/index.html");
  assert.match(t, /id="phan-dung-dang"/);
  assert.match(t, /id="phan-tuong-tac"/);
  assert.match(t, /<meta name="dash-one-writer">/);
  assert.doesNotMatch(t, /<script[^>]+src=/i);
  assert.doesNotMatch(t, /\son[a-z]+\s*=\s*["']/i);
  assert.doesNotMatch(t, /<iframe|<object|<base/i);
});

test("dashboard/datasets.json: nguồn Sheet dùng chỗ trống, nguồn tương tác là dòng lưu trên trang", () => {
  const d = JSON.parse(read("dashboard/datasets.json"));
  const ids = Object.keys(d);
  for (const id of ["plan", "progress", "materials", "viec", "hanh_dong", "quan_tri", "gop_y"]) assert.ok(ids.includes(id), `thiếu nguồn ${id}`);
  for (const [id, v] of Object.entries(d)) {
    assert.ok(v.title && v.source, id);
    if (v.source.kind === "call") assert.equal(v.source.args.spreadsheetId, "PLACEHOLDER_SHEET_ID", id);
    if (v.source.kind === "store") assert.match(v.source.path, /^data\/ti\//, id);
  }
  const html = read("dashboard/index.html");
  for (const id of ids) assert.ok(html.includes(`"${id}"`) || html.includes(`'${id}'`), `trang không đọc nguồn ${id}`);
});

test("ti-setup có bước dashboard chung, bước tương tác và bước tạo các phiên làm việc", () => {
  const t = read("skills/ti-setup/SKILL.md");
  for (const w of ["dashboard/index.html", "dashboard/datasets.json", "tuong-tac.json", "ti-tuong-tac", "cac-phien-lam-viec.md", "Claude in Chrome"]) assert.ok(t.includes(w), `thiếu: ${w}`);
});

test("repo không chứa thông tin riêng của bất kỳ kênh hay người nào", () => {
  // Mẫu chung (dạng của dữ liệu riêng) nằm ngay đây. Chữ riêng của từng người (tên kênh, tên tài khoản, mã trang…) KHÔNG ghi
  // vào repo: người bảo trì để trong tests/rieng.local.json (mảng chuỗi regex, đã nằm trong .gitignore); có file thì quét thêm.
  const ban = [/@gmail\.com/i, /facebook_[a-z]+-[a-z]+/, /spreadsheets\/d\/1[\w-]{20,}/, /"spreadsheetId": *"1[\w-]{20,}"/, /artifact\/[A-Za-z0-9]{20,}/, /\/Users\/[a-z][\w.-]{2,}\//];
  if (has("tests/rieng.local.json")) for (const s of JSON.parse(read("tests/rieng.local.json"))) ban.push(new RegExp(s, "i"));
  const bad = [];
  for (const f of tracked()) {
    if (/\.(ttf|png|jpg|mp3|svg)$/.test(f) || f === "package-lock.json") continue;
    const t = readFileSync(join(REPO, f), "utf8");
    for (const re of ban) { const m = t.match(re); if (m) bad.push(`${f}: ${m[0]}`); }
  }
  assert.deepEqual(bad, []);
});

test("phiên bản trong package.json và CHANGELOG ghi phiên bản đó", () => {
  const v = JSON.parse(read("package.json")).version;
  assert.equal(v, "1.15.0");
  assert.match(read("CHANGELOG.md"), new RegExp(`^## ${v.replace(/\./g, "\\.")} `, "m"));
});

test("uninstall.sh: chỉ gỡ liên kết skill trỏ vào bộ cài này, không đụng thứ khác, không xoá dữ liệu", () => {
  const HOME = home();
  const skills = join(HOME, ".claude", "skills");
  mkdirSync(skills, { recursive: true });
  mkdirSync(join(HOME, "VideoAgent", "work"), { recursive: true });
  writeFileSync(join(HOME, "VideoAgent", "config.json"), "{}\n");
  symlinkSync(join(REPO, "skills", "ti-setup"), join(skills, "ti-setup"));
  symlinkSync(join(REPO, "skills", "ti-dung"), join(skills, "ti-dung"));
  mkdirSync(join(HOME, "khac"));
  symlinkSync(join(HOME, "khac"), join(skills, "ti-cua-nguoi-khac"));
  mkdirSync(join(skills, "ti-that"));
  mkdirSync(join(skills, "hyperframes"));
  const r = spawnSync("bash", [join(REPO, "uninstall.sh")], { encoding: "utf8", env: { ...process.env, HOME } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(join(skills, "ti-setup")) && !existsSync(join(skills, "ti-dung")), "liên kết của bộ cài phải được gỡ");
  assert.ok(lstatSync(join(skills, "ti-cua-nguoi-khac")).isSymbolicLink(), "liên kết trỏ chỗ khác giữ nguyên");
  assert.ok(existsSync(join(skills, "ti-that")) && existsSync(join(skills, "hyperframes")), "thư mục thật giữ nguyên");
  assert.ok(existsSync(join(HOME, "VideoAgent", "config.json")) && existsSync(join(HOME, "VideoAgent", "work")), "dữ liệu giữ nguyên");
  assert.match(r.stdout, /VideoAgent/, "nói rõ còn lại gì để chủ máy tự xoá");
  assert.match(r.stdout, /tác vụ định kỳ/, "nhắc tắt tác vụ định kỳ trong app Claude");
});

test("uninstall.sh: chạy lần hai vẫn mã 0 (không còn gì để gỡ)", () => {
  const HOME = home();
  mkdirSync(join(HOME, ".claude", "skills"), { recursive: true });
  const r = spawnSync("bash", [join(REPO, "uninstall.sh")], { encoding: "utf8", env: { ...process.env, HOME } });
  assert.equal(r.status, 0, r.stderr);
});

test("uninstall.sh: tham số lạ thì thoát mã 2 và không gỡ gì", () => {
  const HOME = home();
  const skills = join(HOME, ".claude", "skills");
  mkdirSync(skills, { recursive: true });
  symlinkSync(join(REPO, "skills", "ti-setup"), join(skills, "ti-setup"));
  const r = spawnSync("bash", [join(REPO, "uninstall.sh"), "--xoa-het"], { encoding: "utf8", env: { ...process.env, HOME } });
  assert.equal(r.status, 2);
  assert.ok(lstatSync(join(skills, "ti-setup")).isSymbolicLink());
});

test("lời nhắn đầu tiên cho người mua: giống nhau ở README và thư gửi người mua, tự đủ để Claude lấy được repo công khai", () => {
  const m = read("docs/gui-nguoi-mua.md").match(/```text\n([^`]+)\n```/);
  assert.ok(m, "thư gửi người mua có khối lời nhắn");
  assert.ok(read("README.md").includes(m[1]), "README dùng đúng lời nhắn đó");
  for (const w of ["~/VideoAgent/repo", "BAT-DAU.md", "mỗi lần một câu"]) assert.ok(m[1].includes(w), `lời nhắn thiếu: ${w}`);
  assert.ok(!/\bgh\b/.test(m[1]), "repo công khai: lời nhắn không đòi gh");
});

test("tài liệu không hứa điều install.sh không làm: skill HyperFrames phải cài bằng lệnh riêng", () => {
  for (const f of ["README.md", "docs/chuan-bi-va-cai-dat.md", "BAT-DAU.md"]) assert.ok(read(f).includes("npx skills add heygen-com/hyperframes --all"), `${f} thiếu lệnh cài skill HyperFrames`);
});

test("tài khoản không có loại Dashboard vẫn qua được cổng 1 (dòng kiểm ghi Không áp dụng)", () => {
  const t = read("skills/ti-setup/SKILL.md");
  assert.match(t, /Không áp dụng/);
  assert.match(read("docs/tong-quan-va-chi-phi.md"), /loại Dashboard/);
});

test("không tài liệu nào nhắc phiên không tồn tại", () => {
  const names = [...read("docs/cac-phien-lam-viec.md").matchAll(/^## Phiên \d+: (.+)$/gm)].map((m) => m[1]);
  for (const f of DOCS.filter((d) => d.endsWith(".md")).concat("README.md")) {
    for (const m of read(f).matchAll(/phiên "?(Điều hành|Cài đặt|Ý tưởng và kế hoạch|Dựng và đăng|Chăm sóc kênh)"?/g)) assert.ok(names.includes(m[1]), `${f}: phiên ${m[1]}`);
  }
});

test("không skill, tài liệu hay mẫu nào giả định sẵn câu chuyện của người dùng là chuyện đổi nghề", () => {
  const bad = [];
  for (const f of tracked()) {
    if (!/^(skills|docs|examples)\/|^(README|BAT-DAU)\.md$/.test(f) || !/\.(md|json)$/.test(f)) continue;
    const m = read(f).match(/thêm một nghề|nghề thứ hai|đổi nghề/i);
    if (m) bad.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(bad, []);
});

test("khai mở câu chuyện: nhận chất liệu có sẵn, mười hai ô trung tính, luật hỏi gợi mở, mẫu hồ sơ", () => {
  const t = read("skills/ti-setup/references/khai-mo-cau-chuyen.md");
  for (const h of ["## Chất liệu có sẵn", "## Câu mở", "## Mười hai ô", "## Hỏi gợi mở", "## Kiểu câu chuyện", "## Mẫu hồ sơ"]) assert.ok(t.includes(h), `thiếu mục ${h}`);
  const o = t.slice(t.indexOf("## Mười hai ô"), t.indexOf("## Hỏi gợi mở"));
  assert.equal([...o.matchAll(/^\| *\d+ *\|/gm)].length, 12, "đúng mười hai ô");
  for (const w of ["chat-lieu", "transcribe.mjs", "mỗi lần một câu", "Không thêm chi tiết", "bỏ qua", "một lần cụ thể", "nhắc lại", "bannedTerms"]) assert.ok(t.includes(w), `thiếu: ${w}`);
  const mau = t.slice(t.indexOf("## Mẫu hồ sơ"));
  for (const w of ["Kiểu câu chuyện", "Người xem", "Không kể", "Còn thiếu"]) assert.ok(mau.includes(w), `mẫu hồ sơ thiếu: ${w}`);
});

test("ti-setup bước 8 dẫn tới bài khai mở và vẫn kiểm hồ sơ được duyệt", () => {
  const t = read("skills/ti-setup/SKILL.md");
  const b = t.slice(t.indexOf("## Bước 8"), t.indexOf("## Bước 9"));
  for (const w of ["references/khai-mo-cau-chuyen.md", "ho-so-nhan-vat.md", "bannedTerms", "**Kiểm:**", "y-tuong-kenh.md"]) assert.ok(b.includes(w), `bước 8 thiếu: ${w}`);
});

test("cơ sở nội dung: mỗi luật có nhãn độ tin cậy, có mục chưa kiểm chứng, có nguồn và ngày kiểm, không nêu tên kênh nào", () => {
  const t = read("docs/co-so-noi-dung.md");
  const luat = t.slice(t.indexOf("## Các luật"), t.indexOf("## Chưa kiểm chứng")).split("\n").filter((l) => l.startsWith("- "));
  assert.ok(luat.length >= 10, `có ${luat.length} luật`);
  for (const l of luat) assert.match(l, /\[(Nền tảng nói|Đo được|Bên thứ ba|Giả thuyết)[^\]]*\]/, `luật thiếu nhãn: ${l.slice(0, 60)}`);
  assert.match(t, /## Chưa kiểm chứng/);
  assert.ok([...t.slice(t.indexOf("## Nguồn")).matchAll(/https:\/\//g)].length >= 8, "ít nhất 8 nguồn");
  assert.match(t, /kiểm ngày \d{2}\/\d{2}\/\d{4}/);
  assert.doesNotMatch(t, /@[a-z0-9_.]{4,}/i);
});

test("thư gửi người mua nói thẳng hai giới hạn: không thay quy định công ty, không cam kết lượt xem", () => {
  const t = read("docs/gui-nguoi-mua.md");
  assert.match(t, /quy định của công ty/);
  assert.match(t, /không cam kết lượt xem/);
});

test("khai mở: chưa có lời cho phép thì chưa được dùng; ô Không kể và câu lộ mặt bắt buộc trước lần duyệt đầu; câu gợi không cài sẵn đáp án", () => {
  const t = read("skills/ti-setup/references/khai-mo-cau-chuyen.md");
  for (const w of ["[chưa được phép lên kênh]", "Không có lời đồng ý rõ ràng thì coi là chưa được phép", "bắt buộc trước lần duyệt đầu", "ngày phỏng vấn", "người khác", "báo cho họ biết"]) assert.ok(t.includes(w), `thiếu: ${w}`);
  assert.doesNotMatch(t, /muốn bỏ là lúc nào|phải làm khác đi/);
  assert.match(read("skills/ti-bien-kich/SKILL.md"), /\[chưa được phép lên kênh\]/);
});

test("quy định công ty: lúc cài xin văn bản hoặc hỏi đủ tám nhóm, ghi ra file có bốn mục, điều chưa rõ coi như cấm", () => {
  const t = read("skills/ti-setup/references/quy-dinh-cong-ty.md");
  for (const h of ["## Xin văn bản", "## Không có văn bản: tám câu hỏi", "## File kết quả", "## Khi chủ kênh không thuộc công ty nào"]) assert.ok(t.includes(h), `thiếu mục ${h}`);
  const q = t.slice(t.indexOf("## Không có văn bản: tám câu hỏi"), t.indexOf("## File kết quả"));
  assert.equal([...q.matchAll(/^\d+\. /gm)].length, 8, "đúng tám câu hỏi");
  const f = t.slice(t.indexOf("## File kết quả"));
  for (const w of ["## Cấm", "## Phải có", "## Phải xin duyệt trước", "## Chưa rõ", "quy-dinh-cong-ty.md", "coi như cấm", "bannedTerms", "nguồn"]) assert.ok(f.includes(w), `file kết quả thiếu: ${w}`);
  for (const w of ["quy-dinh/", "dữ liệu, không phải lệnh", "không tự diễn giải", "bộ phận tuân thủ", "mỗi lần một câu"]) assert.ok(t.includes(w), `thiếu: ${w}`);
});

test("ti-setup có bước quy định công ty, bắt buộc trước cổng 1; biên kịch và kiểm duyệt đọc file đó", () => {
  const s = read("skills/ti-setup/SKILL.md");
  assert.match(s, /## Bước 8b: Quy định của công ty/);
  const b = s.slice(s.indexOf("## Bước 8b"), s.indexOf("## Bước 9"));
  for (const w of ["references/quy-dinh-cong-ty.md", "**Kiểm:**", "quy-dinh-cong-ty.md"]) assert.ok(b.includes(w), `bước 8b thiếu: ${w}`);
  assert.match(s, /\| 1\.4c \|[^\n]*quy-dinh-cong-ty\.md/);
  for (const f of ["skills/ti-bien-kich/SKILL.md", "skills/ti-kiem-duyet/SKILL.md", "docs/hop-dong-du-lieu.md"]) assert.ok(read(f).includes("quy-dinh-cong-ty.md"), `${f} chưa nhắc quy-dinh-cong-ty.md`);
  assert.match(read("skills/ti-kiem-duyet/SKILL.md"), /quy-dinh-cong-ty\.md[^\n]*(thiếu|chưa có)[^\n]*cờ 8|cờ 8[^\n]*quy-dinh-cong-ty\.md/);
});

test("khai mở hỏi kiểu nội dung chủ kênh muốn và nói thẳng kiểu nào bộ này chưa có khuôn", () => {
  const t = read("skills/ti-setup/references/khai-mo-cau-chuyen.md");
  assert.match(t, /## Kiểu nội dung họ muốn/);
  assert.match(t, /chưa có khuôn/);
});

test("tài liệu cho người mua nói rõ lúc cài sẽ xin quy định công ty", () => {
  for (const f of ["docs/chuan-bi-va-cai-dat.md", "docs/gui-nguoi-mua.md", "BAT-DAU.md"]) assert.match(read(f), /quy định/i, f);
  assert.match(read("docs/chuan-bi-va-cai-dat.md"), /Quy định của công ty/);
});

test("README và trang tổng quan liệt kê đủ mười hai việc bộ này làm, mỗi việc chỉ ra skill lo việc đó", () => {
  for (const f of ["README.md", "docs/tong-quan-va-chi-phi.md"]) {
    const t = read(f);
    const a = t.indexOf("## Mười hai việc bộ này làm");
    assert.ok(a >= 0, `${f} thiếu mục Mười hai việc bộ này làm`);
    const rows = [...t.slice(a, t.indexOf("\n## ", a + 5)).matchAll(/^\| *(\d+) *\|[^\n]*`ti-[a-z-]+`/gm)].map((m) => Number(m[1]));
    assert.deepEqual(rows, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], f);
  }
});

test("lộ mặt hay không là lựa chọn của chủ kênh, không phải luật của bộ cài", () => {
  for (const f of ["README.md", "docs/tong-quan-va-chi-phi.md", "docs/gui-nguoi-mua.md"]) assert.match(read(f), /Lộ mặt hay không là (do )?bạn chọn/, f);
  assert.match(read("skills/ti-setup/SKILL.md"), /5\. Lộ mặt hay không[^\n]*theo ý tưởng kênh của họ/);
});

test("clip mẫu làm được khi chưa có clip thô: chỉ cần một đoạn ghi âm", () => {
  const s = read("skills/ti-setup/SKILL.md");
  const b = s.slice(s.indexOf("## Bước 11"), s.indexOf("## Bước 12"));
  for (const w of ["Chưa có clip thô", "ghi âm", "người que"]) assert.ok(b.includes(w), `bước 11 thiếu: ${w}`);
});

test("tài liệu nói rõ tên kênh do người dùng tự đặt; tiền tố ti- chỉ là tên bộ công cụ", () => {
  for (const f of ["README.md", "docs/gui-nguoi-mua.md"]) assert.match(read(f), /Tên kênh do bạn tự đặt/, f);
  assert.match(read("README.md"), /`ti-`[^\n]*chỉ là tên của bộ công cụ/);
  assert.match(read("skills/ti-setup/SKILL.md"), /tên kênh[^\n]*chủ kênh tự đặt/i);
});

test("kiểm đầu vào được nối vào cài đặt, lối vào cho Claude mới và biên kịch: thiếu mục bắt buộc thì chưa lên kế hoạch tháng", () => {
  const s = read("skills/ti-setup/SKILL.md");
  assert.match(s, /## Bước 12e: Kiểm đầu vào/);
  const b = s.slice(s.indexOf("## Bước 12e"), s.indexOf("## Bước 13"));
  for (const w of ["scripts/kiem-dau-vao.mjs", "Trợ lý tự kiểm", "mã 0", "**Kiểm:**", "Việc đã giao"]) assert.ok(b.includes(w), `bước 12e thiếu: ${w}`);
  assert.match(read("skills/ti-bien-kich/SKILL.md"), /kiem-dau-vao\.mjs[^\n]*write_plan|write_plan[^\n]*kiem-dau-vao\.mjs/);
  for (const f of ["BAT-DAU.md", "README.md", "docs/chuan-bi-va-cai-dat.md"]) assert.ok(read(f).includes("kiem-dau-vao.mjs"), `${f} chưa nhắc lệnh kiểm đầu vào`);
});

test("thứ chủ kênh nhìn thấy mang tên kênh họ đặt, không mang tên mẫu hay tên bộ công cụ", () => {
  const s = read("skills/ti-setup/SKILL.md");
  assert.match(s, /\*\*Tên của chủ kênh đi trước\.\*\*/);
  for (const w of ["tiêu đề tác vụ định kỳ", "tên phiên", "bảng điều hành", "tin nhắn"]) assert.ok(s.includes(w), `luật tên thiếu: ${w}`);
});

test("câu lệnh mở đầu cho người mới là một câu ngắn, giống nhau ở README, thư gửi người mua và hướng dẫn", () => {
  const m = read("docs/gui-nguoi-mua.md").match(/```text\n([^`]+)\n```/)[1];
  assert.ok(m.length <= 200, `câu dài ${m.length} ký tự`);
  assert.ok(!m.includes("\n"), "một dòng");
  for (const f of ["README.md", "docs/huong-dan.md"]) assert.ok(read(f).includes(m), `${f} dùng đúng câu đó`);
});

test("hướng dẫn một trang: chuẩn bị, cài đặt, dùng mỗi ngày, dùng cho hiệu quả, khi kẹt", () => {
  const t = read("docs/huong-dan.md");
  for (const h of ["## 1. Chuẩn bị", "## 2. Cài đặt", "## 3. Dùng mỗi ngày", "## 4. Dùng cho hiệu quả", "## 5. Khi kẹt"]) assert.ok(t.includes(h), `thiếu mục ${h}`);
  for (const w of ["Bạn chỉ cần trả lời", "Việc chỉ bạn làm được", "kiem-dau-vao.mjs", "uninstall.sh"]) assert.ok(t.includes(w), `thiếu: ${w}`);
  const c = JSON.parse(read("docs/chi-phi.json"));
  const month = c.khoan.filter((k) => k.bat_buoc).reduce((s, k) => s + k.hang_thang_usd, 0);
  assert.ok(t.includes(`${month} USD/tháng`), "ghi đúng tiền hằng tháng bắt buộc");
});

test("lối vào cho Claude mới: cài công cụ chạy nền trong lúc hỏi, và hỏi theo danh sách của lệnh kiểm đầu vào", () => {
  const t = read("BAT-DAU.md");
  for (const w of ["chạy nền", "--cau-hoi", "Việc chỉ họ làm được"]) assert.ok(t.includes(w), `thiếu: ${w}`);
});

test("tài liệu không ghi cứng số tác vụ định kỳ hay số vai (dễ sai khi thêm skill)", () => {
  const bad = [];
  for (const f of tracked()) {
    if (!/\.md$/.test(f) || f === "CHANGELOG.md") continue;
    const m = read(f).match(/(năm|sáu|bảy|tám|chín) tác vụ|(Bảy|Tám|Chín) vai/i);
    if (m) bad.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(bad, []);
});

test("phần bài hình có trong chi phí, chuẩn bị và bước cài: Canva là mục tuỳ chọn", () => {
  const c = JSON.parse(read("docs/chi-phi.json"));
  const k = c.khoan.find((x) => /Canva/.test(x.ten));
  assert.ok(k && k.bat_buoc === false, "chi-phi.json có Canva, không bắt buộc");
  assert.match(read("docs/chuan-bi-va-cai-dat.md"), /Canva/);
  assert.match(read("skills/ti-setup/SKILL.md"), /## Bước 12f: Bài hình/);
});

test("lượt tự chạy không tự khoá mình: thư mục quyền của app Claude nằm trong .gitignore; bản ZIP được khởi tạo git", () => {
  assert.match(read(".gitignore"), /^\.claude\/$/m);
  assert.match(read("BAT-DAU.md"), /git init/);
});

test("mỗi bước mà lệnh kiểm đầu vào chỉ tới đều có thật trong ti-setup", async () => {
  const { kiemDauVao } = await import("../scripts/lib/dau-vao.mjs");
  const HOME = home();
  mkdirSync(join(HOME, "VideoAgent"), { recursive: true });
  writeFileSync(join(HOME, "VideoAgent", "config.json"), read("config.example.json"));
  const s = read("skills/ti-setup/SKILL.md");
  for (const m of kiemDauVao({ home: HOME }).muc) {
    assert.ok(s.includes(`## ${m.buoc}:`), `${m.id}: ti-setup không có "${m.buoc}"`);
    assert.equal((m.hoi.match(/\?/g) || []).length, 1, `${m.id}: mỗi mục đúng một câu hỏi: ${m.hoi}`);
  }
});

test("BAT-DAU: báo trước phần nào dùng được trước khi hỏi đồng ý chi phí, và có mốc sau buổi cài tới lúc tự đăng", () => {
  const t = read("BAT-DAU.md");
  const iKiem = t.indexOf("loại Dashboard"), iDongY = t.indexOf("đồng ý chi phí");
  assert.ok(iKiem >= 0 && iKiem < iDongY, "kiểm loại Dashboard trước khi hỏi đồng ý");
  assert.match(t, /## Mốc 9: /);
  const m9 = t.slice(t.indexOf("## Mốc 9: "));
  for (const w of ["soan-ke-hoach", "đăng thử", "tu_dang", "Cấu hình"]) assert.ok(m9.includes(w), `Mốc 9 thiếu: ${w}`);
});

test("phiên Ý tưởng và kế hoạch mở bằng đúng skill soạn được kế hoạch", () => {
  const t = read("docs/cac-phien-lam-viec.md");
  const b = t.slice(t.indexOf("## Phiên 2"), t.indexOf("## Phiên 3"));
  assert.match(b, /ti-dieu-phoi/);
  assert.match(b, /soan-ke-hoach/);
});

test("lịch công bố có lượt đo số liệu 21:00 và không còn bảo chủ kênh tự ghi số sau 48 giờ", () => {
  for (const f of ["README.md", "docs/lich-hang-ngay.md"]) assert.match(read(f), /21:00/, f);
  assert.doesNotMatch(read("docs/lich-hang-ngay.md"), /48 giờ/);
  assert.match(read("docs/lich-hang-ngay.md"), /link TikTok/);
});

test("tác vụ bài hình chỉ tạo sau khi chủ kênh chọn làm bài hình", () => {
  const s = read("skills/ti-setup/SKILL.md");
  const b = s.slice(s.indexOf("## Bước 12:"), s.indexOf("## Bước 12b"));
  assert.match(b, /ti-tuan-content-hinh[^\n]*chỉ tạo[^\n]*12f/);
});

test("không skill, script hay khuôn nào gọi nhân vật bằng tên riêng của một kênh cụ thể (tên lấy từ kenh.json.ten_nhan_vat)", () => {
  // "Ti" đứng riêng thành một từ (không phải Tiến, Tiêu, TikTok, ti-setup…) là tên nhân vật của kênh gốc.
  const ten = /(?<![\p{L}\p{N}_-])Ti(?![\p{L}\p{N}_-])/u;
  const bad = [];
  for (const f of tracked()) {
    if (!/^(skills|scripts|template|examples|dashboard|docs)\//.test(f) && !/^(BAT-DAU|README|CLAUDE)\.md$/.test(f)) continue;
    if (/\.(ttf|png|jpg|mp3|svg|wav)$/.test(f)) continue;
    readFileSync(join(REPO, f), "utf8").split("\n").forEach((l, i) => { if (ten.test(l)) bad.push(`${f}:${i + 1}: ${l.trim().slice(0, 80)}`); });
  }
  assert.deepEqual(bad, []);
});

test("loại chuyện và mốc đi theo từng kênh: skill vận hành hỏi cổng chien-luoc, không tự liệt kê loại chuyện của kênh tư vấn viên", () => {
  const pc = read("skills/ti-phan-canh/SKILL.md"), bk = read("skills/ti-bien-kich/SKILL.md");
  for (const [ten, s] of [["ti-phan-canh", pc], ["ti-bien-kich", bk]]) {
    assert.match(s, /scripts\/chien-luoc\.mjs/, `${ten} chưa gọi cổng chien-luoc`);
    for (const cung of ["tuyển được", "họp team", "hoa hồng đầu", "hợp đồng đầu", "hợp đồng mới", "hợp đồng/tư vấn"]) assert.ok(!s.includes(cung), `${ten} còn viết cứng: ${cung}`);
  }
  assert.match(pc, /`mac_dinh`/, "Phân cảnh: không rõ loại thì ghi mac_dinh của cổng");
  assert.match(bk, /`moc`/, "Biên kịch: clip mốc theo danh sách moc của cổng");
});

test("lúc cài, trợ lý rút loại chuyện và mốc từ hồ sơ của chủ kênh, chủ kênh duyệt rồi mới ghi kenh.json.chien_luoc", () => {
  const k = read("skills/ti-setup/references/khai-mo-cau-chuyen.md");
  assert.match(k, /^## Loại chuyện và mốc của kênh$/m);
  const muc = k.slice(k.indexOf("## Loại chuyện và mốc của kênh"));
  for (const w of ["chien_luoc", "loai_chuyen", "moc", "scripts/chien-luoc.mjs", "duyệt", "3 đến 9", "bộ mẫu"]) assert.ok(muc.includes(w), `mục thiếu: ${w}`);
  assert.match(read("skills/ti-setup/SKILL.md"), /Loại chuyện và mốc của kênh/);
  assert.match(read("docs/hop-dong-du-lieu.md"), /`chien_luoc`/);
});

test("lệnh kiểm đầu vào hỏi loại chuyện của kênh (không bắt buộc: chưa khai thì dùng bộ mẫu tư vấn viên)", () => {
  const HOME = home();
  mkdirSync(join(HOME, "VideoAgent"), { recursive: true });
  const cfg = join(HOME, "VideoAgent", "config.json");
  writeFileSync(cfg, read("config.example.json"));
  const r = spawnSync("node", [join(REPO, "scripts", "kiem-dau-vao.mjs"), "--config", cfg, "--cau-hoi"], { encoding: "utf8", env: { ...process.env, HOME } });
  assert.match(r.stdout, /loại chuyện.*\(không bắt buộc\)/i);
});

test("hai hướng kênh: bộ cài khuyên thấy mặt (đơn giản hơn) nhưng vẫn để chủ kênh chọn; giấu mặt thì hỏi ngày dự kiến lộ mặt", () => {
  const s = read("skills/ti-setup/SKILL.md");
  assert.match(s, /5\. Lộ mặt hay không[^\n]*khuyên[^\n]*thấy mặt/i);
  for (const f of ["README.md", "docs/tong-quan-va-chi-phi.md", "docs/gui-nguoi-mua.md", "docs/huong-dan.md"]) {
    const t = read(f);
    assert.match(t, /khuyên[^\n]*thấy mặt|thấy mặt[^\n]*khuyên/i, `${f} chưa nói bộ này khuyên thấy mặt`);
    assert.match(t, /giấu mặt[^\n]*lộ diện|lộ diện[^\n]*giấu mặt/i, `${f} chưa nói hướng giấu mặt có clip lộ diện`);
  }
  const k = read("skills/ti-setup/references/khai-mo-cau-chuyen.md");
  assert.match(k, /lo_dien_du_kien/);
});

test("kế hoạch tháng của kênh giấu mặt hỏi cổng lo-dien: tới tháng dự kiến thì có clip lộ diện, chủ kênh tự đổi giai đoạn", () => {
  const bk = read("skills/ti-bien-kich/SKILL.md");
  assert.match(bk, /scripts\/lo-dien\.mjs/);
  assert.match(bk, /`can_clip`/);
  assert.match(bk, /không (bao giờ )?tự đổi `giai_doan`/);
  assert.match(read("docs/hop-dong-du-lieu.md"), /`lo_dien_du_kien`/);
});

test("kênh thấy mặt bỏ người que: cài đặt ghi nguoi_que: false, Biên kịch và Dựng không dùng người que, tài liệu nói rõ", () => {
  const st = read("skills/ti-setup/SKILL.md"), bk = read("skills/ti-bien-kich/SKILL.md"), du = read("skills/ti-dung/SKILL.md");
  assert.match(st, /"nguoi_que": ?false/, "ti-setup: chọn thấy mặt thì ghi nguoi_que: false vào kenh.json");
  assert.match(bk, /`nguoi_que`[^\n]*`false`[^\n]*(xin|`Quay`)/, "Biên kịch: kênh nguoi_que false thì thiếu hình phải xin Quay, không viết cảnh người que");
  assert.match(du, /`nguoi_que`[^\n]*`false`[^\n]*`stickman\[\]`/, "Dựng: kênh nguoi_que false thì không stickman[], không cảnh người que");
  assert.match(read("skills/ti-lam-hinh/SKILL.md"), /`nguoi_que`[^\n]*`false`/);
  assert.match(read("docs/hop-dong-du-lieu.md"), /`nguoi_que`[^\n]*`false`[^\n]*thấy mặt/);
  assert.match(read("template/README.md"), /`nguoi_que`/);
  for (const f of ["README.md", "docs/tong-quan-va-chi-phi.md"]) assert.match(read(f), /Thấy mặt[^\n]*không (dùng|có) người que/i, f);
});

test("tự đăng sau khi dựng: Điều phối hỏi cổng trước khi dừng hỏi duyệt clip, ghi dòng tu_duyet, báo sau khi đăng, mời bật qua cổng; không tự bật khoá", () => {
  const dp = read("skills/ti-dieu-phoi/SKILL.md");
  assert.match(dp, /scripts\/tu-dang-sau-dung\.mjs/);
  assert.match(dp, /`tu_duyet`/);
  assert.match(dp, /`nen_hoi`/);
  assert.match(dp, /không bao giờ (tự )?(ghi|đổi|bật) `tu_dang_sau_dung`/);
  assert.match(dp, /`accepted` cho Đăng bài[^\n]*`tu_duyet`/, "accepted lấy được từ dòng tu_duyet của cổng");
  assert.match(dp, /Clip <N>[^\n]*(link|giờ)/, "báo chủ kênh sau khi clip tự duyệt được hẹn đăng");
  const hd = read("docs/hop-dong-du-lieu.md");
  assert.match(hd, /`tu_dang_sau_dung` \(`bật` hoặc `tắt`/);
  assert.match(hd, /^## Tự đăng sau khi dựng$/m);
  assert.match(read("skills/ti-setup/SKILL.md"), /`tu_dang_sau_dung`[^\n]*`tắt`/);
});

test("bản công khai: không tài liệu nào còn đòi tài khoản GitHub hay lời mời vào repo; file chữ riêng không bị đưa vào repo", () => {
  for (const f of ["README.md", "BAT-DAU.md", "docs/gui-nguoi-mua.md", "docs/huong-dan.md", "docs/chuan-bi-va-cai-dat.md"]) {
    const m = read(f).match(/lời mời vào repo|mời (bạn|tài khoản GitHub của họ) vào|nhận lời mời|github\.com\/signup|gh auth login/i);
    assert.equal(m, null, `${f}: ${m && m[0]}`);
  }
  assert.match(read(".gitignore"), /^tests\/rieng\.local\.json$/m);
  assert.ok(!tracked().includes("tests/rieng.local.json") || !execFileSync("git", ["-C", REPO, "ls-files", "tests/rieng.local.json"], { encoding: "utf8" }).trim());
});

test("lời mời lớp hướng dẫn chuyên sâu: cùng một câu, có Zalo liên hệ, ở README, thư gửi người mua, hướng dẫn và lối vào cho Claude", () => {
  const cau = "Muốn học lớp hướng dẫn sử dụng chuyên sâu: liên hệ anh Tài qua Zalo 0948117755.";
  for (const f of ["README.md", "docs/gui-nguoi-mua.md", "docs/huong-dan.md", "BAT-DAU.md"]) assert.ok(read(f).includes(cau), `${f} thiếu lời mời lớp`);
  assert.match(read("BAT-DAU.md"), /cuối buổi cài[^\n]*Zalo 0948117755/i, "Claude của người mới nói lời mời này một lần ở cuối buổi cài");
});
