#!/usr/bin/env bash
# Gỡ bộ skill ti-* khỏi máy. Chạy lại bao nhiêu lần cũng được.
#   bash uninstall.sh
# Chỉ gỡ các liên kết trong ~/.claude/skills trỏ vào đúng thư mục bộ cài này.
# Không xoá dữ liệu của bạn, không gỡ công cụ Homebrew, không đụng skill của người khác.
# Những thứ còn lại được in ra để bạn tự quyết.
set -euo pipefail

for a in "$@"; do
  case "$a" in
    -h|--help) awk 'NR>1 && /^#/ {sub(/^# ?/, ""); print; next} NR>1 {exit}' "$0"; exit 0 ;;
    *) echo "Không hiểu tham số: $a (script này không nhận tham số nào ngoài --help)" >&2; exit 2 ;;
  esac
done

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE="$HOME/VideoAgent"
SKILLS_DIR="$HOME/.claude/skills"

REMOVED=()
if [[ -d "$SKILLS_DIR" ]]; then
  shopt -s nullglob
  for link in "$SKILLS_DIR"/ti-*; do
    [[ -L "$link" ]] || continue
    target="$(readlink "$link")"
    case "$target" in
      "$REPO"/skills/*) rm "$link"; REMOVED+=("$(basename "$link")") ;;
    esac
  done
fi

echo "== Kết quả gỡ =="
if (( ${#REMOVED[@]} )); then
  echo "- Đã gỡ liên kết skill: ${REMOVED[*]}"
else
  echo "- Không có liên kết skill nào của bộ cài này trong $SKILLS_DIR"
fi
echo
echo "Còn lại trên máy, script này không xoá. Bạn tự quyết từng mục:"
echo "- Thư mục dữ liệu $BASE (config.json, model chép lời khoảng 1,6 GB, file làm việc). Muốn bỏ thì kéo vào Thùng rác."
echo "- Thư mục bộ cài $REPO. Muốn bỏ thì kéo vào Thùng rác."
echo "- Công cụ cài bằng Homebrew (node, ffmpeg, whisper-cpp, yt-dlp, uv): các app khác có thể đang dùng, nên giữ."
echo "- Skill HyperFrames trong $SKILLS_DIR: gỡ theo hướng dẫn của HyperFrames nếu không dùng nữa."
echo "- Các tác vụ định kỳ tên ti-* trong app Claude: mở mục Scheduled và tắt hoặc xoá từng cái, nếu không chúng vẫn chạy và báo lỗi."
echo "- Clip, Google Sheet, dashboard và tài liệu kênh trên Google Drive: là của bạn, không bị đụng tới."
