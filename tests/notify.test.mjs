import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { notify, readToken, MAX_TEXT } from "../scripts/lib/notify.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, "..", "scripts", "notify.mjs");
const TOKEN = "123456789:AAFakeTokenForTestsOnly_abc-DEF";
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });
function setup(tokenContent = `TELEGRAM_BOT_TOKEN=${TOKEN}\n`) {
  const d = mkdtempSync(join(tmpdir(), "va-notify-"));
  roots.push(d);
  const tokenFile = join(d, "telegram.env");
  if (tokenContent !== null) writeFileSync(tokenFile, tokenContent);
  return { d, tokenFile, cfg: { telegram: { chatId: "999", tokenFile } } };
}
const ok = (body = { ok: true }) => ({ ok: true, status: 200, json: async () => body });

test("readToken: dạng TELEGRAM_BOT_TOKEN=…, có export/nháy, và token trần", () => {
  for (const c of [`TELEGRAM_BOT_TOKEN=${TOKEN}\n`, `# ghi chú\nexport TELEGRAM_BOT_TOKEN="${TOKEN}"\nKHAC=1\n`, `${TOKEN}\n`]) {
    const { tokenFile } = setup(c);
    assert.equal(readToken(tokenFile), TOKEN);
  }
  assert.equal(readToken(setup("khong phai token\n").tokenFile), null);
  assert.equal(readToken(setup(null).tokenFile), null);
});

test("notify: thành công -> {sent:true}, gọi sendMessage với chat_id và text", async () => {
  const { cfg } = setup();
  const calls = [];
  const r = await notify({ text: "Xin chào", link: "https://example.com/a" }, cfg, { fetchImpl: async (url, init) => { calls.push({ url, init }); return ok(); } });
  assert.deepEqual(r, { sent: true });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^https:\/\/api\.telegram\.org\/bot.+\/sendMessage$/);
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.chat_id, "999");
  assert.equal(body.text, "Xin chào\nhttps://example.com/a");
  assert.equal(calls[0].init.method, "POST");
});

test("notify: HTTP 401 -> sent:false, reason http_401, không thử lại", async () => {
  const { cfg } = setup();
  let n = 0;
  const r = await notify({ text: "x" }, cfg, { fetchImpl: async () => { n++; return { ok: false, status: 401, json: async () => ({ ok: false, description: "Unauthorized" }) }; } });
  assert.equal(r.sent, false);
  assert.equal(r.reason, "http_401");
  assert.equal(n, 1);
});

test("notify: lỗi mạng rồi thành công -> thử lại đúng một lần", async () => {
  const { cfg } = setup();
  let n = 0;
  const r = await notify({ text: "x" }, cfg, { fetchImpl: async () => { n++; if (n === 1) throw new TypeError("fetch failed"); return ok(); }, retryDelayMs: 0 });
  assert.deepEqual(r, { sent: true });
  assert.equal(n, 2);
});

test("notify: lỗi mạng hai lần -> loi_mang, không quá 2 lần gọi", async () => {
  const { cfg } = setup();
  let n = 0;
  const r = await notify({ text: "x" }, cfg, { fetchImpl: async () => { n++; throw new TypeError("fetch failed"); }, retryDelayMs: 0 });
  assert.deepEqual(r, { sent: false, reason: "loi_mang" });
  assert.equal(n, 2);
});

test("notify: quá thời gian -> het_gio, không thử lại", async () => {
  const { cfg } = setup();
  let n = 0;
  const fetchImpl = (url, { signal }) => new Promise((_, rej) => { n++; signal.addEventListener("abort", () => rej(signal.reason ?? new Error("abort"))); });
  const r = await notify({ text: "x" }, cfg, { fetchImpl, timeoutMs: 30 });
  assert.deepEqual(r, { sent: false, reason: "het_gio" });
  assert.equal(n, 1);
});

test("notify: thiếu telegram / chỗ điền PLACEHOLDER / thiếu file token -> không ném lỗi", async () => {
  assert.deepEqual(await notify({ text: "x" }, {}, { fetchImpl: async () => { throw new Error("không được gọi"); } }), { sent: false, reason: "chua_cau_hinh" });
  assert.deepEqual(await notify({ text: "x" }, { telegram: { chatId: "PLACEHOLDER_CHAT_ID", tokenFile: "~/PLACEHOLDER/t.env" } }), { sent: false, reason: "chua_cau_hinh" });
  const { cfg } = setup(null);
  assert.deepEqual(await notify({ text: "x" }, cfg, { fetchImpl: async () => ok() }), { sent: false, reason: "khong_doc_duoc_token" });
  const bad = setup("rác\n");
  assert.equal((await notify({ text: "x" }, bad.cfg)).reason, "khong_doc_duoc_token");
});

test("notify: thiếu text -> sent:false; fetchImpl ném lỗi lạ cũng không ném ra ngoài", async () => {
  const { cfg } = setup();
  assert.equal((await notify({}, cfg)).sent, false);
  const r = await notify({ text: "x" }, cfg, { fetchImpl: async () => { throw new Error("lỗi kèm token " + TOKEN); }, retryDelayMs: 0 });
  assert.equal(r.sent, false);
});

test("notify: token không xuất hiện trong kết quả hay log (kể cả khi lỗi nhắc token)", async () => {
  const { cfg } = setup();
  const seen = [];
  const origOut = process.stdout.write, origErr = process.stderr.write;
  process.stdout.write = (s, ...a) => { seen.push(String(s)); return true; };
  process.stderr.write = (s, ...a) => { seen.push(String(s)); return true; };
  const results = [];
  try {
    results.push(await notify({ text: "x" }, cfg, { fetchImpl: async (url) => { throw new Error(`fetch ${url} failed`); }, retryDelayMs: 0 }));
    results.push(await notify({ text: "x" }, cfg, { fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ description: `bad ${TOKEN}` }) }) }));
    results.push(await notify({ text: "x" }, cfg, { fetchImpl: async () => ok() }));
  } finally { process.stdout.write = origOut; process.stderr.write = origErr; }
  const all = JSON.stringify(results) + seen.join("");
  assert.ok(!all.includes(TOKEN));
  assert.ok(!all.includes("AAFakeToken"));
});

test("notify: text dài bị cắt (đếm đơn vị UTF-16) nhưng đường dẫn luôn còn nguyên ở cuối", async () => {
  const { cfg } = setup();
  const link = "https://example.com/duong-dan-dai";
  let sent;
  await notify({ text: "a".repeat(5000), link }, cfg, { fetchImpl: async (u, init) => { sent = JSON.parse(init.body).text; return ok(); } });
  assert.equal(sent.length, MAX_TEXT);
  assert.equal(MAX_TEXT, 4096);
  assert.ok(sent.endsWith(`…\n${link}`));
  // emoji (2 đơn vị UTF-16) không bị cắt đôi, tổng không quá 4096
  await notify({ text: "😀".repeat(3000), link }, cfg, { fetchImpl: async (u, init) => { sent = JSON.parse(init.body).text; return ok(); } });
  assert.ok(sent.length <= MAX_TEXT);
  assert.ok(sent.endsWith(link));
  assert.ok(!/[\ud800-\udbff]…/.test(sent), "không để lại nửa cặp surrogate");
  let short;
  await notify({ text: "ngắn" }, cfg, { fetchImpl: async (u, init) => { short = JSON.parse(init.body).text; return ok(); } });
  assert.equal(short, "ngắn");
});

test("notify: HTTP 429 và 500 không thử lại", async () => {
  for (const status of [429, 500]) {
    const { cfg } = setup();
    let n = 0;
    const r = await notify({ text: "x" }, cfg, { fetchImpl: async () => { n++; return { ok: false, status, json: async () => ({}) }; } });
    assert.deepEqual(r, { sent: false, reason: `http_${status}` });
    assert.equal(n, 1);
  }
});

test("notify: --dry-run (dryRun) không gọi mạng", async () => {
  const { cfg } = setup();
  const r = await notify({ text: "x" }, cfg, { dryRun: true, fetchImpl: async () => { throw new Error("không được gọi"); } });
  assert.deepEqual(r, { sent: false, reason: "dry_run", dryRun: true });
});

function cli(args, cfgObj) {
  const d = mkdtempSync(join(tmpdir(), "va-notify-cli-"));
  roots.push(d);
  const p = join(d, "config.json");
  writeFileSync(p, JSON.stringify(cfgObj));
  return spawnSync(process.execPath, [SCRIPT, ...args, "--config", p], { encoding: "utf8" });
}

test("CLI: thiếu --text -> thoát 1; chưa cấu hình -> thoát 0 kèm reason; dry-run in JSON không lộ token", () => {
  const bad = cli([], {});
  assert.equal(bad.status, 1);
  const nc = cli(["--text", "hi"], {});
  assert.equal(nc.status, 0);
  assert.deepEqual(JSON.parse(nc.stdout), { sent: false, reason: "chua_cau_hinh" });
  const { cfg } = setup();
  const dry = cli(["--text", "hi", "--link", "https://example.com", "--dry-run"], cfg);
  assert.equal(dry.status, 0);
  assert.equal(JSON.parse(dry.stdout).reason, "dry_run");
  assert.ok(!(dry.stdout + dry.stderr).includes(TOKEN));
});
