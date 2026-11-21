import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { projectFingerprint } from "../scripts/lib/project-fingerprint.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "project-fingerprint.mjs");
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
function project() {
  const P = mkdtempSync(join(tmpdir(), "va-fp-"));
  roots.push(P);
  for (const d of ["data", "compositions", "media", "renders", ".hyperframes"]) mkdirSync(join(P, d));
  writeFileSync(join(P, "data/cat.json"), '{"duration":10}');
  writeFileSync(join(P, "data/kenh.json"), '{"ten_kenh":"Mẫu"}');
  writeFileSync(join(P, "index.html"), "<html></html>");
  writeFileSync(join(P, "compositions/captions.html"), '<p class="cg" data-s="0.1" data-e="1">a</p>');
  writeFileSync(join(P, "compositions/title.html"), "<div>t</div>");
  writeFileSync(join(P, "media/loi.wav"), "abcdef");
  writeFileSync(join(P, "media/a.mp4"), "xyz");
  return P;
}

/** Lệnh gốc trong hợp đồng (hop-dong-du-lieu.md): kết quả của script phải y hệt. */
function contractHash(P) {
  const code = 'const fs=require("fs"),p=require("path"),h=require("crypto").createHash("sha256"),P=process.argv[1];for(const f of ["data/cat.json","data/kenh.json","index.html",...fs.readdirSync(p.join(P,"compositions")).filter(x=>x.endsWith(".html")).sort().map(x=>"compositions/"+x)])h.update(f+"\\0").update(fs.readFileSync(p.join(P,f)));for(const m of fs.readdirSync(p.join(P,"media")).sort())h.update("media/"+m+"\\0"+fs.statSync(p.join(P,"media",m)).size+"\\n");console.log(h.digest("hex"))';
  return execFileSync(process.execPath, ["-e", code, P], { encoding: "utf8" }).trim();
}

test("dấu dự án bằng đúng kết quả lệnh trong hợp đồng, ổn định giữa các lần chạy", () => {
  const P = project();
  const a = projectFingerprint(P);
  assert.equal(a.fingerprint, contractHash(P));
  assert.equal(projectFingerprint(P).fingerprint, a.fingerprint);
  assert.deepEqual(Object.keys(a.parts).sort(), ["catJson", "compositions", "indexHtml", "kenhJson", "media"]);
  assert.deepEqual(a.parts.media, { "a.mp4": 3, "loi.wav": 6 });
  assert.deepEqual(Object.keys(a.parts.compositions), ["captions.html", "title.html"]);
});

test("đổi bất kỳ đầu vào nào thì dấu đổi; renders/, .hyperframes, file không phải html/media thì không", () => {
  const P = project();
  const base = projectFingerprint(P).fingerprint;
  const changed = (rel, content) => {
    const f = join(P, rel);
    const old = (() => { try { return readFileSync(f); } catch { return null; } })();
    writeFileSync(f, content);
    const h = projectFingerprint(P).fingerprint;
    if (old === null) rmSync(f); else writeFileSync(f, old);
    return h !== base;
  };
  for (const [rel, c] of [["data/cat.json", '{"duration":11}'], ["data/kenh.json", "{}"], ["index.html", "<html>x</html>"], ["compositions/captions.html", "x"], ["compositions/moi.html", "x"], ["media/loi.wav", "abcdefg"], ["media/moi.mp4", "q"]]) {
    assert.equal(changed(rel, c), true, rel);
  }
  for (const [rel, c] of [["renders/nhap.mp4", "video"], [".hyperframes/x.json", "{}"], ["compositions/ghi-chu.txt", "x"], ["data/phu-de.json", "{}"], ["review.json", "{}"]]) {
    assert.equal(changed(rel, c), false, rel);
  }
  assert.equal(projectFingerprint(P).fingerprint, base);
});

test("--deep thêm mã băm nội dung media: đổi nội dung cùng cỡ thì dấu sâu đổi, dấu hợp đồng không đổi", () => {
  const P = project();
  const a = projectFingerprint(P, { deep: true });
  writeFileSync(join(P, "media/a.mp4"), "xzz");
  const b = projectFingerprint(P, { deep: true });
  assert.equal(a.fingerprint, b.fingerprint);
  assert.notEqual(a.deepFingerprint, b.deepFingerprint);
  assert.equal(a.parts.mediaSha256["a.mp4"], createHash("sha256").update("xyz").digest("hex"));
});

test("thiếu cat.json hoặc index.html -> lỗi tiếng Việt; thiếu kenh.json hoặc media/ thì vẫn tính được", () => {
  const P = project();
  rmSync(join(P, "data/kenh.json"));
  rmSync(join(P, "media"), { recursive: true });
  const r = projectFingerprint(P);
  assert.match(r.fingerprint, /^[0-9a-f]{64}$/);
  assert.equal(r.parts.kenhJson, null);
  rmSync(join(P, "data/cat.json"));
  assert.throws(() => projectFingerprint(P), /cat\.json/);
});

test("CLI: in JSON {fingerprint, parts}; thư mục không phải dự án thoát 1", () => {
  const P = project();
  const r = spawnSync(process.execPath, [SCRIPT, P], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.fingerprint, contractHash(P));
  const bad = spawnSync(process.execPath, [SCRIPT, join(P, "khong-co")], { encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Lỗi|không/);
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" }).status, 1);
});
