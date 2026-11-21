#!/usr/bin/env bash
# Cài bộ skill ti-* trên macOS. Chạy lại bao nhiêu lần cũng được.
#   bash install.sh            kiểm tra, tạo thư mục, liên kết skill, tạo config.json nếu chưa có
#   bash install.sh --install  như trên, và tự `brew install` công cụ thiếu, tải model chép lời nếu thiếu
set -euo pipefail

INSTALL=0
for a in "$@"; do
  case "$a" in
    --install) INSTALL=1 ;;
    -h|--help) sed -n '2,4p' "$0"; exit 0 ;;
    *) echo "Không hiểu tham số: $a" >&2; exit 2 ;;
  esac
done

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE="$HOME/VideoAgent"
CONFIG="$BASE/config.json"
SKILLS_DIR="$HOME/.claude/skills"
DEFAULT_MODEL="$BASE/models/ggml-large-v3-turbo.bin"
MODEL_URL="https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin"
PROBLEMS=0
SUMMARY=()

# 1. Công cụ (lệnh:gói brew)
MISSING_PKGS=()
for pair in node:node ffmpeg:ffmpeg ffprobe:ffmpeg whisper-cli:whisper-cpp yt-dlp:yt-dlp gh:gh uv:uv; do
  cmd="${pair%%:*}"; pkg="${pair##*:}"
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Thiếu: $cmd"
    [[ " ${MISSING_PKGS[*]-} " == *" $pkg "* ]] || MISSING_PKGS+=("$pkg")
  fi
done
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
  if (( NODE_MAJOR < 22 )); then
    echo "Node $NODE_MAJOR quá cũ, cần >= 22"
    [[ " ${MISSING_PKGS[*]-} " == *" node "* ]] || MISSING_PKGS+=("node")
  fi
fi
if (( ${#MISSING_PKGS[@]} )); then
  if (( INSTALL )); then
    command -v brew >/dev/null 2>&1 || { echo "Chưa có Homebrew. Cài theo https://brew.sh rồi chạy lại." >&2; exit 1; }
    brew install "${MISSING_PKGS[@]}"
    SUMMARY+=("Đã cài: ${MISSING_PKGS[*]}")
  else
    echo
    echo "Chạy lệnh sau rồi chạy lại install.sh:"
    echo "  brew install ${MISSING_PKGS[*]}"
    exit 1
  fi
else
  SUMMARY+=("Công cụ: đủ (node $(node -v), ffmpeg, ffprobe, whisper-cli, yt-dlp, gh, uv)")
fi

# 2. Thư mục làm việc
mkdir -p "$BASE/work/_inbox" "$BASE/models" "$SKILLS_DIR"
SUMMARY+=("Thư mục: $BASE/work/_inbox, $BASE/models")

# 3. config.json
if [[ -f "$CONFIG" ]]; then
  SUMMARY+=("Cấu hình: giữ nguyên $CONFIG")
else
  cp "$REPO/config.example.json" "$CONFIG"
  SUMMARY+=("Cấu hình: đã tạo $CONFIG từ mẫu (chạy skill ti-setup để điền)")
fi

# 4. Model chép lời
MODEL="$(node -e '
  const os = require("os"), path = require("path");
  let p = "";
  try { p = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).modelPath || ""; } catch {}
  if (!p || p.includes("PLACEHOLDER")) p = process.argv[2];
  if (p === "~") p = os.homedir(); else if (p.startsWith("~/")) p = path.join(os.homedir(), p.slice(2));
  console.log(p);
' "$CONFIG" "$DEFAULT_MODEL")"
if [[ -s "$MODEL" ]]; then
  SUMMARY+=("Model chép lời: có sẵn $MODEL")
elif (( INSTALL )); then
  mkdir -p "$(dirname "$MODEL")"
  curl -fL --retry 3 -o "$MODEL.part" "$MODEL_URL"
  mv "$MODEL.part" "$MODEL"
  SUMMARY+=("Model chép lời: đã tải $MODEL")
else
  SUMMARY+=("Model chép lời: THIẾU $MODEL (chạy: bash \"$REPO/install.sh\" --install, khoảng 1,6 GB)")
  PROBLEMS=$((PROBLEMS + 1))
fi

# 5. Liên kết skill
shopt -s nullglob
LINKED=()
for dir in "$REPO"/skills/ti-*/; do
  dir="${dir%/}"
  name="$(basename "$dir")"
  link="$SKILLS_DIR/$name"
  if [[ -L "$link" ]]; then
    if [[ "$(readlink "$link")" == "$dir" ]]; then LINKED+=("$name"); continue; fi
    ln -sfn "$dir" "$link"
    LINKED+=("$name (đã trỏ lại)")
  elif [[ -e "$link" ]]; then
    echo "Không ghi đè: $link là thư mục/file thật. Tự chuyển nó đi rồi chạy lại." >&2
    PROBLEMS=$((PROBLEMS + 1))
  else
    ln -s "$dir" "$link"
    LINKED+=("$name (mới)")
  fi
done
SUMMARY+=("Skill đã liên kết vào $SKILLS_DIR: ${LINKED[*]:-không có}")

# 6. Tóm tắt
echo
echo "== Kết quả cài đặt =="
for s in "${SUMMARY[@]}"; do echo "- $s"; done
if (( PROBLEMS )); then
  echo "Còn $PROBLEMS việc cần xử lý (xem ở trên)."
  exit 1
fi
echo "Xong. Bước tiếp theo: mở Claude Code và gõ \"chạy ti-setup\"."
