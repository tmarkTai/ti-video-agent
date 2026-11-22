import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, appendFileSync, renameSync, rmSync, utimesSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { ingest, scanMedia } from "../scripts/ingest.mjs";
import { loadConfig } from "../scripts/lib/config.mjs";
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import { run } from "../scripts/lib/media.mjs";
import { makeEnv, makeVideo, makeAudio } from "./helpers.mjs";

const quiet = { stabilityMs: 0 };

test("ingest: video mới -> proxy 1080x1920, frames, meta.json", async () => {
  const env = makeEnv();
  makeVideo(join(env.raw, "IMG_1.mp4"));
  const cfg = loadConfig(env.configPath);
  const res = await ingest({ config: cfg, ...quiet });
  assert.equal(res.clips.length, 1);
  const dir = join(env.workDir, "_inbox", "IMG_1");
  assert.ok(existsSync(join(dir, "proxy.mp4")));
  assert.ok(readdirSync(join(dir, "frames")).length >= 1);
  const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
  assert.equal(meta.source, join(env.raw, "IMG_1.mp4"));
  assert.equal(meta.hasAudio, true);
  assert.ok(meta.duration > 1.5 && meta.duration < 2.5);
  assert.equal(meta.width, 320);
  assert.equal(meta.height, 240);
  assert.ok(meta.sizeBytes > 0);
  assert.ok(!Number.isNaN(Date.parse(meta.createdAt)));
});

test("ingest: file 0 byte bị bỏ qua", async () => {
  const env = makeEnv();
  writeFileSync(join(env.raw, "rong.mov"), "");
  const res = await ingest({ config: loadConfig(env.configPath), ...quiet });
  assert.equal(res.clips.length, 0);
  assert.equal(res.skipped.length, 1);
  assert.ok(!existsSync(join(env.workDir, "_inbox", "rong")));
});

test("ingest: chạy hai lần không nhập trùng", async () => {
  const env = makeEnv();
  makeVideo(join(env.raw, "a.mp4"));
  const cfg = loadConfig(env.configPath);
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 1);
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 0);
});

test("ingest: file đang thay đổi kích thước bị bỏ qua", async () => {
  const env = makeEnv();
  const f = join(env.raw, "dang-chep.mp4");
  makeVideo(f);
  const res = await ingest({
    config: loadConfig(env.configPath),
    stabilityMs: 1,
    sleep: async () => appendFileSync(f, "x"),
  });
  assert.equal(res.clips.length, 0);
  assert.equal(res.skipped.length, 1);
});

test("ingest: file âm thanh chỉ ghi audio.wav", async () => {
  const env = makeEnv();
  makeAudio(join(env.raw, "ghi-am.m4a"));
  const res = await ingest({ config: loadConfig(env.configPath), ...quiet });
  assert.equal(res.clips.length, 1);
  const dir = join(env.workDir, "_inbox", "ghi-am");
  assert.ok(existsSync(join(dir, "audio.wav")));
  assert.ok(!existsSync(join(dir, "proxy.mp4")));
  assert.equal(JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")).hasAudio, true);
});

test("ingest: quét đệ quy, bỏ file ẩn và đuôi lạ", () => {
  const env = makeEnv();
  mkdirSync(join(env.raw, "x"));
  writeFileSync(join(env.raw, "x", "IMG.MOV"), "a");
  writeFileSync(join(env.raw, ".DS_Store"), "z");
  writeFileSync(join(env.raw, "._hidden.mp4"), "z");
  writeFileSync(join(env.raw, "ghi-chu.txt"), "z");
  assert.equal(scanMedia(env.raw).length, 1);
});

test("ingest: thêm file trùng tên gốc ở thư mục khác -> chỉ nhập đúng 1 clip mới, clip cũ giữ nguyên", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  mkdirSync(join(env.raw, "a"));
  mkdirSync(join(env.raw, "b"));
  makeVideo(join(env.raw, "a", "IMG.mp4"));
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 1);
  const inbox = join(env.workDir, "_inbox");
  assert.deepEqual(readdirSync(inbox), ["IMG"]);
  const before = readFileSync(join(inbox, "IMG", "meta.json"), "utf8");
  makeVideo(join(env.raw, "b", "img.mp4"));
  const r = await ingest({ config: cfg, ...quiet });
  assert.equal(r.clips.length, 1);
  assert.equal(readdirSync(inbox).length, 2);
  assert.equal(readFileSync(join(inbox, "IMG", "meta.json"), "utf8"), before);
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 0);
});

test("ingest: thư mục inbox có tên khác basename vẫn được nhận ra qua meta.source", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const f = join(env.raw, "IMG_9.mp4");
  makeVideo(f);
  const d = join(env.workDir, "_inbox", "01_IMG_9");
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "meta.json"), JSON.stringify({ source: f }));
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 0);
});

function readMeta(env, name) {
  return JSON.parse(readFileSync(join(env.workDir, "_inbox", name, "meta.json"), "utf8"));
}

test("ingest: chuyển thư mục thật sự -> không nhập lại, meta.source cập nhật, báo moved", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const f = join(env.raw, "IMG_7.mp4");
  makeVideo(f);
  await ingest({ config: cfg, ...quiet });
  mkdirSync(join(env.raw, "gom"));
  renameSync(f, join(env.raw, "gom", "IMG_7.mp4"));
  const logs = [];
  const r = await ingest({ config: cfg, ...quiet, log: (m) => logs.push(m) });
  assert.equal(r.clips.length, 0);
  assert.deepEqual(r.moved, [{ inbox: "IMG_7", from: f, to: join(env.raw, "gom", "IMG_7.mp4") }]);
  assert.ok(logs.some((l) => /chuyển/.test(l)));
  assert.deepEqual(readdirSync(join(env.workDir, "_inbox")), ["IMG_7"]);
  assert.equal(readMeta(env, "IMG_7").source, join(env.raw, "gom", "IMG_7.mp4"));
  assert.ok(!existsSync(join(env.workDir, "_inbox", "IMG_7", "meta.json.part")));
});

test("ingest: chuyển thư mục nhận ra cả thư mục inbox có hậu tố băm", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  mkdirSync(join(env.raw, "a"));
  mkdirSync(join(env.raw, "b"));
  makeVideo(join(env.raw, "a", "IMG.mp4"));
  makeVideo(join(env.raw, "b", "IMG.mp4"), { seconds: 3 });
  await ingest({ config: cfg, ...quiet });
  assert.equal(readdirSync(join(env.workDir, "_inbox")).length, 2);
  mkdirSync(join(env.raw, "c"));
  renameSync(join(env.raw, "b", "IMG.mp4"), join(env.raw, "c", "IMG.mp4"));
  const r = await ingest({ config: cfg, ...quiet });
  assert.equal(r.clips.length, 0);
  assert.equal(r.moved.length, 1);
  assert.match(r.moved[0].inbox, /^IMG-[0-9a-f]{8}$/);
  assert.equal(readMeta(env, r.moved[0].inbox).source, join(env.raw, "c", "IMG.mp4"));
});

test("ingest: cùng tên và cùng kích thước nhưng khác thời lượng -> clip mới, meta cũ nguyên vẹn", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const f = join(env.raw, "IMG_8.mp4");
  makeVideo(f);
  await ingest({ config: cfg, ...quiet });
  rmSync(f);
  makeVideo(f, { seconds: 4 });
  const mp = join(env.workDir, "_inbox", "IMG_8", "meta.json");
  const old = JSON.parse(readFileSync(mp, "utf8"));
  delete old.mtimeMs; // meta cũ không có mtimeMs: chỉ còn tên, kích thước, thời lượng
  old.sizeBytes = statSync(f).size;
  old.source = join(env.raw, "da-bi-xoa", "IMG_8.mp4");
  writeFileSync(mp, JSON.stringify(old));
  const before = readFileSync(mp, "utf8");
  const r = await ingest({ config: cfg, ...quiet });
  assert.equal(r.clips.length, 1);
  assert.deepEqual(r.moved, []);
  assert.equal(readdirSync(join(env.workDir, "_inbox")).length, 2);
  assert.equal(readFileSync(mp, "utf8"), before);
});

test("ingest: mtime khác nhau -> không coi là chuyển thư mục", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const f = join(env.raw, "IMG_9.mp4");
  makeVideo(f);
  await ingest({ config: cfg, ...quiet });
  const g = join(env.raw, "moi", "IMG_9.mp4");
  mkdirSync(join(env.raw, "moi"));
  renameSync(f, g);
  const t = new Date(Date.now() + 86400000);
  utimesSync(g, t, t);
  const r = await ingest({ config: cfg, ...quiet });
  assert.equal(r.clips.length, 1);
  assert.deepEqual(r.moved, []);
});

test("ingest: meta không có source -> không bị coi là chuyển thư mục", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const f = join(env.raw, "IMG_10.mp4");
  makeVideo(f);
  const d = join(env.workDir, "_inbox", "IMG_10");
  mkdirSync(d, { recursive: true });
  const mp = join(d, "meta.json");
  writeFileSync(mp, JSON.stringify({ duration: 2, sizeBytes: statSync(f).size }));
  const before = readFileSync(mp, "utf8");
  const r = await ingest({ config: cfg, ...quiet });
  assert.equal(r.clips.length, 1);
  assert.deepEqual(r.moved, []);
  assert.equal(readFileSync(mp, "utf8"), before);
});

test("ingest: file hỏng cùng tên gốc với thư mục inbox -> không làm dừng cả lượt, báo trong errors", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const d = join(env.workDir, "_inbox", "hong");
  mkdirSync(d, { recursive: true });
  const bad = join(env.raw, "hong.mp4");
  writeFileSync(bad, "khong phai video");
  writeFileSync(join(d, "meta.json"), JSON.stringify({ source: join(env.raw, "cu", "hong.mp4"), duration: 2, sizeBytes: statSync(bad).size }));
  makeVideo(join(env.raw, "tot.mp4"));
  const r = await ingest({ config: cfg, ...quiet });
  assert.equal(r.clips.length, 1);
  assert.equal(r.clips[0].name, "tot");
  assert.equal(r.errors.length, 1);
  assert.equal(r.errors[0].file, bad);
  assert.deepEqual(r.moved, []);
});

test("ingest: hai thư mục inbox cùng tên gốc và kích thước, source cũ đều mất -> mơ hồ, nhập như clip mới", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const f = join(env.raw, "IMG.mp4");
  makeVideo(f);
  const size = statSync(f).size;
  for (const n of ["IMG", "IMG-aaaaaaaa"]) {
    const d = join(env.workDir, "_inbox", n);
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, "meta.json"), JSON.stringify({ source: join(env.raw, "mat-" + n, "IMG.mp4"), duration: 2, sizeBytes: size }));
  }
  const r = await ingest({ config: cfg, ...quiet });
  assert.equal(r.clips.length, 1);
  assert.deepEqual(r.moved, []);
  assert.equal(readdirSync(join(env.workDir, "_inbox")).length, 3);
});

test("ingest: bản gốc vẫn còn, bản sao giống hệt xuất hiện nơi khác -> clip mới", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  mkdirSync(join(env.raw, "a"));
  mkdirSync(join(env.raw, "b"));
  makeVideo(join(env.raw, "a", "IMG.mp4"));
  await ingest({ config: cfg, ...quiet });
  const mp = join(env.workDir, "_inbox", "IMG", "meta.json");
  const m = JSON.parse(readFileSync(mp, "utf8"));
  delete m.mtimeMs; // cô lập điều kiện "source cũ còn tồn tại"
  writeFileSync(mp, JSON.stringify(m));
  const before = readFileSync(mp, "utf8");
  copyFileSync(join(env.raw, "a", "IMG.mp4"), join(env.raw, "b", "IMG.mp4"));
  const r = await ingest({ config: cfg, ...quiet });
  assert.equal(r.clips.length, 1);
  assert.deepEqual(r.moved, []);
  assert.equal(readFileSync(mp, "utf8"), before);
});

test("ingest: nguồn lớn thêm sau khi mã hoá -> xoá thư mục dở, lần sau nhập lại", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const f = join(env.raw, "dang-lon.mp4");
  makeVideo(f);
  let grew = false;
  const runner = async (cmd, args, opts) => {
    const out = await run(cmd, args, opts);
    if (!grew && args.includes("../proxy.mp4")) { grew = true; appendFileSync(f, "x"); }
    return out;
  };
  const r1 = await ingest({ config: cfg, ...quiet, runner });
  assert.equal(r1.clips.length, 0);
  assert.equal(r1.skipped.length, 1);
  assert.deepEqual(readdirSync(join(env.workDir, "_inbox")), []);
  const r2 = await ingest({ config: cfg, ...quiet });
  assert.equal(r2.clips.length, 1);
  assert.ok(existsSync(join(env.workDir, "_inbox", "dang-lon", "meta.json")));
});

test("ingest: h264_videotoolbox lỗi -> ghi log và dùng libx264", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  makeVideo(join(env.raw, "v.mp4"));
  const used = [];
  const runner = async (cmd, args, opts) => {
    if (args.includes("h264_videotoolbox")) { used.push("vt"); throw new Error("videotoolbox hỏng"); }
    if (args.includes("libx264")) used.push("x264");
    return run(cmd, args, opts);
  };
  const logs = [];
  const r = await ingest({ config: cfg, ...quiet, runner, log: (m) => logs.push(m) });
  assert.equal(r.clips.length, 1);
  assert.deepEqual(used, ["vt", "x264"]);
  assert.ok(logs.some((l) => /h264_videotoolbox/.test(l) && /videotoolbox hỏng/.test(l)));
  assert.ok(existsSync(join(env.workDir, "_inbox", "v", "proxy.mp4")));
});

test("ingest: source ghi dạng Unicode NFC vẫn khớp đường dẫn quét dạng NFD", async () => {
  const env = makeEnv();
  const cfg = loadConfig(env.configPath);
  const f = join(env.raw, "Vì sao.mp4".normalize("NFD"));
  makeVideo(f);
  await ingest({ config: cfg, ...quiet });
  const mp = join(env.workDir, "_inbox", readdirSync(join(env.workDir, "_inbox"))[0], "meta.json");
  const m = JSON.parse(readFileSync(mp, "utf8"));
  writeFileSync(mp, JSON.stringify({ ...m, source: m.source.normalize("NFC") }));
  assert.equal((await ingest({ config: cfg, ...quiet })).clips.length, 0);
  assert.equal(readdirSync(join(env.workDir, "_inbox")).length, 1);
});

test("ingest: tên file chứa % vẫn ra frames", async () => {
  const env = makeEnv();
  makeVideo(join(env.raw, "50%_sale.mp4"), { seconds: 4 });
  const res = await ingest({ config: loadConfig(env.configPath), ...quiet });
  assert.equal(res.clips.length, 1, JSON.stringify(res.errors));
  assert.ok(readdirSync(join(env.workDir, "_inbox", "50%_sale", "frames")).length >= 1);
});

function probeJson(f) {
  return JSON.parse(execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", f], { encoding: "utf8" })).streams;
}

for (const [label, size] of [["ngang", "320x180"], ["dọc", "180x320"]]) {
  test(`ingest: định dạng proxy từ nguồn ${label}`, async () => {
    const env = makeEnv();
    makeVideo(join(env.raw, "s.mp4"), { size, rate: 25 });
    await ingest({ config: loadConfig(env.configPath), ...quiet });
    const st = probeJson(join(env.workDir, "_inbox", "s", "proxy.mp4"));
    const v = st.find((x) => x.codec_type === "video");
    const a = st.find((x) => x.codec_type === "audio");
    assert.equal(v.codec_name, "h264");
    assert.equal(v.width, 1080);
    assert.equal(v.height, 1920);
    assert.equal(v.pix_fmt, "yuv420p");
    const [num, den = "1"] = v.avg_frame_rate.split("/");
    assert.ok(Math.abs(Number(num) / Number(den) - 30) < 0.01);
    assert.equal(a.codec_name, "aac");
  });
}

test("ingest: không ghi gì vào thư mục nguồn", async () => {
  const env = makeEnv();
  makeVideo(join(env.raw, "a.mp4"));
  const before = readdirSync(env.raw);
  await ingest({ config: loadConfig(env.configPath), ...quiet });
  assert.deepEqual(readdirSync(env.raw), before);
});

test("E5 ingest --name: đặt tên thư mục inbox cho đúng một file; tên đã có hay tên không an toàn → lỗi, không nhập; thiếu --file → lỗi dùng", async () => {
  const env = makeEnv();
  makeAudio(join(env.raw, "Recording 12.m4a"));
  makeAudio(join(env.raw, "Recording 13.m4a"));
  const cfg = loadConfig(env.configPath);
  const r = await ingest({ config: cfg, file: join(env.raw, "Recording 12.m4a"), name: "05_Thu-lai-cau-mo", ...quiet });
  assert.deepEqual(r.clips.map((c) => c.name), ["05_Thu-lai-cau-mo"]);
  assert.ok(existsSync(join(env.workDir, "_inbox", "05_Thu-lai-cau-mo", "meta.json")));
  await assert.rejects(() => ingest({ config: cfg, file: join(env.raw, "Recording 13.m4a"), name: "05_Thu-lai-cau-mo", ...quiet }), /đã có/);
  for (const bad of ["../x", "a/b", ".an", "_inbox", ""]) await assert.rejects(() => ingest({ config: cfg, file: join(env.raw, "Recording 13.m4a"), name: bad, ...quiet }), /tên thư mục/i, bad);
  await assert.rejects(() => ingest({ config: cfg, name: "x", ...quiet }), /--file/);
  assert.ok(!existsSync(join(env.workDir, "_inbox", "Recording 13")), "không nhập gì khi từ chối");
  const cli = execFileSync(process.execPath, [join(import.meta.dirname, "..", "scripts", "ingest.mjs"), "--config", env.configPath, "--file", join(env.raw, "Recording 13.m4a"), "--name", "06_Loi-moi"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  assert.equal(JSON.parse(cli)[0].name, "06_Loi-moi");
});
