// Kiểm khuôn dựng trong template/compositions (đọc tĩnh, không dựng).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const KHUON = join(import.meta.dirname, "..", "template", "compositions");
const doc = (f) => readFileSync(join(KHUON, f), "utf8");

/** Lấy giá trị px của một thuộc tính trong khối CSS `sel { ... }` đầu tiên. */
function cssPx(html, sel, prop) {
  const i = html.indexOf(`${sel} {`);
  assert.ok(i >= 0, `không thấy khối CSS ${sel}`);
  const khoi = html.slice(i, html.indexOf("}", i));
  const m = khoi.match(new RegExp(`(?:^|\\s)${prop}:\\s*(-?\\d+(?:\\.\\d+)?)px`));
  assert.ok(m, `${sel} không có ${prop}`);
  return Number(m[1]);
}

test("Lỗi 1: bìa đặt nhãn và tiêu đề trong vùng chữ y 480–1440 (khung 1080×1920)", () => {
  const h = doc("bia.html");
  const nhanTop = cssPx(h, ".bia-nhan", "top");
  const nhanCao = cssPx(h, ".bia-nhan", "height");
  const tdTop = cssPx(h, ".bia-td", "top");
  assert.ok(nhanTop >= 480, `nhãn top ${nhanTop} < 480`);
  assert.ok(nhanTop + nhanCao <= 1440, "nhãn vượt y 1440");
  assert.ok(tdTop >= nhanTop + nhanCao, `tiêu đề top ${tdTop} chồng lên nhãn`);
  assert.ok(tdTop >= 480, `tiêu đề top ${tdTop} < 480`);
  const z = h.match(/var Z = \{ x0: (\d+), x1: (\d+), y0: (\d+), y1: (\d+) \}/);
  assert.ok(z, "không thấy vùng chữ Z");
  assert.ok(Number(z[3]) >= 480 && Number(z[4]) <= 1440, `vùng chữ Z y ${z[3]}–${z[4]} ngoài 480–1440`);
  // phép kiểm nhãn đúng chỗ phải theo đúng toạ độ mới của nhãn
  const k = h.match(/nhanR\.y0 >= ([\d.]+) && nhanR\.y1 <= ([\d.]+)/);
  assert.ok(k, "không thấy phép kiểm nhan_dung_cho");
  assert.ok(Number(k[1]) <= nhanTop && Number(k[1]) >= nhanTop - 1, "nhan_dung_cho lệch top nhãn");
  assert.ok(Number(k[2]) >= nhanTop + nhanCao && Number(k[2]) <= nhanTop + nhanCao + 1, "nhan_dung_cho lệch đáy nhãn");
});

test("Lỗi 5: canh-nen thu cỡ chữ lớn không dựa vào layout (cảnh còn ẩn lúc dựng → scrollHeight = 0)", () => {
  const h = doc("canh-nen.html");
  const build = h.slice(h.indexOf("function build()"), h.indexOf("var tl = gsap.timeline", h.indexOf("function build()")));
  assert.doesNotMatch(build, /scrollHeight|clientHeight/, "thu cỡ còn đo bằng scrollHeight/clientHeight");
  assert.match(build, /measureText/, "thu cỡ phải ước số dòng bằng canvas measureText");
  assert.match(build, /> 320/, "phải thu tới khi vừa vùng cao 320 px");
  assert.match(h, /\.cn-chu > span \{[^}]*display: block/, "khối chữ phải display: block để đo được");
});

test("Lỗi 6: thẻ kết, nút lời kêu gọi không dùng ease vượt (back.out) và co giãn từ mép trái", () => {
  const h = doc("endcard.html");
  const i = h.search(/tl\.fromTo\(\s*"\.ec-cta"/);
  assert.ok(i >= 0, "không thấy hoạt cảnh .ec-cta");
  const doan = h.slice(i, h.indexOf(");", i));
  assert.doesNotMatch(doan, /back\.out|elastic|bounce/, ".ec-cta dùng ease vượt mép");
  assert.match(doan, /ease: "power2\.out"/);
  const css = h.slice(h.indexOf(".ec-cta {"), h.indexOf("}", h.indexOf(".ec-cta {")));
  assert.match(css, /transform-origin: 0% 50%/, ".ec-cta phải co giãn từ mép trái");
});

test("tao-bia publish: chưa có thư mục renders/ thì tự tạo (không ENOENT)", async () => {
  const { mkdtempSync, writeFileSync: wf, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { publish } = await import("../template/tools/tao-bia.mjs");
  const d = mkdtempSync(join(tmpdir(), "tao-bia-renders-"));
  try {
    const cover = join(d, "moi.jpg"), bg = join(d, "nen.jpg");
    wf(cover, "BIA-MOI"); wf(bg, "NEN-MOI");
    const out = join(d, "renders", "bia.jpg"), nen = join(d, "media", "bia-nen.jpg");
    publish({ cover, out, checks: { vua_chu: true }, bg, nenOut: nen });
    assert.equal(readFileSync(out, "utf8"), "BIA-MOI");
    assert.equal(readFileSync(nen, "utf8"), "NEN-MOI");
  } finally { rmSync(d, { recursive: true, force: true }); }
});
