import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeWord, loadList, scanTranscript, scanCaptionGroups, scanText, scan, maskCaptionText, stopsClip, classifyReviewHits, GAP_ACROSS_SEGMENTS, PAD_BEFORE, PAD_AFTER } from "../scripts/lib/sensitive.mjs";
import { loadConfig } from "../scripts/lib/config.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "sensitive-scan.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
function tmp() { const d = mkdtempSync(join(tmpdir(), "va-sens-")); roots.push(d); return d; }

const W = (text, start, end) => ({ text, start, end, p: 0.9 });
const seg = (words) => ({ start: words[0].start, end: words.at(-1).end, text: words.map((w) => w.text).join(" "), words });
const LIST = loadList([
  { tier: "A", category: "mau-a", patterns: ["nợ xấu"], note: "ghi chú A", action: "de_nghi_che" },
  { tier: "B", category: "mau-b", patterns: ["lãi suất", "vay nóng"], note: "ghi chú B", action: "canh_bao" },
  { tier: "C", category: "mau-c", patterns: ["nợ"], note: "", action: "chi_ghi_chu" },
  { tier: "A", category: "khong-dau", patterns: ["bat dau"], note: "", action: "canh_bao", loose: true },
]);

test("normalizeWord: NFC, chữ thường, bỏ dấu câu; loose bỏ cả dấu thanh và đ", () => {
  assert.equal(normalizeWord("Nợ,"), "nợ");
  assert.equal(normalizeWord("“XẤU!”"), "xấu");
  assert.equal(normalizeWord("nộ"), normalizeWord("nợ̂").normalize("NFC") === "" ? "" : normalizeWord("nộ"));
  assert.equal(normalizeWord("Nợ", { loose: true }), "no");
  assert.equal(normalizeWord("Đầu", { loose: true }), "dau");
  assert.equal(normalizeWord("...", {}), "");
  assert.equal(normalizeWord("năm"), "năm", "NFD được chuẩn về NFC");
});

test("loadList: kiểm dạng, báo lỗi tiếng Việt cho tier/action/pattern sai", () => {
  assert.throws(() => loadList([{ tier: "D", category: "x", patterns: ["a"], action: "canh_bao" }]), /tier/);
  assert.throws(() => loadList([{ tier: "A", category: "x", patterns: ["a"], action: "xoa" }]), /action/);
  assert.throws(() => loadList([{ tier: "A", category: "x", patterns: [], action: "canh_bao" }]), /patterns/);
  assert.throws(() => loadList([{ tier: "A", category: "x", patterns: ["..."], action: "canh_bao" }]), /pattern/);
  assert.throws(() => loadList("không phải mảng"), /mảng/);
  assert.equal(loadList([]).length, 0);
});

test("khớp cụm nhiều từ liên tiếp trong một câu: tier, category, action, note giữ nguyên; thời gian đệm -0,05 / +0,08", () => {
  const t = { segments: [seg([W("Mình", 1, 1.3), W("bị", 1.3, 1.5), W("nợ", 2.0, 2.2), W("xấu.", 2.3, 2.7), W("lắm", 2.8, 3)])] };
  const r = scanTranscript(t, LIST);
  const hit = r.hits.find((h) => h.pattern === "nợ xấu");
  assert.ok(hit);
  assert.deepEqual([hit.tier, hit.category, hit.action, hit.note, hit.source], ["A", "mau-a", "de_nghi_che", "ghi chú A", "transcript"]);
  assert.deepEqual(hit.words, ["nợ", "xấu."]);
  assert.ok(Math.abs(hit.start - 1.95) < 1e-9);
  assert.ok(Math.abs(hit.end - 2.78) < 1e-9);
  assert.equal(hit.context, "Mình bị nợ xấu. lắm");
});

test("thời gian đệm bị kẹp: không âm, không vượt độ dài file", () => {
  const t = { segments: [seg([W("lãi", 0.02, 0.2), W("suất", 0.2, 0.5)])] };
  const r = scanTranscript(t, LIST, { duration: 0.55 });
  const h = r.hits[0];
  assert.equal(h.start, 0);
  assert.equal(h.end, 0.55);
  assert.equal(PAD_BEFORE, 0.05);
  assert.equal(PAD_AFTER, 0.08);
});

test("khớp xuyên ranh giới câu khi khe < 0,6 s; không khớp khi khe ≥ 0,6 s", () => {
  const mk = (gap) => ({ segments: [seg([W("bị", 1, 1.2), W("nợ", 1.3, 1.5)]), seg([W("xấu", 1.5 + gap, 1.8 + gap), W("quá", 1.9 + gap, 2.1 + gap)])] });
  assert.equal(GAP_ACROSS_SEGMENTS, 0.6);
  const near = scanTranscript(mk(0.3), LIST).hits.find((h) => h.pattern === "nợ xấu");
  assert.ok(near, "khe 0,3 s");
  assert.deepEqual(near.words, ["nợ", "xấu"]);
  assert.equal(scanTranscript(mk(0.59), LIST).hits.some((h) => h.pattern === "nợ xấu"), true);
  assert.equal(scanTranscript(mk(0.6), LIST).hits.some((h) => h.pattern === "nợ xấu"), false, "đúng 0,6 s thì không nối");
  assert.equal(scanTranscript(mk(2), LIST).hits.some((h) => h.pattern === "nợ xấu"), false);
});

test("trong cùng một câu, khe giữa các từ lớn đến đâu cũng vẫn nối", () => {
  const t = { segments: [seg([W("nợ", 1, 1.2), W("xấu", 4, 4.3)])] };
  assert.equal(scanTranscript(t, LIST).hits.some((h) => h.pattern === "nợ xấu"), true);
});

test("pattern có cờ loose khớp cả khi chữ chép không dấu; pattern thường thì KHÔNG khớp chữ khác dấu", () => {
  const t = { segments: [seg([W("Bắt", 1, 1.2), W("đầu", 1.2, 1.5), W("nợ", 3, 3.2), W("xau", 3.2, 3.5)])] };
  const r = scanTranscript(t, LIST);
  assert.ok(r.hits.some((h) => h.category === "khong-dau"), "loose: 'bắt đầu' khớp 'bat dau'");
  assert.equal(r.hits.some((h) => h.pattern === "nợ xấu"), false, "không loose: 'xau' ≠ 'xấu'");
  const loose = loadList([{ tier: "B", category: "c", patterns: ["nợ xấu"], action: "canh_bao", loose: true }]);
  assert.equal(scanTranscript(t, loose).hits.length, 1);
});

test("ranh giới từ: pattern không bao giờ khớp một phần của từ dài hơn", () => {
  const list = loadList([{ tier: "A", category: "c", patterns: ["nợ"], action: "canh_bao" }, { tier: "A", category: "c2", patterns: ["lãi"], action: "canh_bao" }]);
  const t = { segments: [seg([W("nợn", 1, 1.2), W("trả", 1.2, 1.4), W("lãi", 1.4, 1.6), W("lãim", 1.6, 1.8), W("nhỏ-nợ", 2, 2.2), W("anh nợ", 2.3, 2.5)])] };
  const r = scanTranscript(t, list);
  assert.deepEqual(r.hits.map((h) => h.words[0]), ["lãi"], "chỉ từ 'lãi' đứng riêng; 'nợn', 'lãim', 'nhỏ-nợ' không khớp");
});

test("'nợ' đứng riêng khớp ở 'nợ nần' (mỗi tiếng là một từ); khi danh sách có cả 'nợ nần' thì chỉ giữ cụm dài nhất", () => {
  const t = { segments: [seg([W("Em", 1, 1.1), W("nợ", 1.2, 1.4), W("nần", 1.4, 1.7), W("quá", 1.7, 1.9)])] };
  const only1 = loadList([{ tier: "C", category: "c", patterns: ["nợ"], action: "chi_ghi_chu" }]);
  assert.equal(scanTranscript(t, only1).hits.length, 1);
  const both = loadList([{ tier: "C", category: "c", patterns: ["nợ"], action: "chi_ghi_chu" }, { tier: "A", category: "c2", patterns: ["nợ nần"], action: "de_nghi_che" }]);
  const r = scanTranscript(t, both);
  assert.deepEqual(r.hits.map((h) => h.pattern), ["nợ nần"], "cụm dài nhất thắng");
});

test("counts theo tier; nhiều lần xuất hiện; sắp xếp theo thời gian; transcript rỗng/thiếu words không ném lỗi", () => {
  const t = { segments: [seg([W("vay", 1, 1.2), W("nóng", 1.2, 1.5)]), seg([W("nợ", 5, 5.2), W("xấu", 5.2, 5.5), W("lãi", 7, 7.2), W("suất", 7.2, 7.5)]), seg([W("nợ", 9, 9.2)])] };
  const r = scanTranscript(t, LIST);
  assert.deepEqual(r.counts, { A: 1, B: 2, C: 1 });
  assert.deepEqual(r.hits.map((h) => h.start), [...r.hits.map((h) => h.start)].sort((a, b) => a - b));
  for (const empty of [{}, { segments: [] }, { segments: [{}] }, { segments: [{ start: 0, end: 1, text: "", words: [] }] }, null, undefined]) {
    assert.deepEqual(scanTranscript(empty, LIST), { hits: [], counts: { A: 0, B: 0, C: 0 } });
  }
});

test("câu không có mốc từng từ: tách theo chữ và chia đều thời gian trong câu", () => {
  const r = scanTranscript({ segments: [{ start: 10, end: 14, text: "Em bị nợ xấu rồi" }] }, LIST);
  const h = r.hits.find((x) => x.pattern === "nợ xấu");
  assert.ok(h);
  assert.ok(h.start >= 10 && h.end <= 14.08);
});

test("phụ đề dạng HTML (nhóm cg) và dạng phu-de.json: source = caption; khớp xuyên hai nhóm liền nhau", () => {
  const html = '<p class="cg" data-s="2" data-e="3">Mình <b>nợ</b></p><p class="cg" data-s="3.1" data-e="4.5">xấu lắm</p><p class="cg" data-s="9" data-e="10">xấu</p>';
  const r = scanCaptionGroups(html, LIST);
  assert.equal(r.hits.length, 1);
  assert.equal(r.hits[0].source, "caption");
  assert.deepEqual(r.hits[0].words, ["nợ", "xấu"]);
  assert.ok(r.hits[0].start >= 2 && r.hits[0].end <= 4.6);
  const j = scanCaptionGroups({ segments: [seg([W("lãi", 1, 1.2), W("suất", 1.2, 1.5)])] }, LIST);
  assert.equal(j.hits[0].source, "caption");
});

test("tiêu đề/caption dạng chữ: source = text, không có thời gian", () => {
  const r = scanText("Nồi nợ xấu này nấu sao đây? #vaynong", LIST);
  assert.equal(r.hits.length, 1);
  assert.equal(r.hits[0].source, "text");
  assert.equal(r.hits[0].start, null);
  assert.equal(r.hits[0].end, null);
  assert.equal(scanText("", LIST).hits.length, 0);
});

test("scan(): gộp transcript + phụ đề + chữ, counts cộng dồn", () => {
  const t = { segments: [seg([W("nợ", 1, 1.2), W("xấu", 1.2, 1.5)])] };
  const r = scan({ transcript: t, captions: '<p class="cg" data-s="1" data-e="2">nợ xấu</p>', text: "vay nóng" }, LIST);
  assert.deepEqual(r.hits.map((h) => h.source).sort(), ["caption", "text", "transcript"]);
  assert.deepEqual(r.counts, { A: 2, B: 1, C: 0 });
});

// ---- maskCaptionText ----
const HIT = { pattern: "nợ xấu", words: ["nợ", "xấu"] };

test("maskCaptionText: thay cụm bằng chữ cái đầu mỗi từ + …, giữ nguyên chữ và dấu câu xung quanh", () => {
  assert.equal(maskCaptionText("Em bị nợ xấu rồi", HIT), "Em bị n x… rồi");
  assert.equal(maskCaptionText("Nợ xấu, nặng lắm", HIT), "N x…, nặng lắm", "giữ HOA ở chữ cái đầu và dấu phẩy sau cụm");
  assert.equal(maskCaptionText("Em bị NỢ XẤU", HIT), "Em bị N X…");
  assert.equal(maskCaptionText("Em vay tiền", HIT), "Em vay tiền", "không có cụm thì giữ nguyên");
});

test("maskCaptionText: dấu tiếng Việt dựng sẵn và tổ hợp đều khớp; chữ đầu giữ đúng dấu", () => {
  const nfd = "Bác nợ xấu luôn".normalize("NFD");
  assert.equal(maskCaptionText(nfd, HIT), "Bác n x… luôn");
  assert.equal(maskCaptionText("Đang vay nóng", { pattern: "vay nóng", words: ["vay", "nóng"] }), "Đang v n…");
});

test("maskCaptionText: kiểu che cấu hình được (dấu nối, hậu tố, sao)", () => {
  assert.equal(maskCaptionText("Em nợ xấu", HIT, { maskStyle: { sep: "", suffix: "…" } }), "Em nx…");
  assert.equal(maskCaptionText("Em nợ xấu", HIT, { maskStyle: { sep: ".", suffix: "" } }), "Em n.x");
  assert.equal(maskCaptionText("Em nợ xấu", HIT, { maskStyle: "stars" }), "Em ***");
  assert.throws(() => maskCaptionText("a", HIT, { maskStyle: 5 }), /maskStyle/);
});

test("maskCaptionText: cụm bị tách qua hai nhóm phụ đề: mỗi nhóm che phần của mình", () => {
  assert.equal(maskCaptionText("Mình bị nợ", HIT), "Mình bị n…", "nhóm kết thúc bằng phần đầu của cụm");
  assert.equal(maskCaptionText("xấu lắm", HIT), "x… lắm", "nhóm bắt đầu bằng phần cuối của cụm");
  assert.equal(maskCaptionText("Mình bị nợ", HIT, { partial: false }), "Mình bị nợ");
  assert.equal(maskCaptionText("nợ ơi là nợ", HIT), "nợ ơi là n…", "chỉ che phần đầu của cụm ở CUỐI nhóm; 'nợ' đầu nhóm không phải phần cuối của cụm nên giữ");
});

test("maskCaptionText: nhiều lần xuất hiện, cụm trong thẻ HTML <b> không bị phá", () => {
  assert.equal(maskCaptionText("nợ xấu và nợ xấu", HIT), "n x… và n x…");
  assert.equal(maskCaptionText("Em <b>nợ</b> <b>xấu</b>", HIT, { html: true }), "Em <b>n</b> <b>x…</b>");
});

test("maskCaptionText với cờ loose của hit: khớp chữ không dấu", () => {
  assert.equal(maskCaptionText("em no xau", { pattern: "nợ xấu", words: ["nợ", "xấu"], loose: true }), "em n x…");
  assert.equal(maskCaptionText("em no xau", HIT), "em no xau");
});

// ---- CLI / config ----
function fixtures() {
  const d = tmp();
  const dir = join(d, "inbox");
  mkdirSync(dir);
  writeFileSync(join(dir, "transcript.json"), JSON.stringify({ segments: [seg([W("Em", 1, 1.1), W("nợ", 1.2, 1.4), W("xấu", 1.4, 1.7)])] }));
  const list = join(d, "list.json");
  writeFileSync(list, JSON.stringify([{ tier: "A", category: "mau-a", patterns: ["nợ xấu"], note: "n", action: "de_nghi_che" }, { tier: "C", category: "c", patterns: ["em"], note: "", action: "chi_ghi_chu" }]));
  const caps = join(d, "captions.html");
  writeFileSync(caps, '<p class="cg" data-s="1.2" data-e="1.7">nợ xấu</p>');
  const cfg = join(d, "config.json");
  writeFileSync(cfg, JSON.stringify({ workDir: join(d, "w"), sensitiveList: list }));
  return { d, dir, list, caps, cfg };
}
const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: "utf8" });

test("CLI: thư mục inbox + --list + --captions + --text; thoát 0 kể cả có hit; JSON {hits, counts}", () => {
  const f = fixtures();
  const r = run(f.dir, "--list", f.list, "--captions", f.caps, "--text", "tiêu đề nợ xấu");
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.counts, { A: 3, B: 0, C: 1 });
  assert.deepEqual([...new Set(j.hits.map((h) => h.source))].sort(), ["caption", "text", "transcript"]);
  const direct = run(join(f.dir, "transcript.json"), "--list", f.list);
  assert.equal(direct.status, 0);
  assert.equal(JSON.parse(direct.stdout).counts.A, 1);
});

test("CLI: không --list thì lấy sensitiveList của config; thiếu cả hai, file hỏng, thiếu transcript -> thoát 1", () => {
  const f = fixtures();
  const r = run(f.dir, "--config", f.cfg);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).counts.A, 1);
  const noList = tmp();
  writeFileSync(join(noList, "config.json"), JSON.stringify({ workDir: noList }));
  assert.equal(run(f.dir, "--config", join(noList, "config.json")).status, 1);
  writeFileSync(join(f.d, "hong.json"), "{hỏng");
  assert.equal(run(f.dir, "--list", join(f.d, "hong.json")).status, 1);
  assert.equal(run(join(f.d, "khong-co"), "--list", f.list).status, 1);
  assert.equal(run().status, 1);
});

test("CLI: transcript rỗng -> {hits:[], counts} thoát 0", () => {
  const f = fixtures();
  writeFileSync(join(f.dir, "transcript.json"), JSON.stringify({ segments: [] }));
  const r = run(f.dir, "--list", f.list);
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), { hits: [], counts: { A: 0, B: 0, C: 0 } });
});

test("config: sensitiveList mở rộng ~, tuỳ chọn; config.example.json có chỗ điền PLACEHOLDER", () => {
  const d = tmp();
  const p = join(d, "c.json");
  writeFileSync(p, JSON.stringify({ sensitiveList: "~/x/tu.json" }));
  assert.ok(loadConfig(p).sensitiveList.endsWith("/x/tu.json") && !loadConfig(p).sensitiveList.startsWith("~"));
  writeFileSync(p, "{}");
  assert.equal(loadConfig(p).sensitiveList, undefined);
  const ex = JSON.parse(spawnSync("cat", [join(dirname(SCRIPT), "..", "config.example.json")], { encoding: "utf8" }).stdout);
  assert.match(ex.sensitiveList, /PLACEHOLDER/);
});

test("file ví dụ trung tính trong examples/ nạp được và không chứa từ riêng của kênh", () => {
  const f = join(dirname(SCRIPT), "..", "examples", "tu-nhay-cam.mau.json");
  const list = loadList(JSON.parse(spawnSync("cat", [f], { encoding: "utf8" }).stdout));
  assert.ok(list.length >= 2 && list.length <= 6);
  assert.ok(list.every((e) => ["A", "B", "C"].includes(e.tier)));
  assert.ok(list.some(stopsClip) && list.some((e) => !stopsClip(e)), "ví dụ có cả mục dừng clip và mục chỉ ghi chú (theo action)");
});

test("stopsClip: dừng theo action, không theo tier (C canh_bao dừng, A chi_ghi_chu không)", () => {
  assert.equal(stopsClip({ tier: "C", action: "canh_bao" }), true);
  assert.equal(stopsClip({ tier: "C", action: "de_nghi_che" }), true);
  assert.equal(stopsClip({ tier: "A", action: "chi_ghi_chu" }), false);
  assert.equal(stopsClip({ tier: "B" }), true, "thiếu action: dừng cho chắc");
});

test("classifyReviewHits: đếm giu theo pattern; dư mà có cat/che -> ky_thuat, không thì co9; chữ luôn co9; chi_ghi_chu -> log", () => {
  const h = (pattern, source, start, extra = {}) => ({ tier: "A", action: "canh_bao", pattern, source, start, end: start == null ? null : start + 1, ...extra });
  // X nói hai lần: chủ kênh cat lần 1, giu lần 2; Dựng không cắt được lần 1 -> một giu, một ky_thuat
  const quyet = [{ pattern: "x", quyet: "cat" }, { pattern: "x", quyet: "giu" }, { pattern: "y", quyet: "giu" }];
  const hits = [h("x", "transcript", 40), h("x", "transcript", 5), h("x", "caption", 5.1), h("y", "transcript", 9), h("y", "transcript", 20),
    h("z", "transcript", 30), h("y", "text", null, { where: "title" }), h("x", "text", null, { where: "caption.txt" }),
    h("n", "transcript", 1, { tier: "C", action: "chi_ghi_chu" }), h("m", "transcript", 2, { tier: "C", action: "de_nghi_che" })];
  const r = classifyReviewHits(hits, quyet);
  const k = (pattern, source, start) => r.find((x) => x.pattern === pattern && x.source === source && x.start === start).kind;
  assert.equal(k("x", "transcript", 5), "giu", "lần đầu theo giờ dùng phần giu");
  assert.equal(k("x", "transcript", 40), "ky_thuat", "lần dư có cat -> lỗi kỹ thuật, không bị giấu");
  assert.equal(k("x", "caption", 5.1), "giu", "phụ đề đếm riêng với lời");
  assert.equal(k("y", "transcript", 9), "giu");
  assert.equal(k("y", "transcript", 20), "co9", "cụm nói thêm lần nữa không ai quyết -> cờ 9");
  assert.equal(k("z", "transcript", 30), "co9");
  assert.equal(k("y", "text", null), "co9", "giu không áp cho chữ");
  assert.equal(k("x", "text", null), "co9", "chữ có cat cũng là cờ 9 (giao Biên kịch), không phải lỗi kỹ thuật");
  assert.match(r.find((x) => x.source === "text" && x.pattern === "x").reason, /Biên kịch/);
  assert.equal(k("n", "transcript", 1), "log");
  assert.equal(k("m", "transcript", 2), "co9", "tier C mà action dừng -> cờ 9");
  assert.equal(r.length, hits.length);
});

test("m-2: hai pattern cùng chuẩn hoá về một chuỗi (\"đm\", \"đ.m\") chỉ ra một hit, giữ pattern đứng trước", () => {
  const list = loadList([{ tier: "B", category: "chui_the", patterns: ["đm", "đ.m"], action: "de_nghi_che" }]);
  const t = { segments: [seg([W("Ôi", 1, 1.2), W("đ.m", 1.3, 1.5), W("mệt", 1.6, 1.9)])] };
  const r = scanTranscript(t, list);
  assert.equal(r.hits.length, 1);
  assert.equal(r.hits[0].pattern, "đm");
  assert.equal(r.counts.B, 1);
  assert.equal(scanText("đm thật", list).hits.length, 1);
});

test("M-6 classifyReviewHits: hit đã quyết thu_lai (hay cat, kể cả mục da_ap) mà còn nghe được → ky_thuat, không ra cờ 9", () => {
  const h = (pattern, start) => ({ pattern, start, end: start + 0.5, source: "loi", action: "canh_bao", tier: "C" });
  const r = classifyReviewHits([h("buông xuôi", 3), h("số ảo", 8)], [{ pattern: "buông xuôi", quyet: "thu_lai" }, { pattern: "số ảo", quyet: "cat", da_ap: true }]);
  assert.deepEqual(r.map((x) => x.kind), ["ky_thuat", "ky_thuat"]);
});
