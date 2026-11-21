import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { sha256File } from "./result-file.mjs";

const sha = (buf) => createHash("sha256").update(buf).digest("hex");

/**
 * "Dấu dự án" theo hợp đồng dữ liệu (mục "Kiểm trên bản nháp"): mã băm của data/cat.json, data/kenh.json, index.html,
 * mọi compositions/*.html (theo thứ tự tên, gồm khối phụ đề), rồi danh sách file media/ kèm cỡ. KHÔNG tính renders/,
 * .hyperframes/, lịch sử, cache, review.json hay data/phu-de*.json. Kết quả `fingerprint` y hệt lệnh node -e của hợp đồng.
 * `deep: true` thêm `deepFingerprint` (cộng mã băm nội dung từng file media, chậm hơn).
 * Trả {fingerprint, parts, deepFingerprint?}; parts.kenhJson = null khi thiếu data/kenh.json.
 */
export function projectFingerprint(dir, { deep = false } = {}) {
  const need = (rel) => {
    const f = join(dir, rel);
    if (!existsSync(f)) throw new Error(`Thiếu ${rel} trong dự án ${dir}`);
    return readFileSync(f);
  };
  const cat = need("data/cat.json");
  const index = need("index.html");
  const kenhPath = join(dir, "data/kenh.json");
  const kenh = existsSync(kenhPath) ? readFileSync(kenhPath) : null;
  const compDir = join(dir, "compositions");
  const comps = existsSync(compDir) ? readdirSync(compDir).filter((x) => x.endsWith(".html")).sort() : [];
  const mediaDir = join(dir, "media");
  const media = existsSync(mediaDir) ? readdirSync(mediaDir).sort() : [];

  const h = createHash("sha256");
  h.update("data/cat.json\0").update(cat);
  if (kenh) h.update("data/kenh.json\0").update(kenh);
  h.update("index.html\0").update(index);
  const parts = { catJson: sha(cat), kenhJson: kenh ? sha(kenh) : null, indexHtml: sha(index), compositions: {}, media: {} };
  for (const c of comps) {
    const buf = readFileSync(join(compDir, c));
    h.update(`compositions/${c}\0`).update(buf);
    parts.compositions[c] = sha(buf);
  }
  for (const m of media) {
    const size = statSync(join(mediaDir, m)).size;
    h.update(`media/${m}\0${size}\n`);
    parts.media[m] = size;
  }
  const out = { fingerprint: h.digest("hex"), parts };
  if (deep) {
    parts.mediaSha256 = {};
    const d = createHash("sha256").update(out.fingerprint);
    for (const m of media) {
      const f = join(mediaDir, m);
      if (!statSync(f).isFile()) continue;
      parts.mediaSha256[m] = sha256File(f);
      d.update(`${m}\0${parts.mediaSha256[m]}\n`);
    }
    out.deepFingerprint = d.digest("hex");
  }
  return out;
}
