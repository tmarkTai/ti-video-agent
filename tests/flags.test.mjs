import test from "node:test";
import assert from "node:assert/strict";
import { readStageGroups, scanText } from "../scripts/lib/flags.mjs";

const cfg = { phase: "an_danh", bannedTerms: ["CongTyMau"] };

test("scanText: từ cấm + số tiền", () => {
  const r = scanText("làm C.o.n.g T.y M.a.u 50tr/tháng", cfg);
  assert.equal(r.length, 2);
  assert.ok(r.every((x) => x.flag === 1));
});

test("scanText: biến thể của bannedTerms", () => {
  for (const t of ["congtymau", "CongTyMau", "C.o.n.g T.y M.a.u", "Cong Ty Mau", "cong-ty_mau"]) {
    const r = scanText(`ở ${t} nè`, cfg);
    assert.equal(r.length, 1, t);
    assert.equal(r[0].index, 2, t);
  }
  assert.equal(scanText("xcongtymaux", cfg).length, 0);
});

test("scanText: số tiền và từ khoá nhạy cảm", () => {
  assert.equal(scanText("được 20 triệu", cfg).length, 1);
  assert.equal(scanText("5 tỷ", cfg).length, 1);
  assert.equal(scanText("10k", cfg).length, 1);
  assert.equal(scanText("100 nghìn", cfg).length, 1);
  assert.equal(scanText("2 củ", cfg).length, 1);
  assert.equal(scanText("Cam kết thu nhập", cfg).length, 1);
  assert.equal(scanText("chắc chắn", cfg).length, 1);
  assert.equal(scanText("bao đậu", cfg).length, 1);
  assert.equal(scanText("lương cao", cfg).length, 1);
});

test("scanText: văn bản sạch và không bắt nhầm", () => {
  assert.deepEqual(scanText("hôm nay đi 5 km", cfg), []);
  assert.deepEqual(scanText("", cfg), []);
});

test("scanText: giai đoạn lo_dien vẫn báo để duyệt", () => {
  const r = scanText("làm C.o.n.g T.y M.a.u 50tr", { ...cfg, phase: "lo_dien" });
  assert.equal(r.length, 2);
  assert.ok(r.every((x) => x.flag === 1));
});

test("scanText: trả match và index", () => {
  const r = scanText("abc 50tr", cfg);
  assert.deepEqual(r, [{ flag: 1, match: "50tr", index: 4 }]);
});

test("scanText: số tiền dạng 2tr5, 1tr2, 1.5 triệu", () => {
  assert.deepEqual(scanText("2tr5", cfg).map((x) => x.match), ["2tr5"]);
  assert.deepEqual(scanText("1tr2 một tháng", cfg).map((x) => x.match), ["1tr2"]);
  assert.deepEqual(scanText("1.5 triệu", cfg).map((x) => x.match), ["1.5 triệu"]);
  assert.deepEqual(scanText("1,5tr", cfg).map((x) => x.match), ["1,5tr"]);
});

test("scanText: chuẩn hoá NFC (NFD vẫn bị bắt)", () => {
  const nfd = "chắc chắn".normalize("NFD");
  assert.notEqual(nfd, "chắc chắn");
  assert.equal(scanText(nfd, cfg).length, 1);
  assert.equal(scanText("x", { bannedTerms: ["ĐỎ".normalize("NFD")] }).length, 0);
  assert.equal(scanText("đỏ".normalize("NFD"), { bannedTerms: ["đỏ"] }).length, 1);
});

// E8: nhóm giai đoạn ẩn danh lấy từ danh sách từ (mục có `giai_doan`), không viết cứng.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadList } from "../scripts/lib/sensitive.mjs";
const NHOM = { tier: "A", category: "an_danh_thu_nhap_moi_lam_cung_so_lieu", giai_doan: "an_danh", flag: 1, action: "canh_bao", patterns: ["thu nhập", "đồng hành cùng", "cùng làm nghề", "{so}%"] };
const CAU = "Thu nhập tháng này ổn. Ai muốn đồng hành cùng em thì nhắn. 70% người mua không đọc hợp đồng, 30 phần trăm thì có.";

test("E8 scanText: danh sách có nhóm giai_doan an_danh → bắt thêm thu nhập, lời mời làm cùng, số liệu %; mỗi hit có nhom", () => {
  const hits = scanText(CAU, { phase: "an_danh", stageGroups: [NHOM] });
  assert.deepEqual(hits.map((h) => h.match), ["Thu nhập", "đồng hành cùng", "70%", "30 phần trăm"]);
  assert.ok(hits.every((h) => h.flag === 1 && h.nhom === NHOM.category));
});

test("E8 scanText: không có nhóm đó trong danh sách → không bắt gì thêm; giai đoạn khác → nhóm không áp; chưa rõ giai đoạn → vẫn áp", () => {
  assert.deepEqual(scanText(CAU, {}), []);
  assert.deepEqual(scanText(CAU, { phase: "an_danh", stageGroups: [] }), []);
  assert.deepEqual(scanText(CAU, { phase: "lo_dien", stageGroups: [NHOM] }), []);
  assert.equal(scanText(CAU, { stageGroups: [NHOM] }).length, 4);
});

test("E8 scanText đọc nhóm từ cfg.sensitiveList; quét nhạy cảm (cờ 9) bỏ qua mục có giai_doan; file hỏng/thiếu → không có nhóm", () => {
  const d = mkdtempSync(join(tmpdir(), "va-e8-"));
  const f = join(d, "list.json");
  writeFileSync(f, JSON.stringify([{ tier: "C", category: "c", patterns: ["nợ"], action: "chi_ghi_chu" }, NHOM]));
  assert.equal(scanText(CAU, { phase: "an_danh", sensitiveList: f }).length, 4);
  const list = loadList(JSON.parse(JSON.stringify([{ tier: "C", category: "c", patterns: ["nợ"], action: "chi_ghi_chu" }, NHOM])));
  assert.deepEqual(list.map((e) => e.category), ["c"]);
  assert.deepEqual(scanText(CAU, { phase: "an_danh", sensitiveList: join(d, "khong-co.json") }), []);
});

test("Fix E8: file danh sách từ hỏng → readStageGroups/scanText báo lỗi rõ (không lặng lẽ bỏ nhóm); thiếu file vẫn không có nhóm", () => {
  const d = mkdtempSync(join(tmpdir(), "va-e8h-"));
  const f = join(d, "hong.json");
  writeFileSync(f, "{ không phải json");
  assert.throws(() => readStageGroups(f), /danh sách từ.*hỏng|không đọc được/);
  assert.throws(() => scanText(CAU, { phase: "an_danh", sensitiveList: f }), /hong\.json/);
  const g = join(d, "khong-mang.json");
  writeFileSync(g, JSON.stringify({ a: 1 }));
  assert.throws(() => readStageGroups(g), /mảng/);
  assert.deepEqual(readStageGroups(join(d, "khong-co.json")), []);
});
