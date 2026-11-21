import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Chạy lệnh bằng mảng đối số (không qua shell). Trả {stdout, stderr}. */
export function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      if (err) {
        err.message = `${cmd} lỗi: ${err.message}\n${String(stderr).split("\n").slice(-8).join("\n")}`;
        reject(err);
      } else resolve({ stdout, stderr });
    });
  });
}

export function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) flags[a.slice(2)] = true;
      else { flags[a.slice(2)] = next; i++; }
    } else positional.push(a);
  }
  return { flags, positional };
}

export function parseRate(s) {
  if (!s) return 0;
  const [a, b = "1"] = String(s).split("/");
  const d = Number(b);
  return d ? Number(a) / d : 0;
}

/** Đọc thông tin file bằng ffprobe. width/height là kích thước hiển thị (đã tính xoay). */
export async function probe(file) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file]);
  const j = JSON.parse(stdout);
  const streams = j.streams ?? [];
  const v = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const a = streams.find((s) => s.codec_type === "audio");
  let width = v?.width ?? 0;
  let height = v?.height ?? 0;
  let rotation = 0;
  if (v) {
    const sd = (v.side_data_list ?? []).find((x) => x.rotation !== undefined);
    rotation = Number(sd?.rotation ?? v.tags?.rotate ?? 0);
    if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width];
  }
  const duration = Number(j.format?.duration ?? v?.duration ?? a?.duration ?? 0);
  return {
    duration,
    width,
    height,
    rotation,
    hasVideo: !!v,
    hasAudio: !!a,
    fps: v ? parseRate(v.avg_frame_rate) || parseRate(v.r_frame_rate) : 0,
    creationTime: j.format?.tags?.creation_time ?? v?.tags?.creation_time ?? null,
  };
}

export function isMain(metaUrl) {
  return !!process.argv[1] && metaUrl === pathToFileURL(process.argv[1]).href;
}
