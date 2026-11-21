import test from "node:test";
import assert from "node:assert/strict";
import { scanText } from "../scripts/lib/flags.mjs";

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
