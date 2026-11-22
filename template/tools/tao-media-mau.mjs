#!/usr/bin/env node
// Tạo media giả (tổng hợp bằng ffmpeg) vào media/ để dự án mẫu chạy được trên máy mới,
// không cần cảnh quay thật:
//   media/mau-1.mp4  12 s, 1080×1920, 30 fps — nền chuyển màu trời/đường, có khối chạy
//   media/mau-2.mp4  10 s, 1080×1920, 30 fps — "tờ giấy" có dòng kẻ cuộn dần (giả màn hình bài thi)
//   media/mau-loi.wav  21 s — tín hiệu giống giọng nói (âm trầm có nhịp lên xuống)
//   media/mau-nhac.mp3 21 s — hợp âm nhỏ làm nhạc nền
// Mọi file mẫu đều bắt đầu bằng "mau-" nên không bao giờ trùng tên media thật (loi.wav, nhac.mp3…).
//
//   node tools/tao-media-mau.mjs            (bỏ qua file đã có)
//   node tools/tao-media-mau.mjs --ghi-de   (tạo lại các file mau-*; không đụng file khác)
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MEDIA = join(ROOT, "media");

export const JOBS = [
  {
    file: "mau-1.mp4",
    args: [
      "-f", "lavfi", "-i", "gradients=s=1080x1920:r=30:d=12:c0=0x5b7fa6:c1=0xc9d6e3:c2=0x3a3f47:c3=0x23272e:n=4:speed=0.012",
      "-vf", "drawbox=x='120+mod(t*90,700)':y=1250:w=220:h=120:color=0xd9b44a@0.85:t=fill,drawbox=x=0:y=1500:w=1080:h=420:color=0x2a2d33@0.9:t=fill,format=yuv420p",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-an",
    ],
  },
  {
    file: "mau-2.mp4",
    args: [
      "-f", "lavfi", "-i", "color=c=0xe6e5df:s=1080x2400:r=30:d=10",
      "-vf",
      [
        ...Array.from({ length: 22 }, (_, i) => `drawbox=x=140:y=${300 + i * 95}:w=${560 + ((i * 137) % 260)}:h=22:color=0x7d8590:t=fill`),
        ...Array.from({ length: 22 }, (_, i) => `drawbox=x=84:y=${296 + i * 95}:w=30:h=30:color=0x5d6570:t=3`),
        "crop=1080:1920:0:'t*30'",
        "drawbox=x=0:y=0:w=1080:h=160:color=0xb9c4cf:t=fill",
        "format=yuv420p",
      ].join(","),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-an",
    ],
  },
  {
    file: "mau-loi.wav",
    args: [
      "-f", "lavfi", "-i",
      "aevalsrc='0.25*sin(2*PI*(150+20*sin(2*PI*0.7*t))*t)*(0.55+0.45*sin(2*PI*3.1*t))*(0.5+0.5*sin(2*PI*0.37*t))':s=44100:d=21",
      "-ac", "1", "-c:a", "pcm_s16le",
    ],
  },
  {
    file: "mau-nhac.mp3",
    args: [
      "-f", "lavfi", "-i",
      "aevalsrc='0.08*(sin(2*PI*220*t)+sin(2*PI*277.18*t)+sin(2*PI*329.63*t))*(0.7+0.3*sin(2*PI*0.25*t))':s=44100:d=21",
      "-ac", "2", "-c:a", "libmp3lame", "-b:a", "96k",
    ],
  },
];

/** Chỉ file mẫu (tên bắt đầu bằng "mau-") mới được tạo lại / ghi đè. */
export const canOverwrite = (name) => /^mau-[^/\\]+$/.test(String(name));

function main(argv) {
  const force = argv.includes("--ghi-de");
  const probe = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  if (probe.status !== 0) {
    console.error("Lỗi: cần cài ffmpeg (https://ffmpeg.org) để tạo media mẫu.");
    return 2;
  }
  mkdirSync(MEDIA, { recursive: true });
  for (const job of JOBS) {
    const out = join(MEDIA, job.file);
    if (!canOverwrite(job.file)) throw new Error(`tên file mẫu phải bắt đầu bằng "mau-": ${job.file}`);
    if (existsSync(out) && !force) {
      console.log("đã có, bỏ qua:", "media/" + job.file);
      continue;
    }
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...job.args, out], { encoding: "utf8" });
    if (r.status !== 0) {
      console.error(`Lỗi khi tạo media/${job.file}:\n${r.stderr}`);
      return 1;
    }
    console.log("đã tạo:", "media/" + job.file);
  }
  return 0;
}

// so đường thật (thư mục tạm của macOS là liên kết /var → /private/var)
if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
