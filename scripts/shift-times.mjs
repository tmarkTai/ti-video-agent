/**
 * "Dời giờ" (doi-gio): khi bỏ hoặc thêm một đoạn, dời mọi mốc sau đó trong dự án clip.
 *
 *   node scripts/shift-times.mjs <thư mục dự án> --from <giây> --by <±giây> [--dry-run] [--no-validate] [--config p]
 *
 * --by âm: xoá khoảng [from, from+|by|) khỏi timeline; --by dương: chèn |by| giây trống tại from.
 * Dời trong data/cat.json: video[] (đoạn vắt qua thì tách/cắt, `in` của phần sau tiến lên đúng), covers, stickman, punchIn,
 * scenes, title, stat, endcard, duration; và data/phu-de.json (từng từ; câu hết từ bị bỏ). Mẩu hình < 0,1 s còn lại ở chỗ cắt (đoạn
 * video[], cảnh người que nền nen) được gộp vào cảnh kề liền, không có thì bỏ (report.<trường>.merged / dropped). Ghi nguyên tử, rồi kiểm bằng
 * `node tools/nap-cat.mjs --kiem --repo <repo>` của dự án (repo = `repoPath` trong config.json, mặc định thư mục gốc của gói; khuôn cần --repo khi dự án là bản sao ngoài gói); kiểm hỏng thì khôi phục nguyên trạng và thoát 3.
 * Không đụng data/loi-cat.json, media/loi.wav (cắt lời: cut-voice.mjs) và compositions/captions.html (chạy lại tools/nap-phu-de.mjs).
 * In {from, by, written, validated, duration:{old,new}, report:{trường:{moved,resized,dropped,split,merged?}}, dropped:[…], captions}.
 * Thoát 0 xong; 3 kiểm hỏng (đã khôi phục); 1 sai đối số hoặc lỗi.
 */
import { parseArgs, isMain } from "./lib/media.mjs";
import { loadConfig } from "./lib/config.mjs";
import { shiftCut, shiftCaptions, shiftProject } from "./lib/shift-times.mjs";

export { shiftCut, shiftCaptions, shiftProject };

if (isMain(import.meta.url)) {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const num = (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);
  const from = num(flags.from);
  const by = num(flags.by);
  if (!positional[0] || !Number.isFinite(from) || !Number.isFinite(by)) {
    console.error("Cách dùng: shift-times.mjs <thư mục dự án> --from <giây> --by <±giây> [--dry-run] [--no-validate]");
    process.exit(1);
  }
  try {
    let repo;
    try { repo = loadConfig(typeof flags.config === "string" ? flags.config : undefined).repoPath; } catch {}
    const r = await shiftProject(positional[0], { from, by, dryRun: flags["dry-run"] === true, validate: flags["no-validate"] !== true, ...(repo ? { repo } : {}) });
    process.stdout.write(`${JSON.stringify(r)}\n`);
  } catch (e) {
    console.error(`Lỗi: ${e.message}`);
    if (e.result) process.stdout.write(`${JSON.stringify({ ok: false, ...e.result })}\n`);
    process.exit(e.exitCode === 3 ? 3 : 1);
  }
}
