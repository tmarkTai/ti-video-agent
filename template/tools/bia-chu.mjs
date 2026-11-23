// Luật chữ cho ảnh bìa (dùng chung cho tools/tao-bia.mjs và tools/nap-cat.mjs).
//   - tối đa 7 chữ, tối đa 3 dòng, mỗi dòng tối đa 3 chữ
//   - đúng MỘT cụm nhấn đặt trong [ ], 1–3 chữ, không bị ngắt dòng
//   - "|" = ép xuống dòng; không có "|" thì công cụ tự ngắt
// Không phụ thuộc trình duyệt; thuần hàm để tự kiểm được.
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { POSE_NAMES, PROP_NAMES } from "./hinh-nguoi-que.mjs";

export const KIEU = ["toi", "canh", "nen"];
export const MAX_WORDS = 7;
export const MAX_LINES = 3;
export const MAX_PER_LINE = 3;
export const MAX_HL_WORDS = 3;
// chữ luôn bị cấm trên bìa, cộng thêm danh sách tên công ty/sản phẩm của kênh
export const COVER_ALWAYS_BANNED = ["tuyển"];

const PUNCT_END = /[,:;.?!…—–-]["”’»)]*$/;

/** Tách tiêu đề thô thành từ, đánh dấu cụm nhấn. Trả về { words: [{t, hl, br}], errors } — br = có "|" ngay sau từ. */
export function tokenize(raw) {
  const errors = [];
  const s = String(raw == null ? "" : raw).normalize("NFC").trim();
  if (!s) return { words: [], errors: ["tiêu đề bìa trống."] };
  const opens = (s.match(/\[/g) || []).length;
  const closes = (s.match(/\]/g) || []).length;
  if (opens !== 1 || closes !== 1) errors.push(`tiêu đề bìa cần đúng MỘT cụm nhấn trong [ ] (đang có ${opens} dấu "[" và ${closes} dấu "]").`);
  const a = s.indexOf("[");
  const b = s.indexOf("]");
  if (opens === 1 && closes === 1) {
    if (b < a) errors.push('dấu "]" đứng trước dấu "[".');
    else if (!s.slice(a + 1, b).trim()) errors.push("cụm nhấn [ ] đang trống.");
    else if (s.slice(a + 1, b).includes("|")) errors.push('không ngắt dòng ("|") bên trong cụm nhấn.');
  }
  if (/\|\s*\|/.test(s) || /^\s*\||\|\s*$/.test(s)) errors.push('có dòng trống (hai dấu "|" liền nhau hoặc "|" ở đầu/cuối).');
  const words = [];
  let inHl = false;
  const segs = s.split("|");
  segs.forEach((seg, si) => {
    const parts = seg.trim().split(/\s+/).filter(Boolean);
    parts.forEach((p, pi) => {
      let t = p;
      let hl = inHl;
      if (t.includes("[")) {
        inHl = true;
        hl = true;
        t = t.replace("[", "");
      }
      if (t.includes("]")) {
        inHl = false;
        t = t.replace("]", "");
      }
      if (!t) return; // "[" hoặc "]" đứng riêng
      words.push({ t, hl, br: pi === parts.length - 1 && si < segs.length - 1 });
    });
  });
  // dấu "[" đứng riêng làm từ kế tiếp được nhấn nhưng từ trước "]" đứng riêng cũng phải được nhấn
  return { words, errors };
}

const lineText = (ws) => {
  let out = "";
  ws.forEach((w, i) => {
    const prevHl = i > 0 && ws[i - 1].hl;
    if (i > 0) out += " ";
    if (w.hl && !prevHl) out += "[";
    out += w.t;
    if (w.hl && (i === ws.length - 1 || !ws[i + 1].hl)) out += "]";
  });
  return out.replace(/\] \[/g, " ");
};
const chars = (ws) => ws.reduce((n, w) => n + [...w.t].length, 0) + Math.max(0, ws.length - 1);

/** Chia từ thành dòng. Trả về { lines: ["Ai mà nghe", "[Bin khóc?]"], words, highlight, errors }. */
export function breakTitle(raw) {
  const { words, errors } = tokenize(raw);
  const n = words.length;
  const hlIdx = words.map((w, i) => (w.hl ? i : -1)).filter((i) => i >= 0);
  const highlight = hlIdx.map((i) => words[i].t).join(" ");
  if (n > MAX_WORDS) errors.push(`tiêu đề bìa có ${n} chữ — tối đa ${MAX_WORDS} chữ.`);
  if (hlIdx.length > MAX_HL_WORDS) errors.push(`cụm nhấn "${highlight}" có ${hlIdx.length} chữ — tối đa ${MAX_HL_WORDS} (nên 1–2).`);
  if (errors.length || !n) return { lines: [], words, highlight, errors: errors.length ? errors : ["tiêu đề bìa trống."] };

  let groups;
  if (words.some((w) => w.br)) {
    groups = [];
    let cur = [];
    words.forEach((w) => {
      cur.push(w);
      if (w.br) groups.push(cur), (cur = []);
    });
    if (cur.length) groups.push(cur);
    if (groups.length > MAX_LINES) errors.push(`tiêu đề bìa có ${groups.length} dòng — tối đa ${MAX_LINES} dòng.`);
    groups.forEach((g, i) => {
      if (g.length > MAX_PER_LINE) errors.push(`dòng ${i + 1} ("${lineText(g)}") có ${g.length} chữ — mỗi dòng tối đa ${MAX_PER_LINE} chữ.`);
    });
  } else {
    // tự ngắt: thử mọi cách chia, chọn cách có điểm thấp nhất
    const kMin = Math.max(n >= 2 ? 2 : 1, Math.ceil(n / MAX_PER_LINE));
    let best = null;
    const tryParts = (start, acc) => {
      if (start === n) {
        if (acc.length < kMin || acc.length > MAX_LINES) return;
        const g = acc.map(([a, b]) => words.slice(a, b));
        // không cắt ngang cụm nhấn
        if (hlIdx.length && !g.some((ws) => hlIdx.every((i) => ws.includes(words[i])))) return;
        const lens = g.map(chars);
        let score = (Math.max(...lens) - Math.min(...lens)) / 6 + 2.5 * (g.length - kMin);
        g.forEach((ws, i) => {
          if (i < g.length - 1 && PUNCT_END.test(ws[ws.length - 1].t)) score -= 3; // ngắt sau dấu câu
          if (ws.length === 1 && !ws[0].hl) score += 1; // tránh dòng mồ côi một chữ
        });
        if (!best || score < best.score - 1e-9) best = { score, g };
        return;
      }
      for (let len = 1; len <= MAX_PER_LINE && start + len <= n; len++) tryParts(start + len, acc.concat([[start, start + len]]));
    };
    tryParts(0, []);
    if (!best) return { lines: [], words, highlight, errors: ["không chia được tiêu đề thành ≤ 3 dòng × ≤ 3 chữ mà giữ nguyên cụm nhấn — thêm \"|\" để tự ngắt."] };
    groups = best.g;
  }
  return { lines: groups.map(lineText), words, highlight, errors };
}

// ---------- tìm gói video-agent-kit (repo mẹ) ----------
// Khuôn cần hai thứ của repo mẹ: bộ quét từ cấm scripts/lib/flags.mjs và node_modules/playwright-core.
// Thứ tự tìm: --repo <thư mục> → biến môi trường VIDEO_AGENT_REPO → đi ngược lên từ chỗ đặt khuôn
// (khuôn nằm trong repo: <repo>/template/tools). Dự án là BẢN SAO ở thư mục khác thì phải chỉ đường.
export const REPO_ENV = "VIDEO_AGENT_REPO";
const TOOLS_DIR = dirname(fileURLToPath(import.meta.url));
const isRepo = (d) => !!d && existsSync(join(d, "scripts/lib/flags.mjs"));
export const REPO_HELP =
  "Khuôn cần repo video-agent-kit (có scripts/lib/flags.mjs và node_modules/playwright-core). " +
  "Dự án này là bản sao nằm ngoài repo, nên phải chỉ đường: thêm --repo <thư mục repo> vào lệnh, " +
  `hoặc đặt biến môi trường ${REPO_ENV}=<thư mục repo> (vd. export ${REPO_ENV}="$HOME/<đường tới>/repo"), ` +
  "rồi chạy `npm ci` trong thư mục repo đó.";

/** Tìm thư mục gốc repo. Trả về { root } hoặc { root: null, error } (thông báo tiếng Việt). */
export function findRepo({ repo } = {}) {
  if (repo != null && repo !== "") {
    const r = resolve(String(repo));
    return isRepo(r) ? { root: r, via: "--repo" } : { root: null, error: `--repo ${r} không phải repo video-agent-kit (không có scripts/lib/flags.mjs).` };
  }
  const env = process.env[REPO_ENV];
  if (env) {
    const r = resolve(env);
    return isRepo(r) ? { root: r, via: REPO_ENV } : { root: null, error: `${REPO_ENV}=${r} không phải repo video-agent-kit (không có scripts/lib/flags.mjs).` };
  }
  let d = TOOLS_DIR;
  for (let i = 0; i < 6; i++) {
    if (isRepo(d)) return { root: d, via: "thư mục cha" };
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  return { root: null, error: "không tìm thấy repo video-agent-kit. " + REPO_HELP };
}

/**
 * Nạp bộ quét từ cấm của repo. Trả về { scanText, path, root } hoặc { scanText: null, error }.
 * Nhóm giai đoạn (E8): đọc `sensitiveList` và `phase` từ config của repo (`opt.config`, không có thì đường mặc định của repo);
 * `opt.phase` (cờ --giai-doan, lấy theo Sheet `Cấu hình.giai_doan`) thắng `phase` của config. Không có config thì chỉ quét từ cấm
 * thường. Config hay danh sách từ hỏng → không quét được (đóng khi hỏng), lỗi nêu rõ file.
 */
export async function loadScanner(opt = {}) {
  opt = typeof opt === "object" && opt ? opt : {};
  const found = findRepo(opt);
  if (!found.root) return { scanText: null, error: found.error };
  const p = join(found.root, "scripts/lib/flags.mjs");
  const m = await import(pathToFileURL(p).href);
  if (typeof m.scanText !== "function") return { scanText: null, error: `${p} không có hàm scanText.` };
  let stage = {};
  let bannedTerms = [];
  let scanSensitive = null;
  const cp = join(found.root, "scripts/lib/config.mjs");
  if (existsSync(cp)) {
    try {
      const c = await import(pathToFileURL(cp).href);
      const file = opt.config || c.DEFAULT_CONFIG_PATH;
      if (file && existsSync(file)) {
        const cfg = c.loadConfig(file);
        stage = { phase: opt.phase || cfg.phase };
        if (cfg.sensitiveList) stage.stageGroups = typeof m.readStageGroups === "function" ? m.readStageGroups(cfg.sensitiveList) : undefined;
        bannedTerms = Array.isArray(cfg.bannedTerms) ? cfg.bannedTerms.filter((t) => typeof t === "string" && t.trim()) : [];
        const sp = join(found.root, "scripts/lib/sensitive.mjs");
        if (cfg.sensitiveList && existsSync(sp)) {
          const sm = await import(pathToFileURL(sp).href);
          const list = sm.readList(cfg.sensitiveList);
          // chữ trên hình: mọi cụm không phải `chi_ghi_chu` là chặn
          scanSensitive = (text) => sm.scanText(text, list).hits.filter((h) => h.action !== "chi_ghi_chu").map((h) => h.pattern);
        }
      } else if (opt.phase) stage = { phase: opt.phase };
    } catch (e) {
      return { scanText: null, error: `không nạp được nhóm từ theo giai đoạn: ${e.message}` };
    }
  }
  const scanText = (text, o = {}) => m.scanText(text, { ...stage, ...o });
  return { scanText, bannedTerms, scanSensitive, path: p, root: found.root, phase: stage.phase ?? null };
}

/** Quét tiêu đề (bỏ dấu [ ] |). Trả về danh sách cụm bị cấm. */
export function scanTitle(scanText, raw, terms = []) {
  const text = String(raw).replace(/[\[\]|]/g, " ").replace(/\s+/g, " ");
  const all = [...new Set([...COVER_ALWAYS_BANNED, ...terms.filter((t) => typeof t === "string" && t.trim())])];
  return scanText(text, { bannedTerms: all }).map((h) => h.match);
}

/** Kiểm dữ liệu bìa (không cần trình duyệt). Trả về { errors, warnings, lines, highlight }. */
export function validateCover(c, { scanText = null, banned = [] } = {}) {
  const errors = [];
  const warnings = [];
  const t = breakTitle(c.title);
  errors.push(...t.errors.map((m) => "title: " + m));
  const kieu = c.kieu || "toi";
  if (!KIEU.includes(kieu)) errors.push(`kieu "${kieu}" không có — chọn toi (tâm sự), canh (hành trình) hoặc nen (clip không có cảnh quay).`);
  const pose = c.pose || "cui_dau";
  if (!POSE_NAMES.includes(pose)) errors.push(`pose "${pose}" không có. Tư thế hợp lệ: ${POSE_NAMES.join(", ")}.`);
  if (c.prop != null && c.prop !== "") {
    if (!PROP_NAMES.includes(c.prop)) errors.push(`prop "${c.prop}" không có. Đồ vật hợp lệ: ${PROP_NAMES.join(", ")}.`);
    else if (kieu !== "nen") warnings.push("prop chỉ dùng cho kiểu nen — bỏ qua.");
    else if (pose === "gai_dau" && c.prop === "dau_hoi") errors.push("pose gai_dau đã có sẵn dấu hỏi trên đầu — prop dau_hoi thành hai dấu hỏi. Đổi prop (vd. bong_den) hoặc tư thế (nhin_len).");
  }
  if (kieu === "toi" || kieu === "canh") {
    const st = c.still;
    if (st == null) errors.push(`kiểu ${kieu} cần một khung hình trong clip: --still <ảnh> hoặc --src <video> --at <giây>.`);
    else if (typeof st === "string") {
      if (!st.trim()) errors.push("still trống.");
    } else if (typeof st !== "object" || typeof st.src !== "string" || !(typeof st.at === "number" && st.at >= 0)) errors.push("still phải là đường dẫn ảnh hoặc {src, at} (at = giây ≥ 0).");
  }
  if (c.tap != null && !(typeof c.tap === "number" || (typeof c.tap === "string" && c.tap.trim()))) errors.push("tap phải là số hoặc chữ.");
  if (scanText) {
    const hits = scanTitle(scanText, c.title || "", banned);
    if (hits.length) errors.push(`title có từ không được lên bìa: ${[...new Set(hits)].map((h) => `"${h}"`).join(", ")} (tên công ty/sản phẩm, số tiền thu nhập, "tuyển"…).`);
  }
  return { errors, warnings, lines: t.lines, highlight: t.highlight };
}

