import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SKILLS = join(dirname(fileURLToPath(import.meta.url)), "..", "skills");

function mdFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...mdFiles(p));
    else if (name.endsWith(".md")) out.push(p);
  }
  return out;
}

test("skill không dùng biến $HF (zsh không tách từ trong biến): viết thẳng npx --yes hyperframes@<bản ghim>", () => {
  const bad = [];
  for (const f of mdFiles(SKILLS)) {
    readFileSync(f, "utf8").split("\n").forEach((line, i) => {
      if (/\$\{?HF\b/.test(line) || /\bHF=/.test(line)) bad.push(`${f.slice(SKILLS.length + 1)}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(bad, []);
});

test("mọi lệnh hyperframes trong skill dùng đúng một bản ghim", () => {
  const versions = new Set();
  for (const f of mdFiles(SKILLS)) {
    for (const m of readFileSync(f, "utf8").matchAll(/hyperframes@([0-9][0-9.]*[0-9])/g)) versions.add(m[1]);
  }
  assert.equal(versions.size, 1, [...versions].join(", "));
});
