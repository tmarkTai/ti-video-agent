import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { wordsForRanges, compareToScript, cheStatus, writeCheRecord, sha256File } from "../scripts/lib/loi.mjs";

const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
const W = (text, start, end, extra = {}) => ({ text, start, end, ...extra });

test("A4/B2 wordsForRanges: từ ở mép có ≥ 50 % độ dài trong đoạn thì giữ, ít hơn thì rơi và được liệt kê", () => {
  const t = { segments: [{ start: 9.8, end: 12, words: [W("Mọi", 9.8, 10.2), W("người", 10.2, 10.5), W("có", 11.6, 12.0)] }] };
  // đoạn giữ 10.0–11.8: "Mọi" có 0,2/0,4 = 50 % trong đoạn → giữ; "có" có 0,2/0,4 = 50 % → giữ
  const a = wordsForRanges({ X: t }, [{ inbox: "X", in: 10.0, out: 11.8, at: 0 }]);
  assert.deepEqual(a.segments.flatMap((s) => s.words.map((w) => w.text)), ["Mọi", "người", "có"]);
  assert.deepEqual(a.dropped, []);
  // đoạn giữ 10.05–11.7: "Mọi" còn 0,15/0,4 < 50 % → rơi; "có" còn 0,1/0,4 → rơi
  const b = wordsForRanges({ X: t }, [{ inbox: "X", in: 10.05, out: 11.7, at: 2 }]);
  assert.deepEqual(b.segments.flatMap((s) => s.words.map((w) => w.text)), ["người"]);
  assert.deepEqual(b.dropped.map((d) => [d.text, d.inbox, d.start, d.phan]), [["Mọi", "X", 9.8, 0.37], ["có", "X", 11.6, 0.25]]);
  // giờ dời sang timeline: at + (giây gốc − in), kẹp trong đoạn
  assert.deepEqual(b.segments[0].words[0], { text: "người", start: 2.15, end: 2.45 });
});

test("A4/B2 wordsForRanges: từ nằm hẳn ngoài mọi đoạn (đã cắt) không bị liệt kê là rơi; mỗi từ chỉ vào một đoạn", () => {
  const t = { segments: [{ start: 0, end: 5, words: [W("a", 0, 0.5), W("b", 1.9, 2.1), W("c", 4, 4.5)] }] };
  const r = wordsForRanges({ X: t }, [{ inbox: "X", in: 1, out: 2, at: 0 }, { inbox: "X", in: 2, out: 3, at: 1 }]);
  assert.deepEqual(r.segments.flatMap((s) => s.words.map((w) => w.text)), ["b"]);
  assert.deepEqual(r.dropped, []);
});

test("A4/B2 wordsForRanges: liệt kê từ placed:false và số alignment.unplaced của từng inbox (kể cả bản chép cũ không đánh dấu)", () => {
  const t = { alignment: { unplaced: 2 }, segments: [{ start: 0, end: 3, words: [W("Nhưng", 0.1, 0.4, { placed: false }), W("mà", 1, 1.2)] }] };
  const old = { alignment: { unplaced: 3 }, segments: [{ start: 0, end: 1, words: [W("x", 0.2, 0.4)] }] };
  const r = wordsForRanges({ X: t, Y: old }, [{ inbox: "X", in: 0, out: 3, at: 0 }, { inbox: "Y", in: 0, out: 1, at: 3 }]);
  assert.deepEqual(r.unplaced, [{ inbox: "X", text: "Nhưng", start: 0.1 }]);
  assert.deepEqual(r.unplacedCount, { X: 2, Y: 3 });
  assert.deepEqual(r.segments.map((s) => s.text), ["Nhưng mà", "x"]);
  assert.ok(!("placed" in r.segments[0].words[0]) || r.segments[0].words[0].placed === false);
});

test("B5 compareToScript: câu chép từ loi.wav không có trong script là câu lạ; câu khớp (kể cả khác dấu câu, hoa thường) thì không", () => {
  const script = ["Có tiền đâu mà sợ mất, đúng không mọi người.", "Nợ đối với những người có tiền thì chẳng bao nhiêu."];
  const segs = [
    { start: 0, end: 1.8, text: "Có tiền đâu mà sợ mất đúng không mọi người" },
    { start: 2, end: 4, text: "nợ đối với những người có tiền thì chẳng bao nhiêu" },
    { start: 5, end: 7, text: "Hãy subscribe cho kênh để không bỏ lỡ" },
    { start: 8, end: 8.3, text: "ờ" },
  ];
  const r = compareToScript(segs, script);
  assert.deepEqual(r.la.map((x) => x.start), [5]);
  assert.ok(r.la[0].khop < 0.5);
  assert.equal(r.checked, 3, "câu một chữ không xét");
});

test("M-2 cheStatus / writeCheRecord: không có hit che thì đạt; có hit che mà loi.wav khác sha đã ghi (hay chưa ghi) thì phải che lại", () => {
  const P = mkdtempSync(join(tmpdir(), "va-loi-")); roots.push(P);
  mkdirSync(join(P, "media")); mkdirSync(join(P, "data"));
  writeFileSync(join(P, "media", "loi.wav"), "tieng da che");
  writeFileSync(join(P, "clip.json"), JSON.stringify({ nhay_cam: [{ pattern: "x", inbox: "A", start: 1, end: 2, quyet: "cat" }] }));
  assert.deepEqual(cheStatus(P), { can_che: 0, ok: true, sha256: sha256File(join(P, "media", "loi.wav")), ghi: null });
  writeFileSync(join(P, "clip.json"), JSON.stringify({ nhay_cam: [{ pattern: "x", inbox: "A", start: 1, end: 2, quyet: "che" }] }));
  assert.equal(cheStatus(P).ok, false, "chưa có data/loi-che.json");
  const rec = writeCheRecord(P, [{ start: 0.5, end: 1.5 }]);
  assert.equal(rec.sha256, sha256File(join(P, "media", "loi.wav")));
  assert.equal(cheStatus(P).ok, true);
  writeFileSync(join(P, "media", "loi.wav"), "loi dung lai, chua che");
  const s = cheStatus(P);
  assert.equal(s.ok, false);
  assert.equal(s.can_che, 1);
  assert.notEqual(s.sha256, s.ghi);
});

test("I-2 cheStatus: thêm một hit che mới sau lần che trước (loi.wav không đổi sha) -> phải che lại, ly_do hit_doi", () => {
  const P = mkdtempSync(join(tmpdir(), "va-loi-")); roots.push(P);
  mkdirSync(join(P, "media")); mkdirSync(join(P, "data"));
  writeFileSync(join(P, "media", "loi.wav"), "tieng da che");
  const h1 = { pattern: "x", inbox: "A", start: 1, end: 2, quyet: "che" };
  writeFileSync(join(P, "clip.json"), JSON.stringify({ nhay_cam: [h1, { pattern: "y", inbox: "A", start: 5, end: 6, quyet: "giu" }] }));
  const rec = writeCheRecord(P, [{ start: 0.5, end: 1.5 }]);
  assert.deepEqual(rec.hits, [{ pattern: "x", inbox: "A", start: 1, end: 2 }], "bản ghi có danh sách hit che");
  assert.equal(cheStatus(P).ok, true);
  writeFileSync(join(P, "clip.json"), JSON.stringify({ nhay_cam: [h1, { pattern: "z", inbox: "A", start: 7, end: 7.4, quyet: "che" }] }));
  const s = cheStatus(P);
  assert.equal(s.ok, false);
  assert.equal(s.ly_do, "hit_doi");
  assert.equal(s.can_che, 2);
  // loi.wav dựng lại: ly_do sha_doi
  writeFileSync(join(P, "clip.json"), JSON.stringify({ nhay_cam: [h1] }));
  writeFileSync(join(P, "media", "loi.wav"), "loi moi");
  assert.equal(cheStatus(P).ly_do, "sha_doi");
  // bản ghi cũ (Task 19, không có hits) thì coi là lệch: che lại cho chắc
  writeFileSync(join(P, "data", "loi-che.json"), JSON.stringify({ sha256: sha256File(join(P, "media", "loi.wav")), khoang: [] }));
  assert.equal(cheStatus(P).ly_do, "hit_doi");
});

// ---- Task 21 (E2): dời giờ phụ đề theo mốc DTW chép trên media/loi.wav ----
import { retimeWords } from "../scripts/lib/loi.mjs";

test("E2 retimeWords: giữ chữ của phụ đề, lấy giờ của chữ nghe được trên loi.wav (so không dấu, theo thứ tự); chữ không khớp nội suy giữa hai mốc", () => {
  const cap = [{ start: 6.3, end: 8.0, text: "Chắc là nói ra, Ti", words: [W("Chắc", 6.3, 6.6), W("là", 6.6, 6.8), W("nói", 6.8, 7.2), W("ra,", 7.2, 7.5), W("Ti", 7.5, 8.0)] }];
  const heard = { segments: [{ words: [W("chắc", 7.9, 8.1), W("là", 8.1, 8.3), W("NÓI", 8.3, 8.6), W("rõ", 8.6, 8.9), W("ti", 8.95, 9.3)] }] };
  const r = retimeWords(cap, heard);
  const ws = r.segments[0].words;
  assert.deepEqual(ws.map((w) => w.text), ["Chắc", "là", "nói", "ra,", "Ti"], "chữ phụ đề giữ nguyên");
  assert.deepEqual(ws.map((w) => w.start), [7.9, 8.1, 8.3, 8.6, 8.95]);
  assert.equal(r.khop, 4);
  assert.equal(r.noi_suy, 1, "'ra,' không có trong lời nghe: nội suy giữa 'nói' và 'Ti'");
  assert.deepEqual(r.chi_trong_loi.map((w) => w.text), ["rõ"]);
  assert.equal(r.segments[0].start, 7.9);
  assert.equal(r.segments[0].end, 9.3);
});

test("E2 retimeWords: không khớp chữ cách quá 2 s; chữ sau mốc cuối dời theo mốc đó; không có mốc nào thì giữ nguyên", () => {
  const cap = [{ start: 1, end: 2, text: "là là", words: [W("là", 1, 1.2), W("là", 10, 10.2)] }];
  const r = retimeWords(cap, { segments: [{ words: [W("là", 1.3, 1.5), W("là", 4, 4.2)] }] });
  assert.deepEqual(r.segments[0].words.map((w) => w.start), [1.3, 10.3], "chữ thứ hai cách 6 s: không khớp, dời cùng độ lệch của mốc gần nhất (+0,3)");
  const none = retimeWords(cap, { segments: [] });
  assert.deepEqual(none.segments, cap);
  assert.equal(none.khop, 0);
});

test("E7 cheStatus: bớt hết hit che sau lần che (loi.wav vẫn là bản đã bíp) → không ok, ly_do hit_doi; lời dựng lại rồi thì ok", () => {
  const P = mkdtempSync(join(tmpdir(), "va-loi-")); roots.push(P);
  mkdirSync(join(P, "media")); mkdirSync(join(P, "data"));
  writeFileSync(join(P, "media", "loi.wav"), "tieng da che");
  writeFileSync(join(P, "clip.json"), JSON.stringify({ nhay_cam: [{ pattern: "x", inbox: "A", start: 1, end: 2, quyet: "che" }] }));
  writeCheRecord(P, [{ start: 0.5, end: 1.5 }]);
  writeFileSync(join(P, "clip.json"), JSON.stringify({ nhay_cam: [{ pattern: "x", inbox: "A", start: 1, end: 2, quyet: "giu" }] }));
  const s = cheStatus(P);
  assert.equal(s.can_che, 0);
  assert.equal(s.ok, false, "loi.wav còn tiếng bíp của hit đã bớt: phải dựng lại lời");
  assert.equal(s.ly_do, "hit_doi");
  writeFileSync(join(P, "media", "loi.wav"), "loi dung lai, khong bip");
  assert.equal(cheStatus(P).ok, true);
  // bản ghi che không có khoảng nào (hits rỗng) rồi không còn hit che: vẫn ok
  const Q = mkdtempSync(join(tmpdir(), "va-loi-")); roots.push(Q);
  mkdirSync(join(Q, "media")); mkdirSync(join(Q, "data"));
  writeFileSync(join(Q, "media", "loi.wav"), "a");
  writeFileSync(join(Q, "clip.json"), JSON.stringify({ nhay_cam: [] }));
  writeCheRecord(Q, []);
  assert.equal(cheStatus(Q).ok, true);
});

test("Fix I1 cheStatus: hit che nằm ngoài lời đã cắt (bản ghi khoang: []) rồi bị đổi sang giu / mất → ok, không kẹt hit_doi", () => {
  const P = mkdtempSync(join(tmpdir(), "va-loi-")); roots.push(P);
  mkdirSync(join(P, "media")); mkdirSync(join(P, "data"));
  writeFileSync(join(P, "media", "loi.wav"), "loi chua che, khong bip");
  writeFileSync(join(P, "clip.json"), JSON.stringify({ nhay_cam: [{ pattern: "x", inbox: "A", start: 50, end: 51, quyet: "che" }] }));
  writeCheRecord(P, []);   // lệnh che: không khoảng nào rơi vào lời đã cắt
  assert.equal(cheStatus(P).ok, true, "đang che mà không có khoảng nào: bản ghi khớp");
  writeFileSync(join(P, "clip.json"), JSON.stringify({ nhay_cam: [{ pattern: "x", inbox: "A", start: 50, end: 51, quyet: "giu" }] }));
  assert.deepEqual([cheStatus(P).ok, cheStatus(P).ly_do], [true, undefined], "đổi sang giu");
  writeFileSync(join(P, "clip.json"), JSON.stringify({ nhay_cam: [] }));
  assert.equal(cheStatus(P).ok, true, "hit mất khi quét lại");
});
