#!/usr/bin/env bash
# Cài bộ skill ti-* trên macOS. Chạy lại bao nhiêu lần cũng được.
#   bash install.sh            kiểm tra, tạo thư mục, liên kết skill, tạo config.json nếu chưa có
#   bash install.sh --install  như trên, và tự `brew install` công cụ thiếu, `npm ci`, tải model chép lời nếu thiếu
# Không bao giờ tự cài Google Chrome và không sửa config.json đã có. Còn thiếu gì thì thoát mã 1 và nói rõ cách xử lý.
set -euo pipefail

INSTALL=0
for a in "$@"; do
  case "$a" in
    --install) INSTALL=1 ;;
    -h|--help) awk 'NR>1 && /^#/ {sub(/^# ?/, ""); print; next} NR>1 {exit}' "$0"; exit 0 ;;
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
for pair in node:node ffmpeg:ffmpeg ffprobe:ffmpeg whisper-cli:whisper-cpp yt-dlp:yt-dlp uv:uv; do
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
  SUMMARY+=("Công cụ: đủ (node $(node -v), ffmpeg, ffprobe, whisper-cli, yt-dlp, uv)")
fi
if command -v gh >/dev/null 2>&1; then
  SUMMARY+=("Tuỳ chọn: gh có sẵn (không bắt buộc)")
else
  SUMMARY+=("Tuỳ chọn: gh chưa cài (không bắt buộc, bỏ qua được)")
fi

# 1b. Thư viện Node của repo (playwright-core, dùng để điều khiển trình duyệt đăng TikTok)
if [[ -f "$REPO/node_modules/playwright-core/package.json" ]]; then
  SUMMARY+=("Thư viện Node: có sẵn (node_modules/playwright-core)")
elif (( INSTALL )); then
  command -v npm >/dev/null 2>&1 || { echo "Thiếu npm (đi kèm node). Cài node rồi chạy lại." >&2; exit 1; }
  if (cd "$REPO" && npm ci); then
    SUMMARY+=("Thư viện Node: đã chạy npm ci")
  else
    echo "npm ci thất bại. Kiểm tra mạng rồi chạy lại: cd \"$REPO\" && npm ci" >&2
    SUMMARY+=("Thư viện Node: npm ci THẤT BẠI (chạy lại: cd \"$REPO\" && npm ci)")
    PROBLEMS=$((PROBLEMS + 1))
  fi
else
  echo "Thiếu: node_modules/playwright-core. Chạy: cd \"$REPO\" && npm ci   (hoặc chạy lại: bash \"$REPO/install.sh\" --install)"
  SUMMARY+=("Thư viện Node: THIẾU node_modules/playwright-core")
  PROBLEMS=$((PROBLEMS + 1))
fi

# 1c. Google Chrome (chỉ kiểm tra, không bao giờ tự cài)
if [[ -d "/Applications/Google Chrome.app" ]] || [[ -n "$(mdfind "kMDItemCFBundleIdentifier == 'com.google.Chrome'" 2>/dev/null | head -n 1)" ]]; then
  SUMMARY+=("Google Chrome: đã cài")
else
  echo "Thiếu: Google Chrome. Tự tải và cài từ https://www.google.com/chrome rồi chạy lại install.sh (script này không cài Chrome)."
  SUMMARY+=("Google Chrome: THIẾU (cần để dựng clip và chăm sóc kênh)")
  PROBLEMS=$((PROBLEMS + 1))
fi

# 2. Thư mục làm việc
mkdir -p "$BASE/work/_inbox" "$BASE/models" "$SKILLS_DIR"
SUMMARY+=("Thư mục: $BASE/work/_inbox, $BASE/models")

# 3. config.json
if [[ -f "$CONFIG" ]]; then
  SUMMARY+=("Cấu hình: giữ nguyên $CONFIG")
else
  node -e '
    const fs = require("fs");
    const c = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    c.workDir = "~/VideoAgent/work";
    c.modelPath = "~/VideoAgent/models/ggml-large-v3-turbo.bin";
    c.profileDir = "~/VideoAgent/browser-profile";
    c.repoPath = process.argv[3];
    fs.writeFileSync(process.argv[2], JSON.stringify(c, null, 2) + "\n");
  ' "$REPO/config.example.json" "$CONFIG.part" "$REPO"
  mv "$CONFIG.part" "$CONFIG"
  SUMMARY+=("Cấu hình: đã tạo $CONFIG (workDir, modelPath, profileDir, repoPath đã có đường dẫn thật; driveMedia, docsDir, sheetId còn PLACEHOLDER, chạy skill ti-setup để điền)")
fi
# Config có sẵn không bị sửa; thiếu repoPath (khuôn dựng cần biết gói nằm đâu) thì chỉ báo dòng cần thêm.
if ! node -e 'const c = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); process.exit(typeof c.repoPath === "string" && c.repoPath ? 0 : 1)' "$CONFIG" 2>/dev/null; then
  echo "Thiếu repoPath trong $CONFIG (khuôn dựng và skill cần biết gói nằm ở đâu). Thêm đúng dòng này vào config.json:"
  echo "  \"repoPath\": \"$REPO\","
  SUMMARY+=("Cấu hình: THIẾU repoPath (xem dòng cần thêm ở trên; script không tự sửa config có sẵn)")
  PROBLEMS=$((PROBLEMS + 1))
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

# 6. Skill HyperFrames (dùng để dựng video; cài từ nguồn chính thức của HyperFrames, script này không tự tải)
HF_MISSING=()
for hf in hyperframes hyperframes-core hyperframes-cli hyperframes-studio hyperframes-audio hyperframes-creative; do
  [[ -e "$SKILLS_DIR/$hf" ]] || HF_MISSING+=("$hf")
done
if (( ${#HF_MISSING[@]} )); then
  echo "Thiếu skill HyperFrames trong $SKILLS_DIR: ${HF_MISSING[*]}"
  echo "Cài skill HyperFrames (lệnh theo tài liệu của HyperFrames):"
  echo "  npx skills add heygen-com/hyperframes --all"
  SUMMARY+=("Skill HyperFrames: THIẾU ${HF_MISSING[*]}")
  PROBLEMS=$((PROBLEMS + 1))
else
  SUMMARY+=("Skill HyperFrames: đủ")
fi

# 7. Tóm tắt
echo
echo "== Kết quả cài đặt =="
for s in "${SUMMARY[@]}"; do echo "- $s"; done
if (( PROBLEMS )); then
  echo "Còn $PROBLEMS việc cần xử lý (xem ở trên)."
  exit 1
fi
echo "Xong. Bước tiếp theo: trong app Claude (mục Code), nạp skill ti-setup; đang theo BAT-DAU.md thì sang mốc 6."
