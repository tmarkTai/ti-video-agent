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
