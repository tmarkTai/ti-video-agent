import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, statSync } from "node:fs";
import { join } from "node:path";
import { sha256File } from "./result-file.mjs";

const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const nfc = (s) => s.normalize("NFC");
const VERSION = "dau-du-an-v2\n";

/** Mọi file (đệ quy) dưới `dir`, theo đường dẫn tương đối sắp xếp: [{rel, abs, link?}]. Symlink được tính theo đích của nó, không theo nội dung. */
function walk(dir, rel = "") {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir).sort((a, b) => (nfc(a) < nfc(b) ? -1 : nfc(a) > nfc(b) ? 1 : 0))) {
    const abs = join(dir, name);
    const r = rel ? `${rel}/${name}` : name;
    const st = lstatSync(abs);
    if (st.isSymbolicLink()) out.push({ rel: r, abs, link: readlinkSync(abs) });
    else if (st.isDirectory()) out.push(...walk(abs, r));
    else out.push({ rel: r, abs });
  }
  return out;
}

const fileSha = (f) => (f.link !== undefined ? sha(`link:${f.link}`) : sha256File(f.abs));

/**
 * "Dấu dự án": mã băm NỘI DUNG của mọi đầu vào được dựng thành video: data/cat.json, data/kenh.json, index.html, style.css,
 * compositions/*.html (gồm khối phụ đề), assets/** và mọi file trong media/ (băm theo khối, không nạp cả file). Tên file được
 * chuẩn NFC. KHÔNG tính renders/, .hyperframes/, lịch sử, cache, review.json, data/phu-de*.json, data/loi-cat.json.
 * `quick` là biến thể nhanh cũ (tên + cỡ media, không băm nội dung, không có style.css/assets): CHỈ để kiểm sơ bộ, không bao giờ
 * dùng để so với `fingerprint`; hai file cùng cỡ khác nội dung cho cùng `quick`.
 * Trả {fingerprint, quick, parts:{catJson, kenhJson, indexHtml, styleCss, compositions, assets, media (cỡ), mediaSha256}}.
 * `quickOnly: true` chỉ tính `quick` (không băm nội dung, không có `fingerprint`).
 */
export function projectFingerprint(dir, { quickOnly = false } = {}) {
  const need = (rel) => {
    const f = join(dir, rel);
    if (!existsSync(f)) throw new Error(`Thiếu ${rel} trong dự án ${dir}`);
    return readFileSync(f);
  };
  const opt = (rel) => (existsSync(join(dir, rel)) ? readFileSync(join(dir, rel)) : null);
  const cat = need("data/cat.json");
  const index = need("index.html");
  const kenh = opt("data/kenh.json");
  const style = opt("style.css");
  const compDir = join(dir, "compositions");
  const comps = existsSync(compDir) ? readdirSync(compDir).filter((x) => x.endsWith(".html")).sort((a, b) => (nfc(a) < nfc(b) ? -1 : nfc(a) > nfc(b) ? 1 : 0)) : [];
  const media = walk(join(dir, "media"));
  const assets = walk(join(dir, "assets"));

  const parts = { catJson: sha(cat), kenhJson: kenh ? sha(kenh) : null, indexHtml: sha(index), styleCss: style ? sha(style) : null, compositions: {}, assets: {}, media: {}, mediaSha256: {} };
  const quick = createHash("sha256");
  const full = createHash("sha256").update(VERSION);
  const both = (label, buf) => { quick.update(label).update(buf); full.update(label).update(buf); };
  both("data/cat.json\0", cat);
  if (kenh) both("data/kenh.json\0", kenh);
  both("index.html\0", index);
  if (style) full.update("style.css\0").update(style);
  for (const c of comps) {
    const buf = readFileSync(join(compDir, c));
    both(`compositions/${nfc(c)}\0`, buf);
    parts.compositions[nfc(c)] = sha(buf);
  }
  for (const m of media) {
    const size = m.link !== undefined ? 0 : statSync(m.abs).size;
    quick.update(`media/${nfc(m.rel)}\0${size}\n`);
    parts.media[nfc(m.rel)] = size;
  }
  if (quickOnly) return { quick: quick.digest("hex"), parts };
  for (const a of assets) {
    parts.assets[nfc(a.rel)] = fileSha(a);
    full.update(`assets/${nfc(a.rel)}\0${parts.assets[nfc(a.rel)]}\n`);
  }
  for (const m of media) {
    parts.mediaSha256[nfc(m.rel)] = fileSha(m);
    full.update(`media/${nfc(m.rel)}\0${parts.mediaSha256[nfc(m.rel)]}\n`);
  }
  return { fingerprint: full.digest("hex"), quick: quick.digest("hex"), parts };
}
