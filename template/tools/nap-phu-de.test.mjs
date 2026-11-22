// Tự kiểm: node --test template/tools/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { applyCaptions, buildCaptions, collectWords, endsPhrase, groupWords, markKeywords, DEFAULTS } from "./nap-phu-de.mjs";

const HTML = `<div>\n  <!-- PHU-DE:BAT-DAU -->\n  <p>cũ</p>\n  <!-- PHU-DE:KET-THUC -->\n</div>`;
const W = (text, start, end, extra = {}) => ({ text, start, end, ...extra });
const seg = (words) => ({ start: words[0]?.start ?? 0, end: words.at(-1)?.end ?? 0, words });
const texts = (groups) => groups.map((g) => g.map((w) => w.text).join(" "));

test("chữ $& và $1 trong lời không làm hỏng file", () => {
  const data = { segments: [seg([W("giá", 0, 0.3), W("$&", 0.3, 0.6), W("$1", 0.6, 0.9), W("$$", 0.9, 1.2)])] };
  const { lines } = buildCaptions(data);
  const out = applyCaptions(HTML, lines);
  assert.ok(out.includes(">$&amp;<") && out.includes(">$1<") && out.includes(">$$<"));
  assert.ok(!out.includes("<p>cũ</p>"));
  assert.equal(out.match(/PHU-DE:BAT-DAU/g).length, 1);
  assert.equal(out.match(/PHU-DE:KET-THUC/g).length, 1);
  assert.equal(applyCaptions(out, lines), out, "chạy lại cho cùng kết quả");
});

test("bỏ từ có thời gian NaN hoặc end < start, sắp theo start", () => {
  const data = {
    segments: [
      seg([W("ba", 2, 2.3), W("hỏng", "x", 1), W("ngược", 3, 2.5)]),
      seg([W("một", 0, 0.3), W("hai", 1, 1.3), W("rỗng", null, null)]),
    ],
  };
  assert.deepEqual(collectWords(data).map((w) => w.text), ["một", "hai", "ba"]);
});

test("lời chép rỗng → khối phụ đề rỗng", () => {
  for (const data of [{}, { segments: [] }, { segments: [{ words: [] }] }, null]) {
    const { words, lines } = buildCaptions(data);
    assert.equal(words.length, 0);
    const out = applyCaptions(HTML, lines);
    assert.ok(!out.includes("<p>"));
    assert.match(out, /<!-- PHU-DE:BAT-DAU -->\n  <!-- PHU-DE:KET-THUC -->/);
  }
});

test("cụm từ khoá không vượt ranh giới đoạn", () => {
  const data = { segments: [seg([W("mình", 0, 0.2), W("học", 0.2, 0.4)]), seg([W("lại", 0.45, 0.6), W("rồi", 0.6, 0.8)])] };
  const { words } = buildCaptions(data, ["học lại"]);
  assert.equal(words.filter((w) => w.key).length, 0);
});

test("cụm từ khoá không vượt chỗ nghỉ dài hơn 0.6 s", () => {
  const data = { segments: [seg([W("học", 0, 0.2), W("lại", 0.9, 1.1), W("học", 2, 2.2), W("lại", 2.3, 2.5)])] };
  const { words } = buildCaptions(data, ["học lại"]);
  assert.deepEqual(words.map((w) => w.key), [false, false, true, true]);
});

test("cụm dài hơn sức chứa một nhóm thì được chia", () => {
  const ws = ["một", "hai", "ba", "bốn", "năm", "sáu"].map((t, i) => W(t, i * 0.2, i * 0.2 + 0.18));
  const words = markKeywords(collectWords({ segments: [seg(ws)] }), ["một hai ba bốn năm sáu"], DEFAULTS);
  const groups = groupWords(words, { ...DEFAULTS, maxChars: 40 });
  assert.ok(groups.every((g) => g.length <= 4));
  assert.equal(groups.flat().length, 6);
  assert.ok(groups.flat().every((w) => w.key));
});

test("bước gộp tôn trọng --ky-tu", () => {
  const ws = [W("nghìn", 0, 0.2), W("người", 0.2, 0.4), W("đến", 0.4, 0.6)];
  const g15 = groupWords(collectWords({ segments: [seg(ws)] }), { ...DEFAULTS, maxChars: 12 });
  assert.ok(g15.every((g) => g.map((w) => w.text).join(" ").length <= 12), texts(g15).join(" | "));
  const g40 = groupWords(collectWords({ segments: [seg(ws)] }), { ...DEFAULTS, maxChars: 40 });
  assert.equal(g40.length, 1);
});

test("dấu câu tiếng Việt và ngoặc kép cong", () => {
  assert.ok(endsPhrase("thật,"));
  assert.ok(endsPhrase("dễ…"));
  assert.ok(endsPhrase("“được”."));
  assert.ok(endsPhrase("rồi.”"));
  assert.ok(endsPhrase("chưa?»"));
  assert.ok(!endsPhrase("“được"));
  const data = {
    segments: [seg([W("Họ", 0, 0.2), W("bảo:", 0.2, 0.4), W("“Học", 0.45, 0.6), W("lại", 0.6, 0.8), W("đi.”", 0.8, 1), W("Ừ.", 1.05, 1.2)])],
  };
  const { groups, words } = buildCaptions(data, ["học lại"]);
  assert.deepEqual(texts(groups), ["Họ bảo:", "“Học lại đi.”", "Ừ."]);
  assert.deepEqual(words.filter((w) => w.key).map((w) => w.text), ["“Học", "lại"]);
});

test("nhóm không quá 4 từ và có thời gian tăng dần", () => {
  const ws = Array.from({ length: 20 }, (_, i) => W("từ" + i, i * 0.25, i * 0.25 + 0.22));
  const { groups, lines } = buildCaptions({ segments: [seg(ws)] });
  assert.ok(groups.every((g) => g.length <= 4));
  const starts = lines.map((l) => Number(l.match(/data-s="([\d.]+)"/)[1]));
  assert.deepEqual([...starts].sort((a, b) => a - b), starts);
});

// ---- Task 19 (A6, B4) ----
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { renderLines } from "./nap-phu-de.mjs";

const spans = (lines) => lines.map((l) => [Number(l.match(/data-s="([\d.]+)"/)[1]), Number(l.match(/data-e="([\d.]+)"/)[1])]);

test("A6 --gap: khoảng lặng giả ngắn hơn ngưỡng không tách nhóm; mặc định 0,35 s", () => {
  assert.equal(DEFAULTS.gap, 0.35);
  const ws = [W("Có", 0, 0.2), W("tiền", 0.2, 0.4), W("đâu", 0.8, 1.0), W("mà", 1.0, 1.2)]; // lặng giả 0,4 s giữa câu
  assert.deepEqual(texts(buildCaptions({ segments: [seg(ws)] }).groups), ["Có tiền", "đâu mà"]);
  assert.deepEqual(texts(buildCaptions({ segments: [seg(ws)] }, [], { gap: 0.5 }).groups), ["Có tiền đâu mà"]);
});

test("A6 không còn nhóm một chữ: chữ lẻ gộp vào nhóm bên cạnh khi còn chỗ (kể cả qua chỗ lặng giả)", () => {
  const ws = [W("Nợ", 0, 0.2), W("đối", 0.2, 0.4), W("với", 0.4, 0.6), W("những", 1.2, 1.4), W("người", 1.4, 1.6), W("có", 1.6, 1.8), W("tiền", 2.4, 2.6)];
  const g = texts(buildCaptions({ segments: [seg(ws)] }).groups);
  assert.ok(g.every((x) => x.split(" ").length >= 2), g.join(" | "));
  assert.equal(g.join(" "), "Nợ đối với những người có tiền");
});

test("B4 ngắt theo cụm: không cắt giữa từ ghép quen ('điện thoại', 'bây giờ') hay cụm trong `cum` của file", () => {
  const words = "Tới nỗi quay clip mà điện thoại nó cũng hết dung lượng".split(" ").map((t, i) => W(t, i * 0.3, i * 0.3 + 0.28));
  const g = texts(buildCaptions({ segments: [seg(words)] }).groups);
  assert.ok(!g.some((x) => /điện$/.test(x)), g.join(" | "));
  assert.ok(!g.some((x) => /dung$/.test(x)), g.join(" | "));
  const w2 = "mọi người có thấy mình bây giờ tệ lắm".split(" ").map((t, i) => W(t, i * 0.3, i * 0.3 + 0.28));
  const g2 = texts(buildCaptions({ segments: [seg(w2)] }).groups);
  assert.ok(!g2.some((x) => /(bây|mọi)$/.test(x)), g2.join(" | "));
  const w3 = "người chịu khổ nó sẽ đổ".split(" ").map((t, i) => W(t, i * 0.3, i * 0.3 + 0.28));
  const g3 = texts(buildCaptions({ cum: ["chịu khổ"], segments: [seg(w3)] }, [], { maxChars: 12 }).groups);
  assert.ok(!g3.some((x) => /chịu$/.test(x)), g3.join(" | "));
});

test("B4 nhóm không bắt đầu trước title.end: từ kết thúc trước đó bị bỏ, nhóm vắt qua thì dời tới title.end", () => {
  const ws = [W("Có", 0, 0.3), W("tiền", 0.3, 0.6), W("Nợ", 2.6, 2.9), W("đối", 2.9, 3.1), W("với", 3.1, 3.3), W("họ", 3.4, 3.6)];
  const { groups, lines } = buildCaptions({ segments: [seg(ws)] }, [], { titleEnd: 2.8 });
  assert.deepEqual(texts(groups), ["Nợ đối với họ"]);
  assert.equal(spans(lines)[0][0], 2.8);
  assert.match(lines[0], /<span data-s="2.80">Nợ<\/span>/);
});

test("B4 không có khoảng trống < 0,3 s giữa hai nhóm: nối liền; khoảng dài hơn thì giữ", () => {
  const ws = [W("Một", 0, 0.3), W("hai.", 0.3, 0.6), W("Ba", 0.75, 1.0), W("bốn.", 1.0, 1.3), W("Năm", 3.0, 3.3), W("sáu.", 3.3, 3.6)];
  const sp = spans(buildCaptions({ segments: [seg(ws)] }).lines);
  assert.equal(sp[0][1], sp[1][0], "khoảng 0,15 s: nối liền, không có khung trống");
  assert.ok(sp[2][0] - sp[1][1] >= 0.3, "khoảng ngừng dài 1,7 s: vẫn tắt");
  for (let i = 1; i < sp.length; i++) assert.ok(sp[i][0] >= sp[i - 1][1] - 1e-9, "không chồng nhau");
});

test("A6/B4 CLI: --gap, đọc title.end từ data/cat.json của dự án; in cảnh báo nhóm một chữ còn lại", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const P = mkdtempSync(join(tmpdir(), "va-npd-"));
  try {
    mkdirSync(join(P, "tools")); mkdirSync(join(P, "compositions")); mkdirSync(join(P, "data"));
    for (const f of ["nap-phu-de.mjs", "nap-cat.mjs", "bia-chu.mjs", "hinh-nguoi-que.mjs", "ve-nguoi-que.mjs"]) cpSync(join(here, f), join(P, "tools", f));
    cpSync(join(here, "..", "compositions", "captions.html"), join(P, "compositions", "captions.html"));
    writeFileSync(join(P, "data", "cat.json"), JSON.stringify({ title: { text: "x", start: 0 } }));
    const ws = [W("Có", 0, 0.3), W("tiền", 0.3, 0.6), W("Nợ", 2.7, 2.9), W("đối", 2.9, 3.1), W("với", 3.5, 3.7), W("Ừ.", 6, 6.2)];
    writeFileSync(join(P, "data", "p.json"), JSON.stringify({ segments: [seg(ws.slice(0, 5)), seg(ws.slice(5))] }));
    const r = spawnSync(process.execPath, [join(P, "tools", "nap-phu-de.mjs"), join(P, "data", "p.json"), "--gap", "0.5"], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const html = readFileSync(join(P, "compositions", "captions.html"), "utf8");
    const first = html.match(/<p class="cg" data-s="([\d.]+)"/)[1];
    assert.equal(first, "2.80");
    assert.match(html, />Nợ<\/span> <span[^>]*>đối<\/span> <span[^>]*>với</);
    assert.match(r.stdout, /một chữ/);
    assert.equal(spawnSync(process.execPath, [join(P, "tools", "nap-phu-de.mjs"), join(P, "data", "p.json"), "--gap", "-1"], { encoding: "utf8" }).status, 2);
  } finally { rmSync(P, { recursive: true, force: true }); }
});

test("D1 luật hiện ≥ 0,4 s không làm nhóm chồng lên nhóm sau: kẹp theo nhóm kế là bước cuối", () => {
  // 2612-04: nhóm ngắn đứng sát nhóm sau bị kéo dài 0,4 s rồi chồng lên nhóm sau (6 chỗ)
  const ws = [W("Vâng", 3.0, 3.1), W("ạ.", 3.1, 3.15), W("Mình", 3.3, 3.5), W("kể", 3.5, 3.7), W("tiếp.", 3.7, 4.0), W("Ừ", 6.0, 6.05), W("nhé.", 6.05, 6.1)];
  const sp = spans(buildCaptions({ segments: [seg(ws)] }).lines);
  assert.equal(sp.length, 3);
  assert.equal(sp[0][1], 3.3, "nhóm 1 kết thúc đúng lúc nhóm 2 hiện, không kéo tới 3,4 s");
  for (let i = 1; i < sp.length; i++) assert.ok(sp[i][0] >= sp[i - 1][1] - 1e-9, `nhóm ${i} chồng nhóm ${i + 1}: ${JSON.stringify(sp)}`);
  // không có nhóm kế thì vẫn hiện ít nhất 0,4 s
  assert.ok(sp[2][1] - sp[2][0] >= 0.4 - 1e-9, JSON.stringify(sp[2]));
});
