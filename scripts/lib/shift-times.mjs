import { execFile } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Thư mục gốc của gói (chứa scripts/): nơi khuôn dựng tìm bộ quét từ cấm khi dự án là bản sao ngoài gói. */
export const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const r3 = (x) => Math.round(x * 1000) / 1000;
const EPS = 1e-6;
/** Mẩu hình ngắn hơn ngần này (giây) sau khi dời là một cú chớp: gộp vào cảnh kề, không được thì bỏ (C1). */
export const MIN_SLIVER = 0.1;

function checkArgs(from, by) {
  if (!Number.isFinite(from) || from < 0) throw new Error(`--from phải là số giây ≥ 0 (nhận ${from})`);
  if (!Number.isFinite(by) || by === 0) throw new Error(`--by phải là số giây khác 0 (nhận ${by})`);
}

/**
 * Dời một khoảng [s, e] theo phép "xoá/chèn khoảng trống tại `from`":
 *  by < 0: xoá [from, from+|by|) khỏi timeline; mốc sau đó dời |by| về trước, mục vắt qua thì co/cắt, mục nằm trong khoảng bị bỏ (null).
 *  by > 0: chèn |by| giây trống tại `from`; mốc từ `from` trở đi dời, mục vắt qua `from` thì kéo dài.
 * Trả {s, e, changed} hoặc null (bị bỏ).
 */
export function mapRange(s, e, from, by) {
  if (by > 0) {
    if (e <= from) return { s, e, changed: false };
    if (s >= from) return { s: r3(s + by), e: r3(e + by), changed: true };
    return { s, e: r3(e + by), changed: true };
  }
  const d = -by;
  const gapEnd = from + d;
  if (e <= from) return { s, e, changed: false };
  if (s >= gapEnd) return { s: r3(s - d), e: r3(e - d), changed: true };
  if (s < from) return e > gapEnd ? { s, e: r3(e - d), changed: true } : { s, e: from, changed: true };
  if (e <= gapEnd) return null;
  return { s: from, e: r3(e - d), changed: true };
}

/** Mốc điểm (endcard.start…): cùng quy tắc, mốc trong khoảng bị xoá dính vào `from`. */
export function mapPoint(p, from, by) {
  if (by > 0) return p >= from ? { p: r3(p + by), changed: true } : { p, changed: false };
  const d = -by;
  if (p <= from) return { p, changed: false };
  if (p >= from + d) return { p: r3(p - d), changed: true };
  return { p: from, changed: true };
}

function bump(report, field, key) {
  const r = (report[field] ??= { moved: 0, resized: 0, dropped: 0, split: 0 });
  r[key] = (r[key] ?? 0) + 1;
}

/** Đoạn hình video[] {src,in,out,at}: có thể tách đôi (vắt qua khoảng xoá/chèn), cắt, hoặc bỏ. */
function shiftVideoPiece(v, from, by) {
  const len = v.out - v.in;
  const at = v.at;
  const end = at + len;
  if (by > 0) {
    if (end <= from) return { pieces: [v] };
    if (at >= from) return { pieces: [{ ...v, at: r3(at + by) }], key: "moved" };
    const cutAt = from - at;
    return { pieces: [{ ...v, out: r3(v.in + cutAt) }, { ...v, in: r3(v.in + cutAt), at: r3(from + by) }], key: "split" };
  }
  const d = -by;
  const gapEnd = from + d;
  if (end <= from) return { pieces: [v] };
  if (at >= gapEnd) return { pieces: [{ ...v, at: r3(at - d) }], key: "moved" };
  if (at < from) {
    if (end <= gapEnd) return { pieces: [{ ...v, out: r3(v.in + (from - at)) }], key: "resized" };
    return { pieces: [{ ...v, out: r3(v.in + (from - at)) }, { ...v, in: r3(v.in + (gapEnd - at)), at: from }], key: "split" };
  }
  if (end <= gapEnd) return { pieces: [], key: "dropped" };
  return { pieces: [{ ...v, in: r3(v.in + (gapEnd - at)), at: from }], key: "resized" };
}

/**
 * Props của cảnh người que có `at` (và `leave.at`) tính từ ĐẦU CẢNH: khi đầu cảnh bị dời/cắt thì quy đổi theo giây tuyệt đối để props
 * bám đúng nội dung; props rơi ngoài độ dài cảnh mới thì bỏ (leave ngoài thì bỏ leave).
 */
function shiftSceneProps(scene, m, from, by) {
  const len = m.e - m.s;
  const toAt = (rel) => {
    const q = mapPoint(scene.start + rel, from, by);
    return Math.max(0, r3(q.p - m.s));
  };
  const out = [];
  for (const p of scene.props) {
    const q = { ...p };
    if (Number.isFinite(p.at)) {
      q.at = toAt(p.at);
      if (q.at >= len - EPS) continue;
    }
    if (p.leave && Number.isFinite(p.leave.at)) {
      const la = toAt(p.leave.at);
      if (la >= len - EPS) delete q.leave; else q.leave = { ...p.leave, at: la };
    }
    out.push(q);
  }
  return out;
}

/**
 * Gộp các mẩu hình < MIN_SLIVER (đoạn `video[]`, cảnh người que nền `nen`) vào cảnh kề liền trên timeline, để chỗ cắt không chớp một
 * khung. Thứ tự: cùng loại trước (đoạn hình: đoạn sau cùng nguồn liền mạch → đoạn trước → đoạn sau; cảnh: cảnh trước → cảnh sau), rồi
 * khác loại (trước → sau). Kéo dài cảnh kề đúng bằng độ dài mẩu (đoạn sau: lùi `in`/`at`; cảnh sau: lùi `start`, props dời theo).
 * Không có cảnh kề liền thì bỏ mẩu. Cảnh nền `video` (người que đè cảnh quay) còn mẩu thì bỏ. Sửa tại chỗ `cut`.
 */
function mergeSlivers(cut, report, dropped) {
  const vid = Array.isArray(cut.video) ? cut.video : [];
  const sc = Array.isArray(cut.scenes) ? cut.scenes : [];
  const isNen = (s) => (s.bg ?? "nen") === "nen";
  const vEnd = (v) => v.at + v.out - v.in;
  const near = (a, b) => Math.abs(a - b) < 1e-3;
  const grow = {
    video: {
      prev: (v, len) => { v.out = r3(v.out + len); },
      next: (v, len) => (v.in >= len - EPS ? (v.in = r3(Math.max(0, v.in - len)), v.at = r3(v.at - len), true) : false),
    },
    scene: {
      prev: (s, len) => { s.end = r3(s.end + len); },
      next: (s, len) => { s.start = r3(s.start - len); if (Array.isArray(s.props)) s.props = s.props.map((p) => ({ ...p, ...(Number.isFinite(p.at) ? { at: r3(p.at + len) } : {}), ...(p.leave && Number.isFinite(p.leave.at) ? { leave: { ...p.leave, at: r3(p.leave.at + len) } } : {}) })); return true; },
    },
  };
  const items = () => [...vid.map((v) => ({ kind: "video", x: v, a: v.at, b: vEnd(v) })), ...sc.filter(isNen).map((s) => ({ kind: "scene", x: s, a: s.start, b: s.end }))];
  for (let guard = 0; guard < 100; guard++) {
    const all = items();
    const sl = all.find((it) => it.b - it.a < MIN_SLIVER - EPS) ?? sc.filter((s) => !isNen(s) && s.end - s.start < MIN_SLIVER - EPS).map((s) => ({ kind: "overlay", x: s, a: s.start, b: s.end }))[0];
    if (!sl) return;
    const len = sl.b - sl.a;
    const field = sl.kind === "video" ? "video" : "scenes";
    const removeIt = () => { if (sl.kind === "video") vid.splice(vid.indexOf(sl.x), 1); else sc.splice(sc.indexOf(sl.x), 1); };
    let done = false;
    if (sl.kind !== "overlay") {
      const others = all.filter((it) => it !== sl);
      const prevs = others.filter((it) => near(it.b, sl.a));
      const nexts = others.filter((it) => near(it.a, sl.b));
      const order = [];
      if (sl.kind === "video") {
        const cont = nexts.find((it) => it.kind === "video" && it.x.src === sl.x.src && near(it.x.in, sl.x.out));
        if (cont) order.push(["next", cont]);
      }
      for (const same of [true, false]) {
        for (const it of prevs) if ((it.kind === sl.kind) === same) order.push(["prev", it]);
        for (const it of nexts) if ((it.kind === sl.kind) === same) order.push(["next", it]);
      }
      for (const [side, it] of order) {
        const g = grow[it.kind][side];
        if (g(it.x, len) === false) continue;
        done = true;
        break;
      }
    }
    removeIt();
    if (done) bump(report, field, "merged");
    else { bump(report, field, "dropped"); dropped.push({ field, index: -1, item: sl.x, reason: `mẩu ${r3(len)} s` }); }
  }
}

/**
 * Dời mọi mục có giờ của data/cat.json (video[], covers, stickman, punchIn, scenes, title, stat, endcard) sau mốc `from` một đoạn `by`
 * (xem mapRange). `duration` cộng `by`. Props của cảnh người que tính theo đầu cảnh nên không đổi. Mẩu hình < 0,1 s còn lại ở chỗ cắt
 * được gộp vào cảnh kề hoặc bỏ (mergeSlivers). Không sửa đầu vào.
 * Trả {cut, report:{trường:{moved,resized,dropped,split,merged}}, dropped:[{field,index,item}], duration:{old,new}}.
 */
export function shiftCut(input, from, by) {
  checkArgs(from, by);
  const cut = structuredClone(input);
  const report = {};
  const dropped = [];
  const oldDuration = cut.duration;
  if (!Number.isFinite(oldDuration) || oldDuration + by <= 0) throw new Error(`Độ dài mới của clip không hợp lệ (duration ${oldDuration} + ${by}): khoảng xoá dài hơn clip`);
  if (by < 0 ? from - by > oldDuration + EPS : from > oldDuration + EPS) throw new Error(`Khoảng cần ${by < 0 ? "xoá" : "chèn"} (từ ${from}${by < 0 ? ` tới ${r3(from - by)}` : ""}) vượt quá độ dài clip ${oldDuration} s`);
  cut.duration = r3(oldDuration + by);

  if (Array.isArray(cut.video)) {
    const out = [];
    cut.video.forEach((v, i) => {
      const r = shiftVideoPiece(v, from, by);
      if (r.key === "dropped") { bump(report, "video", "dropped"); dropped.push({ field: "video", index: i, item: v }); }
      else if (r.key) bump(report, "video", r.key);
      out.push(...r.pieces);
    });
    cut.video = out.filter((p) => p.out - p.in > EPS);
  }
  for (const field of ["covers", "stickman", "punchIn", "scenes"]) {
    if (!Array.isArray(cut[field])) continue;
    const out = [];
    cut[field].forEach((x, i) => {
      const m = mapRange(x.start, x.end, from, by);
      if (!m || m.e - m.s < EPS) { bump(report, field, "dropped"); dropped.push({ field, index: i, item: x }); return; }
      if (m.changed) bump(report, field, m.s !== x.start ? "moved" : "resized");
      const moved = { ...x, start: m.s, end: m.e };
      if (field === "scenes" && m.changed && Array.isArray(x.props)) moved.props = shiftSceneProps(x, m, from, by);
      out.push(moved);
    });
    cut[field] = out;
  }
  for (const field of ["title", "stat"]) {
    const x = cut[field];
    if (!x || !Number.isFinite(x.start) || !Number.isFinite(x.end)) continue;
    const m = mapRange(x.start, x.end, from, by);
    if (!m || m.e - m.s < EPS) { bump(report, field, "dropped"); dropped.push({ field, index: 0, item: x }); delete cut[field]; continue; }
    if (m.changed) bump(report, field, m.s !== x.start ? "moved" : "resized");
    cut[field] = { ...x, start: m.s, end: m.e };
  }
  if (cut.endcard && Number.isFinite(cut.endcard.start)) {
    const m = mapPoint(cut.endcard.start, from, by);
    if (m.changed) { bump(report, "endcard", "moved"); cut.endcard = { ...cut.endcard, start: m.p }; }
  }
  mergeSlivers(cut, report, dropped);
  return { cut, report, dropped, duration: { old: oldDuration, new: cut.duration } };
}

/** Dời data/phu-de.json: từng từ như một mục; từ bị bỏ thì chữ và mốc của câu tính lại; câu hết từ thì bỏ. */
export function shiftCaptions(input, from, by) {
  checkArgs(from, by);
  const data = structuredClone(input);
  const report = { moved: 0, dropped: 0, segmentsDropped: 0 };
  if (!Array.isArray(data.segments)) return { data, report };
  const segments = [];
  for (const seg of data.segments) {
    if (Array.isArray(seg.words) && seg.words.length) {
      const words = [];
      for (const w of seg.words) {
        const m = mapRange(w.start, w.end, from, by);
        if (!m || m.e - m.s < EPS) { report.dropped++; continue; }
        if (m.changed) report.moved++;
        words.push({ ...w, start: m.s, end: m.e });
      }
      if (!words.length) { report.segmentsDropped++; continue; }
      const changed = words.length !== seg.words.length;
      segments.push({ ...seg, start: words[0].start, end: words.at(-1).end, text: changed ? words.map((w) => w.text).join(" ") : seg.text, words });
    } else {
      const m = mapRange(seg.start, seg.end, from, by);
      if (!m || m.e - m.s < EPS) { report.segmentsDropped++; continue; }
      if (m.changed) report.moved++;
      segments.push({ ...seg, start: m.s, end: m.e });
    }
  }
  data.segments = segments;
  return { data, report };
}

function indentOf(text) {
  const m = /\n([ \t]+)\S/.exec(text);
  return m ? m[1] : 2;
}

function writeAtomic(file, text) {
  writeFileSync(`${file}.part`, text);
  renameSync(`${file}.part`, file);
}

function defaultValidate(dir, { repo = PACKAGE_ROOT } = {}) {
  return new Promise((done) => {
    execFile(process.execPath, [join(dir, "tools", "nap-cat.mjs"), "--kiem", "--repo", repo], { cwd: dir, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      done({ ok: !err, output: `${stderr}${stdout}`.trim() });
    });
  });
}

/**
 * Dời giờ trong dự án clip: data/cat.json (shiftCut) và data/phu-de.json (shiftCaptions, nếu có), ghi nguyên tử, rồi kiểm bằng
 * `node tools/nap-cat.mjs --kiem --repo <repo>` của dự án (repo = `repoPath` của cấu hình, mặc định thư mục gốc của gói). Kiểm hỏng → khôi phục nguyên trạng và ném lỗi (exitCode 3).
 * Không đụng data/loi-cat.json, data/phu-de.may.json, media/loi.wav (cắt lời là việc của cut-voice) và compositions/captions.html
 * (chạy lại tools/nap-phu-de.mjs để dựng lại phụ đề). `validate: false` bỏ bước kiểm; `dryRun` chỉ tính, không ghi.
 */
export async function shiftProject(dir, { from, by, dryRun = false, validate = true, validator = defaultValidate, repo = PACKAGE_ROOT } = {}) {
  checkArgs(from, by);
  const catFile = join(dir, "data", "cat.json");
  const capFile = join(dir, "data", "phu-de.json");
  if (!existsSync(catFile)) throw new Error(`Không thấy ${catFile}`);
  if (validate && !dryRun && !existsSync(join(dir, "tools", "nap-cat.mjs"))) throw new Error(`Không thấy ${join(dir, "tools", "nap-cat.mjs")} để kiểm sau khi dời (dùng --no-validate nếu cố ý bỏ kiểm)`);
  const catText = readFileSync(catFile, "utf8");
  const shifted = shiftCut(JSON.parse(catText), from, by);
  const capText = existsSync(capFile) ? readFileSync(capFile, "utf8") : null;
  const caps = capText ? shiftCaptions(JSON.parse(capText), from, by) : null;
  const result = {
    from, by, written: false, validated: false, duration: shifted.duration, report: shifted.report, dropped: shifted.dropped,
    captions: caps ? caps.report : null,
  };
  if (dryRun) return result;
  writeAtomic(catFile, `${JSON.stringify(shifted.cut, null, indentOf(catText))}\n`);
  if (caps) writeAtomic(capFile, `${JSON.stringify(caps.data, null, indentOf(capText))}\n`);
  result.written = true;
  if (validate) {
    const v = await validator(dir, { repo });
    if (!v.ok) {
      writeAtomic(catFile, catText);
      if (capText !== null) writeAtomic(capFile, capText);
      result.written = false;
      throw Object.assign(new Error(`Dữ liệu sau khi dời không qua nap-cat --kiem; đã khôi phục nguyên trạng:\n${v.output}`), { exitCode: 3, result });
    }
    result.validated = true;
  }
  return result;
}
