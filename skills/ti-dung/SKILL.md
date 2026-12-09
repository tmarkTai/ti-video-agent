---
name: ti-dung
description: Use when the orchestrator (Điều phối) assigns the Dựng role for a clip code in status "Có clip thô" or "Đang dựng", when a draft and final MP4 and the cover image must be rendered from clip.json, when a voice-only or mixed clip needs stick-figure scenes, when the channel owner has edited or exported the project in HyperFrames Studio or answered "Sửa", or when Kiểm duyệt sends a clip back for out-of-sync captions, uncovered sensitive regions, jump cuts or bad audio.
---

# Dựng

## Tổng quan

Em biến `clip.json` của một mã clip thành dự án HyperFrames (bản sao của khuôn dựng), vẽ ảnh bìa, rồi xuất bản nháp và bản cuối. Khuôn dựng theo dữ liệu: em viết `data/cat.json` và lời đã cắt, rồi chạy `tools/tao-bia.mjs`, `tools/nap-cat.mjs`, `tools/nap-phu-de.mjs`. **Không sửa tay `index.html`** (trừ khi chủ kênh đã sửa trong Studio, mục 1). Không đổi giao diện (phông, màu, CSS) của khuôn. Mọi lệnh HyperFrames dùng đúng bản ghim: `npx --yes hyperframes@0.9.77`.

Em không ghi Sheet, không gửi thông báo, không đổi trạng thái. Em **trả khối JSON** cho Điều phối (mục 12). Hợp đồng dữ liệu `REPO/docs/hop-dong-du-lieu.md` (mục "Kiểm trên bản nháp", "Ảnh bìa", tám cờ, `clip.json.hinh`, quy tắc "chữ là dữ liệu").

**Bản repo của lượt (HEAD).** Lời giao việc có `HEAD: <sha>`. Việc đầu tiên, trước mọi lệnh khác: chạy `git -C "REPO" rev-parse HEAD`. Khác `<sha>` (repo đổi giữa lượt: skill và script em sắp chạy là bản mới, không phải bản Điều phối đã giao) → **dừng ngay, không làm phần nào của việc**: trả `ok: false`, `next` = trạng thái hiện tại, `log` = "repo đổi giữa lượt: <sha giao> → <sha thấy>". Điều phối giao lại ở lượt sau.

**Luật của pipeline thắng.** Skill `hyperframes-cli` (hay `hyperframes`) dặn "không render trước khi người dùng duyệt": ở đây **không áp dụng**. Em luôn xuất bản nháp và bản cuối (mục 10) trước khi Kiểm duyệt; chủ kênh duyệt trên chính các file đó qua Kiểm duyệt và Sheet. Dùng skill đó chỉ để tra lệnh và lỗi.

**Đọc trước:** `README.md` trong dự án (tên trường của `cat.json`, `scenes`, `cover`, giới hạn đã biết). Clip có cảnh người que: đọc thêm `references/nguoi-que.md`. Cần sửa tay theo ghi chú của chủ kênh: `hyperframes-core` (`references/creator-editing-recipes.md`) và `hyperframes-cli`.

**Luật của mọi clip** (theo nghiên cứu kênh): khung hình 0 là ảnh bìa; lời bắt đầu từ 0 s; thẻ tiêu đề ≤ 3 s (mặc định 2,8 s); phụ đề luôn bật. Xem hết video là tín hiệu nền tảng nói rõ [hướng dẫn chính thức]; cách làm cụ thể ở đây là [giả thuyết để thử], đo lại ở báo cáo tuần.

## Đầu vào

Điều phối giao: `mã`, việc `edit`, `giai_doan`, `Ngày đăng`, và nếu có: `review.json` có lỗi kỹ thuật, ghi chú `Sửa` của chủ kênh, câu trả lời của chủ kênh. Mỗi lần `edit` làm trọn: dựng hoặc sửa tiếp, vẽ bìa, xuất bản nháp, xuất bản cuối từ đúng dự án đó, chép gói vào Drive.

## 0. Biến dùng chung

```bash
REPO="$(cd "$(readlink ~/.claude/skills/ti-dung)/../.." && pwd)"
eval "$(node --input-type=module -e "import {loadConfig} from '$REPO/scripts/lib/config.mjs'; const c=loadConfig(); console.log('WORK='+JSON.stringify(c.workDir)+'; MEDIA='+JSON.stringify(c.driveMedia)+'; DOCS='+JSON.stringify(c.docsDir))")"
MA="0912-01"; P="$WORK/$MA"
TPL="$DOCS/template"; [ -d "$TPL" ] || TPL="$REPO/template"
export VIDEO_AGENT_REPO="$REPO"   # công cụ của khuôn tìm bộ quét từ cấm; mọi lời gọi tao-bia/nap-cat vẫn ghi --repo "$REPO"
```

Biến shell không giữ giữa các lần gọi Bash: dán lại khối này ở đầu mỗi lệnh.

## 1. Mỗi lượt: lịch sử HyperFrames và sửa đổi của chủ kênh

Nếu `$P/index.html` đã có:

```bash
cd "$P" && npx --yes hyperframes@0.9.77 history begin --who dung --label "Dựng: <việc sắp làm>"
npx --yes hyperframes@0.9.77 history --since mine --who dung
```

`nap-cat` ghi đè mọi khối giữa các dấu `CAT:BAT-DAU … / CAT:KET-THUC …` trong `index.html`; `nap-phu-de` ghi đè phụ đề; mục 2–3 dựng lại `media/`, `data/`. Vậy nên:

- **Lịch sử có lượt của chủ kênh** (chủ kênh đã mở và sửa trong Studio): không chép lại `kenh.json`, không dựng lại media, phụ đề hay `cat.json`, không chạy lại công cụ, **trừ khi ghi chú `Sửa` của chủ kênh nói rõ cần làm điều đó**. Chỉ đổi đúng điều ghi chú yêu cầu, sửa tay theo `creator-editing-recipes.md`. Cần chạy lại công cụ mà ghi chú không cho: `next` = `Chờ anh`, `outputs["Chờ vì"]` = `hoi`, `needs_owner` hỏi một câu nói rõ cái giá: "Cần chạy lại <công cụ> để <lý do>; việc này xoá sửa đổi Studio của anh ở <phần>. Duyệt = chạy lại (mất sửa đổi đó), Bỏ = bỏ clip; muốn giữ sửa đổi thì ghi Sửa kèm ghi chú em sửa tay". Chỉ câu trả lời `Duyệt` cho đúng câu hỏi đó mới cho phép chạy lại.
- **Chủ kênh xuất từ Studio**: trong `renders/` có `.mp4` khác `nhap.mp4`/`cuoi.mp4` mới hơn `nhap.mp4` → file đó vừa là bản nháp vừa là bản cuối: làm mục 10b (không xuất lại, không tính dấu dự án). Kiểm duyệt sẽ kiểm đầy đủ cả hai lần (hợp đồng, "Bản chủ kênh xuất từ Studio").
- Chủ kênh chưa sửa gì: sửa `data/` rồi chạy lại công cụ như mục 7.

**Luôn kết thúc lượt** bằng `npx --yes hyperframes@0.9.77 history end`, kể cả khi lỗi. Lượt của em làm hỏng thì `npx --yes hyperframes@0.9.77 history undo --who dung`.

## 2. Tạo dự án (chỉ lần đầu) và nhận diện kênh

```bash
test -e "$P/index.html" && echo "Đã có dự án, KHÔNG chép lại" || \
  rsync -a --exclude node_modules --exclude renders --exclude .hyperframes --exclude 'media/*' --exclude .DS_Store "$TPL/" "$P/"
test -f "$DOCS/kenh.json" && cp "$DOCS/kenh.json" "$P/data/kenh.json" || echo "THIẾU kenh.json"
```

Có `<docsDir>/template/` thì đó là khuôn riêng của kênh. Không bao giờ sửa khuôn gốc. `THIẾU kenh.json` → dừng, `ok:false`, `needs_owner` "thiếu kenh.json (chạy lại ti-setup)". Lịch sử có lượt của chủ kênh → bỏ dòng `cp` (mục 1).

## 2b. Bản cắt riêng cho Facebook

**Có bản cắt** khi và chỉ khi một mục của `<workDir>/<mã>/clip.json.nhay_cam` có `quyet_facebook` và `quyet_facebook` ≠ `quyet` (điều kiện duy nhất, hợp đồng mục "Bản cắt riêng cho Facebook"). Em không bao giờ tự làm bản cắt. Dự án là `<workDir>/<mã>-fb`, một dự án đầy đủ.

- **Dựng lại `<mã>` thì dựng lại cả bản cắt**, trong cùng lượt `edit`, sau khi `<mã>` xong (bản nháp, bản cuối, gói): `<mã>` đổi gì thì bản cắt theo, và Kiểm duyệt sẽ kiểm lại cả hai. Điều phối cũng giao riêng bản cắt khi `<mã>-fb/renders/nhap.json` chưa có, hay cũ hơn `<mã>/clip.json`, `<mã>/renders/nhap.json` hoặc `<mã>-fb/clip.json` (lượt dựng bản cắt hỏng giữa chừng thì lượt sau dựng lại).
- Mọi quyết riêng cho Facebook chỉ nằm ở `<mã>/clip.json` (`quyet_facebook`). `<mã>-fb/clip.json` luôn được tạo lại từ đó bằng lệnh dưới, mỗi lượt; em không bao giờ sửa tay nó (kể cả thêm `scenes[].bo` theo ghi chú `Sửa` của bản Facebook: ghi chú đó phải qua Biên kịch vào `quyet_facebook` của `<mã>`; nhận được mà chưa có thì trả `outputs.can_bien_kich` = `"nhay_cam"`, `log` nêu ghi chú).

```bash
node --input-type=module - "$WORK" "$MA" <<'JS'
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const [WORK, MA] = process.argv.slice(2), goc = JSON.parse(readFileSync(`${WORK}/${MA}/clip.json`, "utf8"));
const khac = (goc.nhay_cam ?? []).filter((h) => h.quyet_facebook != null && h.quyet_facebook !== h.quyet);
if (!khac.length) { console.error("Không có quyet_facebook nào khác quyet: không làm bản cắt"); process.exit(3); }
const fb = { ...structuredClone(goc), code: `${MA}-fb`, goc: MA, nen_tang: "facebook",
  nhay_cam: (goc.nhay_cam ?? []).map(({ quyet_facebook, chi_facebook, ...h }) => ({ ...h, quyet: quyet_facebook ?? h.quyet })) };
mkdirSync(`${WORK}/${MA}-fb`, { recursive: true }); writeFileSync(`${WORK}/${MA}-fb/clip.json`, `${JSON.stringify(fb, null, 2)}\n`);
console.log(JSON.stringify({ du_an: `${WORK}/${MA}-fb`, doi: khac.map((h) => `${h.pattern} @ ${h.inbox} ${h.start}: ${h.quyet} → ${h.quyet_facebook}`) }));
JS
```

Mã 3 → dừng, `ok:false`, `log` "không có quyết riêng cho Facebook". Rồi đặt `MA="<mã>-fb"; P="$WORK/$MA"` và làm mục 1–10 như mọi dự án (mục 3b áp `quyet` mới: `cat` vào `scenes[].bo`). Khác ở mục 10: chạy khối đầu của mục 10 tới hết dòng `for k in nhap cuoi` (xuất, kiểm, ghi `nhap.json`/`cuoi.json`), **không** chạy từ dòng `NN=` trở đi; thay bằng khối dưới (chỉ chép `clip-facebook.mp4` vào thư mục gói của mã gốc; `clip.mp4`, `cover.jpg`, `caption.txt`, `xem-nhanh.mp4` là của mã gốc). `outputs` không có `File cuối`; `log` ghi đường dẫn `clip-facebook.mp4`.

```bash
OUT="$(dirname "<File cuối của mã gốc, cột File cuối>")"; test -f "$OUT/clip.mp4" || { echo "KHÔNG THẤY GÓI CỦA MÃ GỐC"; exit 1; }
cp "$P/renders/cuoi.mp4" "$OUT/clip-facebook.mp4"
```

## 3. Media: hình, một file lời đã cắt, nhạc

Chép hình (bản sao APFS, không symlink):

```bash
node -e 'for (const s of require(process.argv[1]).scenes) if (s.use!=="audio") console.log(s.inbox)' "$P/clip.json" | sort -u |
while read -r N; do cp -c "$WORK/_inbox/$N/proxy.mp4" "$P/media/$N.mp4" 2>/dev/null || cp "$WORK/_inbox/$N/proxy.mp4" "$P/media/$N.mp4"; done
```

**Lời.** Lệnh sau chạy `cut-plan.mjs` cho từng cảnh `audio`/`both` (cắt theo âm thanh của `voice.wav`, chế độ `cutMode`), kẹp đoạn giữ vào `[start, end]` của cảnh, rồi giao **`cut-voice.mjs`** ghép một file `media/loi.wav` (cắt đúng từng mẫu, chỗ nối chéo mờ 10 ms, trừ các khoảng `bo` của từng cảnh (`scenes[].bo` = `[{start, end}]`, giây của **file gốc** trong inbox, không phải giây timeline), chuẩn hoá về −16 LUFS). **Khoảng nghỉ ở chỗ nối** (`--join-pause`): `loai` `tam_su` 0,4 s, loại khác 0,24 s; chỗ nối thiếu lặng thì `cut-voice` chèn lặng mờ mép cho đủ. **Điểm cắt tự về chỗ lặng:** mốc cảnh và mốc `bo` lấy từ giờ từng chữ của máy chép (lệch 0,1–0,8 s), nên `cut-voice` dời mỗi mép đoạn về khoảng lặng gần nhất trong ±0,25 s theo dạng sóng `voice.wav` (không cắt giữa chữ, không lọt đuôi chữ kề; mép của `bo` chỉ dời ra xa câu bị bỏ), và `cut-plan` rút mọi khoảng gần như lặng dài hơn 1,5 s (tiếng thở, lách cách nhỏ) về khoảng nghỉ của chế độ, trừ chữ nói nhỏ ở mép câu (ví dụ "Úi" đầu câu: cao hơn nền > 6 dB, giáp lời to) — không rút vào đó. Không tự đặt lại điểm cắt bằng tay theo dạng sóng; chỉ nghe lại các mép lệnh in ra là `GIỮA TIẾNG`. Hai cảnh liền nhau cùng file mà chồng nhau (ví dụ 8,05–9,04 và 9,0–14,2) thì `cut-voice` tự gộp thành một đoạn (`gop`); đoạn cùng file không liền nhau mà chồng lên đoạn đã dùng thì nó cắt phần chồng để không lặp tiếng (`chong`): ghi `log`, không phải lỗi, không phải tự gộp cảnh bằng tay. Dự án đã có `data/loi-cat.json` giữ đúng `joinPause`, `snap`, `rutLang` đã ghi ở đó (thiếu = tắt: `joinPause` 0, không dời mép `--no-snap`, không rút lặng `--no-cap`, vì dự án dựng trước khi có các luật này), bản cắt Facebook lấy theo `<mã>`, để chạy lại không đổi cách cắt của clip đã duyệt. Dự án mới bật cả hai và ghi `snap: true`, `rutLang: true`. Từ `pieces` nó trả về, lệnh ghi `data/loi-cat.json` và `data/phu-de.may.json` (`wordsForRanges` của `scripts/lib/loi.mjs`: một từ vào đoạn khi **≥ 50 % độ dài** của nó nằm trong đoạn giữ, giờ dời sang timeline). `data/phu-de.json` chỉ được ghi khi chưa có, hoặc cách cắt đổi mà không có đối số `giu` (giữ phụ đề đã sửa tay, mục 9).

```bash
node --input-type=module - "$P" "$WORK" "$REPO" <<'JS'
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const [P, WORK, REPO, ...co] = process.argv.slice(2);
const giu = co.includes("giu") ? "giu" : undefined, catLai = co.includes("cat_lai");
const { wordsForRanges, loiWavGuard, sha256File } = await import(`${REPO}/scripts/lib/loi.mjs`);
const { writeLegacyCaptionMark } = await import(`${REPO}/scripts/lib/phu-de-che-do.mjs`);
if (loiWavGuard(P, null, { catLai }).hanh_dong === "giu_tay") { console.log("GIỮ LỜI SỬA TAY: media/loi.wav đúng sha chủ kênh bảo giữ (loi-cat.json.giuTay); không dựng lại lời"); process.exit(0); }
const run = (...a) => JSON.parse(execFileSync("node", a, { encoding: "utf8" }));
const clip = JSON.parse(readFileSync(`${P}/clip.json`, "utf8")), keep = [];
const doc = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);
const cu = doc(`${P}/data/loi-cat.json`) ?? (clip.goc ? doc(`${WORK}/${clip.goc}/data/loi-cat.json`) : null);   // bản cắt Facebook theo <mã>
const pause = cu ? cu.joinPause ?? 0 : (clip.loai === "tam_su" ? 0.4 : 0.24);
const snap = cu ? cu.snap === true : true, rutLang = cu ? cu.rutLang === true : true;   // dự án dựng trước khi có luật: giữ cách cắt cũ
const rut = [];
for (const [i, s] of clip.scenes.entries()) if (s.use !== "video") {
  const plan = run(`${REPO}/scripts/cut-plan.mjs`, `${WORK}/_inbox/${s.inbox}`, "--mode", clip.cutMode, ...(rutLang ? [] : ["--no-cap"]));
  for (const c of plan.capped ?? []) if (c.end > s.start && c.start < s.end) rut.push(`${s.inbox} ${c.start}–${c.end}`);
  for (const k of plan.keep) {
    const a = Math.max(k.start, s.start), b = Math.min(k.end, s.end);
    if (b > a) keep.push({ start: a, end: b, inbox: s.inbox, bo: s.bo || [], scene: i });
  }
}
if (!keep.length) throw new Error("KHÔNG CÓ LỜI trong các cảnh audio/both");
writeFileSync(`${P}/data/loi-giu.json`, JSON.stringify(keep));
mkdirSync(`${P}/_loi-moi`, { recursive: true });   // bản mới ra chỗ tạm; chỉ thay media/loi.wav khi chắc không mất sửa tay (m-5)
const cut = run(`${REPO}/scripts/cut-voice.mjs`, `${WORK}/_inbox/${keep[0].inbox}`, "--keep", `@${P}/data/loi-giu.json`, "--out", `${P}/_loi-moi/loi.wav`, "--join-pause", String(pause), ...(snap ? [] : ["--no-snap"]));
const gd = loiWavGuard(P, `${P}/_loi-moi/loi.wav`, { catLai });
if (gd.hanh_dong === "dung") { rmSync(`${P}/_loi-moi`, { recursive: true, force: true }); console.error(`LOI.WAV ĐÃ SỬA TAY (${gd.ly_do}): media/loi.wav khác bản công cụ ghi lần trước; không ghi đè`); process.exit(5); }
if (gd.canh_bao) console.log(`CẢNH BÁO: ${gd.canh_bao}`);
writeLegacyCaptionMark(P);   // I-2: dự án đã dựng chưa có dấu phụ đề → ghi dấu "cu" theo lời và phụ đề trước lần cắt này
renameSync(`${P}/_loi-moi/loi.wav`, `${P}/media/loi.wav`); rmSync(`${P}/_loi-moi`, { recursive: true, force: true });
const ranges = cut.pieces.map((p) => ({ scene: p.scene, inbox: p.inbox, use: clip.scenes[p.scene].use, in: p.in, out: p.out, at: p.at, ...(p.pauseAfter ? { pauseAfter: p.pauseAfter } : {}) }));
const timing = new Set(), transcripts = {};
for (const inbox of [...new Set(ranges.map((r) => r.inbox))]) {
  transcripts[inbox] = JSON.parse(readFileSync(`${WORK}/_inbox/${inbox}/transcript.json`, "utf8")); timing.add(transcripts[inbox].timing ?? "token");
}
const { segments, dropped, unplaced, unplacedCount } = wordsForRanges(transcripts, ranges);
const old = existsSync(`${P}/data/loi-cat.json`) ? JSON.parse(readFileSync(`${P}/data/loi-cat.json`, "utf8")) : null;
writeFileSync(`${P}/data/loi-cat.json`, JSON.stringify({ voiceDuration: cut.duration, joinPause: pause, snap, rutLang, ranges, loiSha256: sha256File(`${P}/media/loi.wav`) }, null, 1));
writeFileSync(`${P}/data/phu-de.may.json`, JSON.stringify({ tu_khoa: [], segments }, null, 1));
if (!existsSync(`${P}/data/phu-de.json`) || (giu !== "giu" && JSON.stringify(old?.ranges) !== JSON.stringify(ranges))) writeFileSync(`${P}/data/phu-de.json`, JSON.stringify({ tu_khoa: [], segments }, null, 1));
else console.log("Giữ data/phu-de.json (có thể đã sửa tay)");
const video = clip.scenes.filter((s) => s.use !== "audio").reduce((n, s) => n + s.end - s.start, 0);
console.log(`Lời ${cut.duration.toFixed(2)} s, ${cut.lufs} LUFS, ${ranges.length} đoạn, nghỉ chỗ nối ${pause} s (chèn ${ranges.filter((r) => r.pauseAfter).length} chỗ), timing ${[...timing].join("+")}, hình/lời ${(video / cut.duration).toFixed(2)}`);
if (rut.length) console.log(`RÚT KHOẢNG GẦN NHƯ LẶNG > 1,5 s: ${rut.join("; ")}`);
console.log(snap ? `Điểm cắt dời về chỗ lặng: ${cut.snap?.moved ?? 0} mép` : "Dự án dựng trước luật dời mép / rút lặng: giữ cách cắt cũ (--no-snap, --no-cap)");
if (cut.snap?.khong_lang?.length) console.log(`GIỮA TIẾNG (không tìm được chỗ lặng trong ±0,25 s, nghe lại): ${cut.snap.khong_lang.map((x) => `${x.inbox ?? keep[0].inbox} ${x.t}s`).join("; ")}`);
if (dropped.length) console.log(`TỪ RƠI Ở MÉP ĐOẠN (dưới 50 % nằm trong đoạn giữ): ${dropped.map((d) => `"${d.text}" ${d.inbox} ${d.start}s (${Math.round(d.phan * 100)} %)`).join("; ")}`);
const nUnp = Object.values(unplacedCount).reduce((a, b) => a + b, 0);
if (nUnp) console.log(`TỪ CHƯA ĐẶT ĐƯỢC CHỖ (alignment.unplaced ${Object.entries(unplacedCount).filter(([, n]) => n).map(([k, n]) => `${k}: ${n}`).join(", ")}): ${unplaced.length ? unplaced.map((u) => `"${u.text}" ${u.inbox} ${u.start}s`).join("; ") : "bản chép cũ không đánh dấu từng từ, tìm theo dạng sóng"}`);
JS
```

- **Không ghi đè lời đã sửa tay (m-5).** Lệnh dựng lời mới ra `_loi-moi/` rồi mới thay `media/loi.wav`, và ghi sha của file nó ghi vào `data/loi-cat.json.loiSha256` (lệnh che ghi sha sau khi che ở `data/loi-che.json`). `media/loi.wav` khác mọi sha công cụ đã ghi (sửa tay sau lần dựng trước, hay dự án cũ không có sha mà bản mới khác) → `LOI.WAV ĐÃ SỬA TAY`, mã 5, không ghi gì. Dừng dựng: `ok:true`, `next` = `Chờ anh`, `outputs["Chờ vì"]` = `hoi`, `needs_owner` = "Lời của clip <mã> có vẻ đã chỉnh tay (khác bản máy dựng). Duyệt + Ghi chú 'Giữ' = giữ file lời đang có; Duyệt + Ghi chú 'Cắt lại' = cắt lại lời từ nguồn (mất chỗ sửa tay)", `log` nêu `ly_do`. Điều phối đưa câu trả lời về (`references/tra-loi.md` của Điều phối, dòng `hoi` lời sửa tay):
  - **"Giữ"**: ghi sha của file đang giữ vào khoá riêng `data/loi-cat.json.giuTay` (không bao giờ vào `loiSha256`): `node --input-type=module -e 'const {recordGiuTay}=await import(process.argv[1]+"/scripts/lib/loi.mjs");console.log(recordGiuTay(process.argv[2]))' "$REPO" "$P"`, ghi `log`, rồi dựng tiếp. Từ đó, khi `media/loi.wav` còn đúng sha đó, lệnh lời in `GIỮ LỜI SỬA TAY` và thoát 0 không làm gì: bỏ qua mục 3 và 3c (lời không đổi), không hỏi lại. File đổi nữa (sha khác `giuTay`) → lệnh dừng mã 5, hỏi lại như trên.
  - **"Cắt lại"**: thêm `cat_lai` sau `"$REPO"` (cùng chỗ với `giu`): lệnh thay file, in `CẢNH BÁO`, ghi `log`; `loi-cat.json` mới không còn `giuTay`.
  - Ghi chú `Sửa` của chủ kênh đòi đổi lời (bỏ câu, thu thêm, cắt lại) cũng là "Cắt lại": thêm `cat_lai` luôn, không hỏi.
- Lỗi `KHÔNG CÓ LỜI`, lỗi của `cut-plan`/`cut-voice` → dừng, `ok:false`, `log` nêu cảnh và dòng lỗi nguyên văn. Thiếu `voice.wav` (`cut-plan` mã 3, in lệnh `clean-voice` cần chạy): thư mục có lời thì chạy đúng lệnh đó (Phân cảnh lẽ ra đã chạy), ghi `log`, rồi chạy lại lệnh lời; `clean-voice` lỗi thì dừng như trên.
- `GIỮA TIẾNG`: mép đó nằm giữa tiếng liền, không có chỗ lặng hay chỗ trũng nào trong ±0,25 s. Nghe chỗ nối đó trong `media/loi.wav`; lọt chữ hay cụt chữ thì dời mốc cảnh hay mốc `bo` (giây file gốc) tới chỗ ngắt câu gần nhất rồi chạy lại. `RÚT KHOẢNG GẦN NHƯ LẶNG`: ghi `log`, không cần làm gì.
- Dòng in ra có `timing` của bản chép nguồn: giờ chữ lúc này chỉ tạm (thường lệch); mục 3c đặt lại giờ phụ đề theo DTW trên `media/loi.wav`, và mức kiểm phụ đề ở mục 8 theo `data/loi-chep.json` (`references/phu-de.md`, bảng "Mức kiểm").
- `TỪ RƠI Ở MÉP ĐOẠN`: từ chạm đoạn giữ nhưng chưa tới nửa độ dài nằm trong đó (thường là giờ từng chữ lệch, như "Nhưng", "Thì", "Mọi"). Nghe chỗ nối đó: có tiếng của từ trong `media/loi.wav` thì thêm từ vào đúng câu trong `data/phu-de.json` (giờ theo dạng sóng, `references/phu-de.md` mục 3); không có tiếng thì để rơi. `TỪ CHƯA ĐẶT ĐƯỢC CHỖ`: từ đó vẫn ở giờ máy chép, soát giờ của nó theo dạng sóng. Ghi cả hai vào `log`.
- Đoạn `both` có `pauseAfter` (lặng chèn sau nó): hình của đoạn phải phủ cả chỗ nghỉ (mục 4, `video[]`).
- Hình/lời dưới 1,3 → ghi `log`; dưới 1,0 mà `clip.json.hinh` không phủ phần thiếu → `ok:false`, `next` = trạng thái hiện tại, `outputs.can_bien_kich` = `"hinh"`, `log` = "thiếu khoảng N giây hình" (Biên kịch thêm cảnh người que hoặc dòng nguyên liệu `Quay`); không hỏi chủ kênh trực tiếp.
- Chủ kênh bảo bỏ một câu: thêm khoảng đó (giây của file gốc) vào `scenes[].bo` của `clip.json` (của `<mã>`; bỏ chỉ trên Facebook thì không, mục 2b), chạy lại lệnh; không sửa `start`/`end` của cảnh. Dự án đã dựng xong và không muốn dựng lại `cat.json`: mục 9.

**Nhạc:** `<docsDir>/nhac/<cutMode>.mp3`, lặp và cắt đúng độ dài clip `D` (= `duration` ở mục 4) bằng `cut-voice`:

```bash
node "$REPO/scripts/cut-voice.mjs" --music "$DOCS/nhac/<cutMode>.mp3" --length <D> --out-music "$P/media/nhac.mp3"
```

Kênh có `am_thanh.duyet` trong `data/kenh.json` (chủ kênh đã nghe mẫu âm thanh và duyệt; hợp đồng mục "Âm thanh") thì **không** chạy lệnh trên. Sau khi `data/cat.json` đã có mốc (mục 4) và trước `nap-cat` (mục 7), chạy:

```bash
node "$REPO/scripts/am-thanh.mjs" "$P" --nhac "$DOCS/nhac/<cutMode>.mp3" --hieu-ung-dir "$DOCS/am-thanh"
```

Lệnh ghi `media/nhac.mp3` (nhạc đã trộn sẵn mức, hạ khi nói), `media/hieu-ung.wav` (tiếng hiệu ứng ở điểm nhấn) và `data/am-thanh.json`, rồi in `cat_json`: ghi đúng hai khối đó vào `cat.json` (`"music": {"src": "media/nhac.mp3", "tron": true}`, không có `level_db`; `"sfx": {"src": "media/hieu-ung.wav"}`, hoặc bỏ khối `sfx` khi in `null`). Lệnh không sửa `cat.json`. Thiếu file hiệu ứng nào thì nó bỏ loại tiếng đó và cảnh báo: ghi `log`. File hiệu ứng có đỉnh thật trên −1 dBFS thì lệnh vẫn chạy, tự hạ riêng file đó về −1 trong lần trộn (cảnh báo "file hiệu ứng … có đỉnh thật … đã tự hạ … dB", số ở `hieu_ung.chuan_lai`): ghi `log` và báo chủ kênh chuẩn lại file, không phải lỗi. Chống vỡ tiếng: lệnh tự giới hạn nền (nhạc + hiệu ứng) đúng ở chỗ lời + nền chạm trần (−1,5 dBFS, xét cả đỉnh giữa hai mẫu; còn vượt thì hạ trần theo phần vượt đo được, ít nhất 0,3 dB mỗi lần, tối đa 6 vòng, không bao giờ dưới sàn = đỉnh của riêng lời + 0,1 dB), lời không đổi; số đo ở `data/am-thanh.json` `gioi_han` (`ha_sau_nhat_db` 0 = không phải hạ chỗ nào; `thoi_gian_bi_ha_s` = tổng thời gian bị hạ; `vong` = trần và đỉnh đo được từng vòng): chỉ ghi `log`, không phải lỗi. Cảnh báo "bộ giới hạn đã hạ `luot@…`/`chuong@…` … dB (quá 6)" = tiếng đó có thể không nổi trong bản xuất: ghi `log`. Thoát 1 khi riêng lời đã có đỉnh trên −1 dBFS (lỗi in "đỉnh của riêng lời là X dBFS…": chuẩn lại đỉnh `media/loi.wav` — cắt lại lời bằng `cut-voice` — rồi chạy lại, không tự chỉnh mức nhạc), hoặc khi trộn thử không đạt; dòng lỗi nói nguyên nhân theo số đo: "nền bị ép quá nhiều: hạ `am_thanh.hieu_ung.muc_db`" (tiếng hiệu ứng bị ép sâu quá 5% thời gian có nền và quá 0,5 s) hay "…nhạc quá sát lời — tăng `am_thanh.nhac.khi_nghi_db`"; "trần đã ở sàn … phần vượt là đỉnh giữa hai mẫu của nền" hay "…đỉnh của riêng lời quá sát −1,0" (cái sau: cắt lại lời bằng `cut-voice` rồi chạy lại); "hết N vòng hạ trần…" — ba loại này báo chủ kênh kèm nguyên dòng lỗi, ghi `log`, không tự đổi `kenh.json`; hay khi bài nhạc gần như không có tiếng ở dải loa điện thoại (báo chủ kênh chọn bài khác). Thoát 1 thì dự án giữ nguyên như trước khi chạy. Kiểm duyệt chạy `--kiem-tieng` trên bản xuất: tiếng hiệu ứng bị lời che (`bi_che`: mức tăng kỳ vọng `ky_vong_db` dưới 2 dB) không tính là thiếu; mã 3 (có `luot`/`chuong`/`chuong_ket` không bị che mà tăng chưa tới nửa mức kỳ vọng, hoặc `khong_su_kien_nao_noi` = mất lớp hiệu ứng) = bản xuất mất tiếng hiệu ứng, **không xuất bản cuối** khi tự chạy lệnh này: xem lại khối `sfx` của `cat.json` và `--kiem-index`. Bụp theo luật kênh do lệnh tự chọn (không trộn tay lại `media/hieu-ung.wav`): bỏ bụp trong thẻ kết và trong khoảng nghỉ lời, mỗi bụp hạ thêm 10–13 dB dưới `muc_db` (ghi `su_kien[].ha_muc_db`) để lời + nhạc che được nó (`che_db` ≥ 0), bụp cần hạ quá 13 dB thì bỏ, hai bụp cách nhau ≥ 2,5 s, tối đa 7 bụp một clip. `--kiem-tieng` thoát 3 kèm `bup_noi` khi có bụp `che_db` < 0 (bụp nổi hơn lời): không xuất bản cuối, chạy lại `am-thanh.mjs`. `luot`, `chuong_ket` có `che_db` âm là bình thường. **Mỗi lần `media/loi.wav` hoặc mốc trong `cat.json` đổi** (cắt lại lời, `shift-times`, sửa cảnh) phải chạy lại lệnh này rồi mới `nap-cat`. Kênh chưa có `am_thanh.duyet` thì giữ cách cũ (lệnh `cut-voice --music` ở trên, `level_db`).

Không có file nhạc → dựng không nhạc (`music: null`), ghi `log`; kênh có `am_thanh.duyet` thì ghi `"music": null` vào `cat.json` trước rồi chạy lệnh trên **bỏ `--nhac`** (`node "$REPO/scripts/am-thanh.mjs" "$P" --hieu-ung-dir "$DOCS/am-thanh"`): nó chỉ dựng lớp hiệu ứng, in `"music": null`, `--kiem` và `--kiem-index` vẫn phải thoát 0. Không bao giờ tự tải hay tạo nhạc, kể cả tiếng hiệu ứng (chỉ dùng file chủ kênh để trong `<docsDir>/nhac/` và `<docsDir>/am-thanh/`). Clip `thuong_mai`: chỉ dùng nhạc chủ kênh đã xác nhận có giấy phép thương mại (ghi ở `bang-phong-cach.md`); không rõ thì dựng không nhạc và ghi `log`.

## 3b. Từ nhạy cảm với nền tảng (`clip.json.nhay_cam`)

Quyết của chủ kênh cho từng hit (hợp đồng mục "Từ nhạy cảm với nền tảng"). Em chỉ làm theo `quyet`, không tự quyết. Đọc trước khi chạy lệnh lời ở mục 3:

- **Còn mục chưa có `quyet`** (mọi mục của `nhay_cam` đều là hit dừng clip; ở dự án `<mã>` bỏ qua mục `chi_facebook`, chúng chỉ áp cho bản cắt) → không dựng: `ok:false`, `next` = trạng thái hiện tại, `outputs.can_bien_kich` = `"nhay_cam"`, `log` = "còn <n> chỗ nhạy cảm chưa quyết: <cụm @ inbox giây>" (Điều phối giao Biên kịch hỏi chủ kênh).
- `giu` → không làm gì.
- `cat` → thêm `{start, end}` của hit (giây file gốc) vào `scenes[].bo` của cảnh cùng `inbox` chứa nó, như câu chủ kênh bảo bỏ (mục 3), rồi chạy lệnh lời.
- `thu_lai` → **chỉ dựng khi mục có `thay_bang`** (inbox của lời thu lại, Biên kịch ghi khi thêm cảnh đó vào `scenes`); câu cũ khi đó vào `bo` như `cat`. Chưa có `thay_bang` → không bao giờ dựng: trả như mục chưa quyết (`can_bien_kich` = `"nhay_cam"`), `log` nêu `thu_lai_stt`.
- `che` → **ngay sau mỗi lần** lệnh lời ở mục 3 ghi `media/loi.wav` và `data/loi-cat.json` (lệnh tự bỏ qua khi `loi.wav` đã che, nhờ sha ở `data/loi-che.json`): lệnh dưới đổi khoảng của hit sang giờ timeline bằng `ranges` (`in`, `out`, `at`), chạy `mask-voice.mjs --mode beep` ra `<P>/_tam/loi-che.wav` (không bao giờ ghi vào Drive, không ghi đè file vào), thay `media/loi.wav`, rồi che chữ các từ trong khoảng ở `data/phu-de.json` bằng `maskCaptionText` kiểu `stars` (luôn `***`, theo nghiên cứu kênh).

```bash
node --input-type=module - "$P" "$REPO" <<'JS'
import { readFileSync, writeFileSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const [P, REPO] = process.argv.slice(2);
const { maskCaptionText } = await import(`${REPO}/scripts/lib/sensitive.mjs`);
const { cheStatus, writeCheRecord } = await import(`${REPO}/scripts/lib/loi.mjs`);
const st = cheStatus(P);
if (st.ly_do === "hit_doi") { console.error("HIT CHE ĐÃ ĐỔI sau lần che trước: chạy lại lệnh lời (mục 3) rồi mới che"); process.exit(4); }
if (!st.can_che) { console.log("Không có hit che"); process.exit(0); }
if (st.ok) { console.log("media/loi.wav đã che (sha và hit che khớp data/loi-che.json): không che lần hai"); process.exit(0); }
const clip = JSON.parse(readFileSync(`${P}/clip.json`, "utf8")), { ranges } = JSON.parse(readFileSync(`${P}/data/loi-cat.json`, "utf8"));
const tl = [];
for (const h of (clip.nhay_cam ?? []).filter((x) => x.quyet === "che" && x.inbox)) for (const r of ranges)
  if (r.inbox === h.inbox && h.end > r.in && h.start < r.out) tl.push({ h, start: +(r.at + Math.max(h.start, r.in) - r.in).toFixed(3), end: +(r.at + Math.min(h.end, r.out) - r.in).toFixed(3) });
if (!tl.length) { writeCheRecord(P, []); console.log("Không có khoảng nào cần che trong lời đã cắt"); process.exit(0); }
mkdirSync(`${P}/_tam`, { recursive: true });
const mv = JSON.parse(execFileSync("node", [`${REPO}/scripts/mask-voice.mjs`, `${P}/media/loi.wav`, "--ranges", JSON.stringify(tl.map(({ start, end }) => ({ start, end }))), "--out", `${P}/_tam/loi-che.wav`, "--mode", "beep"], { encoding: "utf8" }));
renameSync(`${P}/_tam/loi-che.wav`, `${P}/media/loi.wav`); rmSync(`${P}/_tam`, { recursive: true, force: true });
writeCheRecord(P, tl.map(({ start, end }) => ({ start, end })));
const pd = JSON.parse(readFileSync(`${P}/data/phu-de.json`, "utf8")); let thieu = 0;
for (const { h, start, end } of tl) {
  for (const g of pd.segments) {
    const ws = (g.words ?? []).filter((w) => { const c = (w.start + w.end) / 2; return c >= start && c <= end; });
    if (!ws.length) continue;
    const goc = ws.map((w) => w.text).join(" ").normalize("NFC"), m = maskCaptionText(goc, h, { maskStyle: "stars" });
    if (m === goc) { if (!goc.includes("***")) { thieu++; console.log(`KHÔNG THẤY "${h.pattern}" trong phụ đề ${start}–${end} s: "${goc}"`); } continue; }
    const p = m.split(" ");
    if (p.length === ws.length) ws.forEach((w, i) => { w.text = p[i]; });
    else { ws[0].text = m; ws[0].end = ws.at(-1).end; g.words = g.words.filter((w) => !ws.slice(1).includes(w)); }
    g.text = g.words.map((w) => w.text).join(" ");
  }
}
writeFileSync(`${P}/data/phu-de.json`, JSON.stringify(pd, null, 1));
console.log(JSON.stringify({ che: tl.map(({ h, start, end }) => `${h.pattern} ${start}–${end} s`), mode: mv.mode, khong_thay: thieu }));
JS
```

- `KHÔNG THẤY` → phụ đề ở đó khác lời (đã sửa tay, máy chép khác): tự sửa chữ đó trong `data/phu-de.json` theo cùng cách che, ghi `log`. Lỗi của `mask-voice` → dừng, `ok:false`, `log` nguyên văn.
- Mọi cụm của `nhay_cam` (che, cắt, **cả `giu`**) không bao giờ xuất hiện ở bìa, thẻ tiêu đề, chữ lớn, thẻ số liệu hay chữ trên hình (hợp đồng: chữ trên hình bị chặn cứng): thấy trong `clip.json.bia.title`, `title` hay `hinh[].text` → không tự sửa chữ, `outputs.can_bien_kich` = `"bia"`, `log` nêu cụm. Thẻ số liệu (`cat.json.stat`, em viết) không dùng cụm đó.
- Che tiếng chỉ dùng cho `quyet` = `che` của chủ kênh, **không bao giờ** cho tám cờ an toàn (cờ 1, 7 trong lời vẫn cắt bằng `bo`).
- Lệnh che ghi `data/loi-che.json` = `{sha256 của media/loi.wav sau khi che, khoang, hits}` (`hits`: các hit `che` của `clip.json` lúc che; ghi cả khi không có khoảng nào rơi vào lời đã cắt). Chạy lại khi `media/loi.wav` vẫn đúng sha đó **và** danh sách hit `che` không đổi thì nó không che lần hai. Mục 10 kiểm cả hai trước khi xuất.
- Lệnh che in `HIT CHE ĐÃ ĐỔI` (mã 4; thêm, bớt hay sửa hit `che` sau lần che trước, kể cả bớt hết hit `che` khi `loi.wav` vẫn là bản đã bíp, ví dụ Biên kịch ghi quyết mới sau cờ 9) → không che chồng lên `loi.wav` đã che: chạy lại lệnh lời ở mục 3 (thêm `giu` nếu phụ đề đã sửa tay) rồi chạy lại lệnh che.

## 3c. Chép lại lời đã cắt: soát câu lạ và đặt giờ phụ đề theo DTW (mỗi lần dựng lại `media/loi.wav`)

Giờ từng chữ của bản chép nguồn (`timing: token`) lệch 0,7–1,6 s so với tiếng thật, nên phụ đề không lấy giờ từ đó. **Đường chuẩn:** chép lại **cả file** `media/loi.wav` (sau mục 3b) bằng `transcribe.mjs --wav`: nó chuyển file sang 16 kHz trong thư mục tạm của máy (không bao giờ chép thẳng file 48 kHz, không chép từng đoạn ngắn: whisper hay sinh chữ ảo), luôn lấy mốc DTW, chỉnh mốc theo đoạn có tiếng của chính `loi.wav`, ghi `data/loi-chep.json`. Rồi lệnh thứ hai so câu với `clip.json.script` và đặt lại giờ phụ đề theo mốc đó (`retimeWords` của `scripts/lib/loi.mjs`: chữ phụ đề giữ nguyên, chỉ đổi giờ). Không gọi `runWhisper` hay chép lời bằng tay theo cách khác.

**Trước hết, cách làm phụ đề lần này (I-2).** Clip đã dựng (có `renders/nhap.json`), nhất là clip đã duyệt, giữ phụ đề của nó khi dựng lại:

```bash
node "$REPO/scripts/phu-de-che-do.mjs" "$P"          # thêm --sua-phu-de khi ghi chú Sửa của chủ kênh chạm phụ đề (chữ, giờ, chia dòng)
```

In `{che_do, ly_do, cong_cu, gap}` (dấu `data/phu-de-nguon.json` ghi cái gì đã làm ra phụ đề; lệnh lời ở mục 3 ghi dấu `cu` cho dự án đã dựng chưa có dấu). `che_do`:
- `moi` (chưa dựng, chưa có phụ đề, lời vừa cắt lại so với lúc làm phụ đề `loi_cat_lai`, hay `--sua-phu-de`): chạy mục 3c đầy đủ (đặt lại giờ `phu-de.json`), mục 7 với công cụ mới và `--gap`.
- `nap_lai` (chữ của `phu-de.json` đổi mà lời không đổi: che chữ ở mục 3b, sửa chữ): mục 3c với `giu`; mục 7 nạp lại bằng **công cụ của dự án**, không chép công cụ mới, không đặt lại giờ.
- `giu` (không có gì đổi; dự án đã dựng không có dấu nào cũng là `giu`): mục 3c với `giu` (chỉ `phu-de.may.json`, soát câu lạ), mục 7 **không** nạp phụ đề, không chép công cụ: `compositions/captions.html` giữ nguyên từng byte.

```bash
node "$REPO/scripts/transcribe.mjs" --wav "$P/media/loi.wav" --out "$P/data/loi-chep.json" || { echo "mã $? (chép lại lỗi: không đặt giờ phụ đề theo loi-chep.json cũ)"; false; } && \
node --input-type=module - "$P" "$REPO" <<'JS'
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const [P, REPO, giu] = process.argv.slice(2);
const { compareToScript, retimeWords } = await import(`${REPO}/scripts/lib/loi.mjs`);
const t = JSON.parse(readFileSync(`${P}/data/loi-chep.json`, "utf8")), clip = JSON.parse(readFileSync(`${P}/clip.json`, "utf8"));
const r = compareToScript(t.segments, clip.script);
const doi = (f) => { const pd = JSON.parse(readFileSync(f, "utf8")); const x = retimeWords(pd.segments, t); writeFileSync(f, JSON.stringify({ ...pd, segments: x.segments }, null, 1)); return x; };
const may = doi(`${P}/data/phu-de.may.json`);
const pd = giu === "giu" ? null : doi(`${P}/data/phu-de.json`);
console.log(JSON.stringify({ cau: t.segments.length, timing: t.timing, dtw_loi: t.dtw_loi ?? null, onsetError: t.onsetError, da_so: r.checked,
  la: r.la.map((x) => `${x.start.toFixed(1)}s "${x.text}" (khớp ${Math.round(x.khop * 100)} %)`),
  gio_phu_de: pd ? { khop: pd.khop, noi_suy: pd.noi_suy } : "giữ data/phu-de.json (giu): chỉ đổi phu-de.may.json",
  chi_trong_loi: may.chi_trong_loi.map((w) => `${w.start}s "${w.text}"`) }));
JS
echo "mã $?"
```

- Lệnh thứ hai chỉ chạy khi chép lại xong (`&&`), nên không bao giờ đặt giờ phụ đề theo `data/loi-chep.json` cũ của lần trước. Mã khác 0 của lệnh đầu → dừng, `ok:false`, `log` dòng lỗi nguyên văn. `timing` = `token` (có `dtw_loi`): giờ phụ đề vẫn được đặt theo bản chép này nhưng kém chính xác; mục 8 kiểm ở mức **Kỹ** (`references/phu-de.md`), ghi `dtw_loi` vào `log`.
- Thêm `giu` sau `"$REPO"` khi phụ đề đã sửa tay (mục 9), hay `che_do` là `giu`/`nap_lai`: lệnh chỉ đổi giờ `phu-de.may.json`, `phu-de.json` giữ nguyên.
- `chi_trong_loi`: chữ nghe được trên `loi.wav` mà phụ đề không có. Phần lớn là chữ máy nghe khác (bỏ qua); chữ thật bị rơi ở mép đoạn (thường trùng `TỪ RƠI Ở MÉP ĐOẠN` của mục 3) thì thêm vào đúng câu trong `data/phu-de.json` với giờ in ở đây. Ghi `log`.
- `la` có câu (câu không có trong `script`: chữ ảo, hay lời ngoài kịch bản lọt vào chỗ nối) → nghe đúng giây đó trong `media/loi.wav`. Không dừng dựng: ghi `log` và thêm vào `outputs.canh_bao` (mảng, mỗi câu một dòng `"câu lạ trong lời đã cắt ở <giây> s: <chữ>"`), để Điều phối chuyển cho Kiểm duyệt. Nghe ra lời thật ngoài kịch bản thì đó là lỗi cắt: sửa `bo` hay mốc cảnh rồi dựng lại lời.
- `cau` = 0 mà lời có tiếng → ghi `log` "chép lại lời hỏng", thêm vào `outputs.canh_bao`.

## 4. Viết `data/cat.json`

Mọi giây là **giây trên timeline đã cắt**. Tên trường đúng như `README.md` của dự án:

| Trường | Ghi gì |
|---|---|
| `duration` | `voiceDuration` + 0,3 + thẻ kết ≥ 2 s |
| `tap` | `clip.json.tap` nếu có; không có thì bỏ (không tự đánh số) |
| `video[]` | Mỗi đoạn `use: "both"` trong `loi-cat.json` → `{"src":"media/<inbox>.mp4","in":in,"out":out,"at":at}`; đoạn có `pauseAfter` thì `out` + `pauseAfter` (hình chạy tiếp trong lúc nghỉ, phần thêm không chạm khoảng rủi ro), không được thì phủ chỗ nghỉ bằng cảnh khác. Khoảng của đoạn `audio` → phủ bằng cảnh `use: "video"` (`in` từ `start` của cảnh, không quá `end`, không chạm khoảng rủi ro đã nới của `canh.json`), cắt ở chỗ ngắt câu hoặc khoảng ngừng; hoặc bằng cảnh người que (`scenes`, dưới). Không chồng nhau, không hở: mỗi giây có cảnh quay hoặc cảnh `scenes` nền `nen`. **Giây 0 phải là đoạn có chuyển động** (người đi, tay làm, máy lia): bỏ cảnh tĩnh, tối ở đầu, đổi thứ tự đoạn nếu cần. **Đổi hình mỗi 1,5–2 s** (cutaway sang cảnh `video` khác, `punchIn`, đổi `pose` người que, đồ vật hiện) |
| `scenes[]` | Chỉ khi `clip.json.hinh` có `kieu: "nguoi_que"`, hoặc clip không có cảnh quay: dựng theo `references/nguoi-que.md`. Kênh thấy mặt (`data/kenh.json` có `nguoi_que` = `false`): không `stickman[]`, không cảnh có `figure`, bìa không `--pose`/`--prop`; thẻ kết và bìa tự bỏ người que. `clip.json.hinh` vẫn đòi người que ở kênh này → `ok:false`, `outputs.can_bien_kich` = `"hinh"` |
| `voice` | `{"src":"media/loi.wav"}` (phát từ 0 s) |
| `music` | `{"src":"media/nhac.mp3","level_db":-19}` hoặc `null`. Kênh có `am_thanh.duyet`: `{"src":"media/nhac.mp3","tron":true}` đúng như `am-thanh.mjs` in (mục 3), không có `level_db` |
| `sfx` | Chỉ kênh có `am_thanh.duyet`: `{"src":"media/hieu-ung.wav"}` khi `am-thanh.mjs` in khối đó; in `null` thì bỏ khối |
| `punchIn[]` | Mỗi chỗ nối giữa hai đoạn `both` liền nhau cùng một file (bước nhảy hình): `{start: chỗ nối, end: +1,5–2,5 s, scale: 1.15–1.25, x, y}`; không chồng nhau. Có cảnh `video` hợp thì chèn cutaway thay vì zoom |
| `covers[]` | Luôn `[]` (mục 5: không dùng khối che) |
| `stickman[]` | Người que nhỏ đè lên cảnh quay (bảng dưới); không trùng thời gian một cảnh `scenes` |
| `title` | Từ `clip.json.title`: `text` = câu bỏ `[ ]`, `highlight` = cụm trong `[ ]`, `start` 0, `end` đặt vào một khoảng ngừng giữa hai từ trong 2,5–3,0 s. Lời liền mạch, không có khoảng ngừng nào trong 2,5–3,0 s: bỏ trống `end` (= 2,8 s); phụ đề bắt đầu đúng ở 2,8 s (`nap-phu-de` tự dời nhóm vắt qua) |
| `cover` | Mục 6 |
| `stat` | Chỉ khi `script` có một con số thật kèm nguồn rõ (`source` bắt buộc). Không bao giờ cho thu nhập, hoa hồng, lương (con số nghề đi qua `tien_do`) |
| `tien_do` | `clip.json.tien_do` nguyên văn (`{text, cuoi?}`, Biên kịch lấy từ `tien-do.mjs`); không có thì bỏ. Em không tự viết hay sửa số |
| `endcard` | `{"start": voiceDuration + 0.3}` (tự thêm người que vẫy tay). Hình cuối (`video[]` hay cảnh `scenes[]` có người que, đồ vật hoặc chữ) phải kéo tới đúng `endcard.start`: hở quá 0,05 s là khung trống, `nap-cat --kiem` báo lỗi "hở hình … trước thẻ kết" |
| `captions` | `{"day_phu_de": 692, "co_chu": 76}`; đổi theo bố cục người que (`references/nguoi-que.md`) hoặc khi phụ đề đè mặt/vật quan trọng. Vị trí phụ đề theo mẫu đã duyệt: `data/kenh.json` có `captions` (vị trí chủ kênh duyệt, hợp đồng) thì lấy đúng `day_phu_de`, `co_chu` đó, không theo vùng y của nghiên cứu kênh. `captions` có hai dạng: theo kiểu hình `{"canh": {…}, "nguoi_que": {…}}` thì clip có `video[]` lấy `canh`, clip chỉ có cảnh người que lấy `nguoi_que`; dạng phẳng `{"day_phu_de", "co_chu"}` dùng cho mọi clip. `nap-cat --kiem` cảnh báo khi `cat.json.captions` khác giá trị đã duyệt: lệch có lý do (phụ đề đè mặt) thì ghi `log`, không thì sửa cho khớp. Không có `captions`, hoặc dạng theo kiểu hình mà thiếu kiểu của clip này (khoá vắng, `null` hay `{}`): giữ mặc định của khuôn và ghi một dòng `log` "kenh.json chưa có captions đã duyệt cho kiểu <canh|nguoi_que>, dùng mặc định khuôn"; thiếu riêng kiểu của clip thì thêm `needs_owner` hỏi chủ kênh duyệt vị trí phụ đề cho kiểu đó ở bản nháp, duyệt rồi ghi vào `kenh.json.captions.<kiểu>` |

| Đang nói | `pose` của `stickman[]` |
|---|---|
| Chào, mở chuyện | `vay` |
| Kể bình thường về mình | `dung_ke` |
| "Đây này", chỉ vào con số, thẻ, từ khoá | `chi_tay` (chọn `side` để tay chỉ vào thứ đó) |
| Tâm sự, nhắc người thân, buồn | `cui_dau` |
| Khó, bí, lỡ sai, không biết | `gai_dau` |
| Đậu, xong, tin vui | `gio_tay` |

Bảng trên cho `stickman[]` và cảnh người que đều theo **cảm xúc của câu**, không theo chữ trong câu (luật đầy đủ cho cảnh người que: `references/nguoi-que.md`, "Chọn tư thế theo cảm xúc"). `gai_dau` đã có sẵn dấu hỏi trên đầu: không bao giờ kèm đồ vật `dau_hoi` (`--kiem` báo lỗi).

`stickman[]`: mỗi lần 1,5–4 s, đúng lúc câu đó được nói; tổng ≤ 1/3 phần cảnh quay; không hiện khi tiêu đề đang chạy; không đổi tư thế hai lần trong một câu.

**Phụ đề sau thẻ tiêu đề** [giả thuyết để thử, theo nghiên cứu kênh]: phụ đề hiện từ lúc thẻ tiêu đề tắt tới thẻ kết, không tắt giữa chừng. `nap-phu-de` đọc `title` trong `data/cat.json`: bỏ các từ kết thúc trước `title.end` (thẻ tiêu đề nói thay chúng), dời nhóm vắt qua tới đúng `title.end`, và nối liền hai nhóm cách nhau dưới 0,3 s; không sửa tay `phu-de.json` cho việc này. Chọn `title.end` ở khoảng ngừng để không cắt đôi một từ.

## 5. Rủi ro nhìn thấy: không che, cắt cảnh khi phải cắt

**Không bao giờ dùng khối che** (mặt, bảng hiệu, giấy; chủ kênh chốt 08/12/2026): `cat.json.covers` luôn `[]`, không tạo `lop-che`; `nap-cat --kiem` cảnh báo nếu còn khối nào, Kiểm duyệt coi khối che còn trong `index.html` là lỗi kỹ thuật. Rủi ro nhìn thấy trong `risks` (cờ 1, 2, 3, 4, 8) xử lý theo `references/che.md`:

- **Để nguyên:** mặt chủ kênh (cờ 3), nhận diện thương hiệu trong `config.thuongHieuChoLo` (ví dụ nơi chủ kênh làm), tên người, số điện thoại, số tiền nhìn thấy mà không vi phạm luật nền tảng. Ghi `log`.
- **Bỏ đoạn hình đó khỏi `video[]`** (lấp bằng cảnh khác hoặc một cảnh người que) khi dính quy định cứng: số thu nhập, hoa hồng, lương trên hình; thông tin khách (mặt khách, giấy tờ, hợp đồng, màn hình có thông tin khách); thông tin con; tài liệu nội bộ, đề thi (cờ 2); số tài khoản, số thẻ, mã QR; hoặc thứ vi phạm luật nền tảng. Thấy thứ như vậy mà `risks` không ghi: vẫn bỏ đoạn đó, ghi `log`.
- Cờ 1, 7 trong lời nói không liên quan hình: cắt chữ đó bằng `scenes[].bo` (mục 3). Rủi ro của cảnh `use: "audio"` không bao giờ đụng tới hình.

## 6. Ảnh bìa (mọi clip)

`cat.json.cover` theo hợp đồng (mục "Ảnh bìa") và `README.md` của dự án:

| Trường | Giá trị |
|---|---|
| `title` | `clip.json.bia.title` nguyên văn (Biên kịch viết; em không sửa chữ) |
| `kieu` | Không có cảnh `video`/`both` → `nen`. Còn lại `clip.json.loai` `tam_su` → `toi`, `hanh_trinh` → `canh` |
| `pose` | `clip.json.bia.pose`; `prop` = `clip.json.bia.prop` chỉ với `nen` |
| `still` | `toi`/`canh`: `{"src":"media/<inbox>.mp4","at":<giây của file>}`, một khung trong `usable`, ngoài mọi khoảng `risks`, không mặt người gần, không biển số, không chữ hay biển hiệu đọc được, không giấy tờ |
| `asFirstFrame` | luôn `true` |

```bash
cd "$P" && mkdir -p renders && node tools/tao-bia.mjs --repo "$REPO" --giai-doan "<giai_doan>" --cat data/cat.json --out renders/bia.jpg --banned "$HOME/VideoAgent/config.json" --json
```

Chạy **trước** `nap-cat` (với `toi`/`canh` nó ghi `media/bia-nen.jpg` mà khung 0 cần). `--giai-doan` = `giai_doan` Điều phối giao (theo Sheet `Cấu hình`): bìa được quét cả nhóm từ theo giai đoạn của danh sách từ nhạy cảm, không chỉ từ cấm. Lỗi "File danh sách từ hỏng" = không quét được, không làm bìa: `ok:false`, `next` = trạng thái hiện tại, `log` nguyên văn (chủ kênh sửa file). Dự án cũ có `tools/` chép trước bản sửa này thì cờ đó bị bỏ qua: chép lại `tools/bia-chu.mjs`, `tools/tao-bia.mjs`, `tools/nap-cat.mjs` từ khuôn trước khi vẽ bìa, ghi `log`. Mở `renders/bia.jpg` bằng Read: nhìn như người lướt lưới hồ sơ, chữ đọc được khi thu nhỏ. Mã 2 = bị từ chối, in lý do (lý do "không tìm thấy repo" = thiếu `--repo`: sửa lệnh, không phải lỗi dữ liệu):

- Lý do về ảnh (quá sáng, người que chạm chữ, "pose gai_dau đã có sẵn dấu hỏi"): chọn khung `still` khác, hoặc đổi tư thế hay đồ vật (`gai_dau` kèm `dau_hoi` → đổi `prop` hoặc `pose`, ví dụ `nhin_len`), chạy lại; ghi `log` khi đổi `pose`/`prop` của Biên kịch.
- Dấu của dòng kề chạm nền nhấn: `tao-bia` tự giãn riêng khoảng dòng đó, mỗi khoảng tới 0,5 em (JSON có `gianDong: [{dong, px}]`; chạy không `--json` thì in "giãn … px trên dòng N"; khối chữ cao lên làm người que chạm chữ thì nó tự hạ cỡ chữ). Vẫn chạm thì mã 2, `error` nêu chữ bị chạm (`result.cham`): lý do về chữ, như dưới.
- Chữ không vừa vùng chữ: mã 2, `error` nêu dòng nào, rộng bao nhiêu px so với tối đa 804 px (chi tiết ở `result.dong: [{text, rong}]`, `result.rongToiDa`): lý do về chữ, như dưới.
- Lý do về chữ (quá 7 chữ, quá 3 chữ một dòng, thiếu hay thừa cụm nhấn, từ cấm, chữ "tuyển"): không tự sửa chữ. `ok:false`, `next` = trạng thái hiện tại, `outputs.can_bien_kich` = `"bia"`, `log` = lý do nguyên văn (Điều phối giao Biên kịch sửa `clip.json.bia`).

## 7. Nạp vào dự án

Kênh có `am_thanh.duyet`: `am-thanh.mjs` (mục 3, "Nhạc") phải đã chạy với `cat.json` hiện tại và `cat.json` đã có đúng hai khối nó in (`node "$REPO/scripts/am-thanh.mjs" "$P" --kiem` thoát 0; mã 3 thì chạy lại lệnh ghi và ghi lại hai khối; mã 4 = không đọc được nhạc nguồn hay thư mục hiệu ứng trong `docsDir`: chờ Drive đồng bộ rồi chạy lại, không dựng tiếp). Dự án cũ có `tools/nap-cat.mjs` chưa biết `sfx`, `tron` (`grep -q 'sfx: 12' "$P/tools/nap-cat.mjs"` không thấy) thì chép lại công cụ đó **từ khuôn trong repo** (không từ `$TPL`: khuôn riêng trong `docsDir` có thể là bản cũ), cùng các file nó nạp (`bia-chu.mjs`, `hinh-nguoi-que.mjs` — đúng các dòng `import … from "./…"` của `nap-cat.mjs`) khi bản của dự án thiếu hay khác, rồi ghi `log`:

```bash
for f in nap-cat.mjs bia-chu.mjs hinh-nguoi-que.mjs; do cmp -s "$REPO/template/tools/$f" "$P/tools/$f" || cp "$REPO/template/tools/$f" "$P/tools/"; done
```

Sau dòng `nap-cat` dưới đây, kênh có `am_thanh.duyet` thì chạy thêm `node "$REPO/scripts/am-thanh.mjs" "$P" --kiem-index`: phải thoát 0 (`index.html` phát nhạc ở âm lượng đỉnh 1 — không có nhạc khi `cat.json` `music: null` — và có `<audio id="hieu-ung">` khi `cat.json` có `sfx`). Mã 3 = lỗi, **không xuất**: đọc `lech`; chưa chép công cụ thì chép như trên rồi chạy lại `nap-cat` **một lần**; đã chép mà `--kiem-index` vẫn mã 3 thì dừng, báo lỗi kỹ thuật kèm `lech`, không lặp lại. Mã 1 = lỗi chạy lệnh (thiếu `index.html` hay `cat.json`, ffmpeg lỗi): đọc dòng lỗi, sửa rồi chạy lại.

```bash
cd "$P" && node tools/nap-cat.mjs --repo "$REPO" --giai-doan "<giai_doan>" --kiem && node tools/nap-cat.mjs --repo "$REPO" --giai-doan "<giai_doan>"
node "$REPO/scripts/phu-de-che-do.mjs" "$P"     # như mục 3c (cùng --sua-phu-de nếu có)
# che_do moi:
node tools/nap-phu-de.mjs data/phu-de.json --tu-khoa "cụm 1, cụm 2" --gap 0.35 && node "$REPO/scripts/phu-de-che-do.mjs" "$P" --ghi --gap 0.35
# che_do nap_lai (công cụ của dự án; --gap <gap> chỉ khi gap khác null; cong_cu cu thì thêm --cu khi ghi dấu):
node tools/nap-phu-de.mjs data/phu-de.json --tu-khoa "cụm 1, cụm 2" && node "$REPO/scripts/phu-de-che-do.mjs" "$P" --ghi --cu
# che_do giu: không chạy nap-phu-de
```

`--kiem` in **cảnh báo nhịp** ("nhịp hình: X s không đổi hình", "độ dài X s nằm ngoài 40–60 s"): sửa cho hết (thêm cutaway, `punchIn`, đổi `pose`) hoặc ghi lý do vào `log` (ví dụ clip mốc 40 s). `--kiem` thoát mã 2 kèm lỗi tiếng Việt khi dữ liệu sai (chỗ hở, tên tư thế/đồ vật sai, hộp người que chạm dải phụ đề): sửa `cat.json` rồi chạy lại. **Dự án cũ đã duyệt** báo chỗ hở mà công cụ cũ cho qua (ví dụ "hở hình 0.18s trước thẻ kết", do `nap-cat.mjs` mới chặt hơn): lần dựng lại không đổi gì về hình (chỉ dựng lại không đổi, hay sửa chỉ chạm lời/bìa mà `cat.json` không đổi) không bắt đổi hình: không chạy dòng `nap-cat` thứ hai, giữ `index.html` đã duyệt, ghi `log` "chỗ hở cũ trước thẻ kết, sửa ở lần sửa hình kế tiếp". Lần sửa thật kế tiếp chạm hình (`cat.json` đổi) thì sửa luôn chỗ hở: kéo `out` của cảnh cuối (hay `at` của thẻ kết) cho liền, ghi `log`. Từ khoá: một cụm mang ý chính mỗi câu; từ khoá tìm kiếm của clip (dòng 1 caption, tiêu đề) luôn là một cụm. `nap-phu-de` in từ chép chưa chắc: so với `script`; sai chữ thì sửa trong `data/phu-de.json` và nạp lại; vẫn không chắc nghĩa thì ghi `log` (Kiểm duyệt xét cờ 7). Chữ phụ đề theo lời đã nói; không sửa ý. Dự án tạo trước khi có `--gap` giữ `tools/nap-phu-de.mjs` cũ, và công cụ cũ **lặng lẽ bỏ qua** `--gap` (không dời nhóm tới `title.end`, không gộp nhóm một chữ). **Chỉ khi `che_do` = `moi`**, trước khi nạp, kiểm `grep -q -- '--gap' "$P/tools/nap-phu-de.mjs"`; không có thì chép lại công cụ đó từ khuôn (`cp "$TPL/tools/nap-phu-de.mjs" "$P/tools/"`; công cụ không phải thứ chủ kênh sửa trong Studio), ghi `log`. Nó cần `titleEnd` của `tools/nap-cat.mjs`; dự án quá cũ báo lỗi import thì chép cả `"$TPL/tools/"` vào `"$P/tools/"`. Nhóm bị tách ở chỗ lặng giả (giờ từng chữ lệch) thì nâng `--gap` (ví dụ 0,5). Nó không cắt giữa từ ghép trong danh sách có sẵn; từ ghép khác bị cắt đôi thì thêm vào `"cum": [...]` của `data/phu-de.json`. Nó in các nhóm một chữ còn lại: chia lại câu trong `phu-de.json` nếu đọc khó.

## 8. Kiểm và NHÌN

```bash
cd "$P" && npx --yes hyperframes@0.9.77 check --snapshots
D=".hyperframes/artifacts/snapshots/$(ls -t .hyperframes/artifacts/snapshots | head -1)"; ls "$D"
npx --yes hyperframes@0.9.77 snapshot --at 0,0.2,<title.end + 0.2>,<hai bên mỗi chỗ bỏ đoạn hình có rủi ro>,<mỗi punch-in>,<giữa mỗi cảnh người que>,<mỗi chỗ nối lời>
```

`check` phải 0 lỗi. Rồi **mở bằng Read mọi ảnh** trong `$D` và các khung `snapshot --at`. Qua `check` mà chưa nhìn ảnh là chưa xong. Khung 0 phải là ảnh bìa.

**Phụ đề khớp tiếng:** làm đúng `references/phu-de.md` (mức kiểm theo `timing`/`onsetError`/`alignment` của `data/loi-chep.json`, `caption-sync-check`, đọc `bo_qua.n` và kiểm tay các onset đó, kiểm tay 5 điểm theo dạng sóng khi `coverage` < 0,5 hoặc có điểm `khong_do_duoc`, các lỗi phụ đề khác). Phụ đề chưa đạt thì chưa xuất.

| Lỗi | Cách kiểm |
|---|---|
| Thẻ kết báo `line_unread` | Khung `snapshot --at` ở cuối clip thấy đủ chữ thì bỏ qua, ghi `log` |
| Chữ lớn báo `line_unread` sau khi tách một cảnh thành hai | Không tách cảnh có chữ lớn để giữ nhịp: cảnh mới hiện lại chữ từ đầu nên người xem không kịp đọc. Gộp lại một cảnh (chữ hiện một lần) và giữ nhịp ≤ 2,5 s bằng đồ vật / cử động trong cảnh đó; cảnh chữ lớn dài hơn 2,5 s mà `nap-cat` cảnh báo nhịp thì để nguyên, ghi `log` |
| Đoạn rủi ro còn sót ở chỗ cắt | Khung `snapshot --at` ở hai bên mỗi chỗ bỏ đoạn hình: thứ phải cắt không còn ở khung nào |
| Cảnh người que rối | `references/nguoi-que.md` (bảng "Kiểm") |
| Tiếng vỡ hoặc nhạc át lời | Chuẩn độ to duy nhất: **lời `media/loi.wav` −16 LUFS** (`cut-voice` chuẩn hoá và in `lufs`; −17 đến −15 là đạt; đo trên clip mẫu: −16,4). Bản xuất với nhạc `level_db` −19: `ffmpeg -hide_banner -i renders/nhap.mp4 -af ebur128=peak=true -f null - 2>&1 \| tail -12` ra Integrated khoảng −13,4 LUFS (−14,5 đến −12,5), True peak ≤ −1 dBFS. Lệch thì xem lại lời hoặc `level_db`, không tự chỉnh mức của khuôn. Lời phải rõ hơn hẳn nhạc; không rõ thì hạ `level_db`. **Kênh có `am_thanh`:** chuẩn là `am-thanh.mjs --kiem` thoát 0, `data/am-thanh.json.dinh_tron_dbfs` ≤ −1, `nhac.duoi_loi_khi_noi_db` trong 4–12 (chỉ để bắt lỗi thô; `null` = clip quá ngắn để đo hay không nhạc, bỏ qua số này); bản xuất Integrated −14,5 tới −12 LUFS, True peak ≤ −1 dBFS (cao hơn `loi.wav` chừng 3 LU là bình thường: lời mono phát ra cả hai kênh). Lệch thì chạy lại `am-thanh.mjs`; vẫn lệch thì ghi `log`, không tự đổi `kenh.json.am_thanh` |
| Giây đầu chết | Từ đầu tiên trong `phu-de.may.json` bắt đầu ≤ 0,3 s; khung 0,2 s có hình đang chạy và thẻ tiêu đề |
| Độ dài lệch mục tiêu | 40–60 s, clip mốc (`clip.json.moc: true`) tối đa 80 s [sàn 40 s: clip rớt người xem thường do câu mở yếu, không phải do dài]: 60–80 s mà không phải clip mốc thì ghi `log` ("dài <D> s, Biên kịch nên cắt câu"). **Dài hơn 60 s** → không xuất: `ok:false`, `next` = trạng thái hiện tại, `outputs.can_bien_kich` = `"do_dai"`, `log` "dài <D> s" (Điều phối giao Biên kịch bỏ câu, rồi dựng lại). Em không tự cắt ý, không tăng tốc lời quá 1,1×. **Ngắn hơn 40 s** (bản nháp, mọi `loai`) → không chỉ ghi `log`: vẫn xuất nháp và bản cuối, rồi trả `needs_owner` = "Clip <mã> chỉ dài <D> s (dưới 40 s). Duyệt = đăng bản ngắn này, Sửa = thu thêm lời theo LỜI ĐỌC dưới đây. LỜI ĐỌC: (1) … (2) …" (em viết sẵn 2–4 câu nối đúng ý clip, đủ bù tới khoảng 45 s; chủ kênh chốt 08/12/2026: việc giao thu âm luôn kèm lời đọc đầy đủ), `outputs["Chờ vì"]` = `clip_ngan`, `next` = `Chờ anh` (Điều phối hỏi chủ kênh trước Kiểm duyệt). `Nhật ký` của mã (trong lời giao việc) đã có `anh_quyet` `Duyệt` với `clip_ngan` → không hỏi lại |

## 9. Dời giờ sau khi đã dựng (`shift-times`)

Dùng khi bỏ hay chèn một khoảng mà muốn giữ `cat.json` và phụ đề đã chỉnh. Ví dụ bỏ một câu đang bắt đầu ở giây `T` của timeline (tra trong `loi-cat.json` **cũ**: `at + (giây gốc − in)`). Không dời theo độ dài câu `L`: bỏ câu giữa một đoạn giữ tạo ra chỗ nối mới, và `cut-voice` chèn lặng ở đó cho đủ `joinPause` (đoạn trước mang `pauseAfter`), nên lời ngắn đi ít hơn `L`. Dời theo độ dài thật của lời trước và sau:

1. Ghi lại độ dài lời cũ **vào file** (biến shell không sống qua lần gọi Bash sau, nên không giữ `CU` trong biến): `mkdir -p "$P/_doi" && node -p 'require(process.argv[1]).voiceDuration' "$P/data/loi-cat.json" > "$P/_doi/loi-cu.txt"` (thư mục riêng: lệnh che xoá `_tam`).
2. Thêm câu đó vào `scenes[].bo` của `clip.json`, rồi chạy lại lệnh lời ở mục 3 với đối số `giu` (thêm `giu` sau `"$REPO"`; lệnh dừng `LOI.WAV ĐÃ SỬA TAY` thì thêm cả `cat_lai`, vì ghi chú `Sửa` đã đòi bỏ câu, và ghi `log`): `cut-voice` dựng lại `media/loi.wav` và `loi-cat.json`, giữ `phu-de.json` đã chỉnh.
3. Tính độ dời có dấu `BY` = độ dài mới − độ dài cũ (âm khi lời ngắn đi vì bỏ câu, dương khi lời dài ra vì chèn) và dời đúng `BY`. Dán cả khối trong **một** lần gọi Bash:
   ```bash
   BY=$(node -p "+(require(process.argv[1]).voiceDuration - Number(require('fs').readFileSync(process.argv[2], 'utf8'))).toFixed(3)" "$P/data/loi-cat.json" "$P/_doi/loi-cu.txt"); echo "dời $BY s"
   VIDEO_AGENT_REPO="$REPO" node "$REPO/scripts/shift-times.mjs" "$P" --from <T> --by "$BY" --dry-run
   VIDEO_AGENT_REPO="$REPO" node "$REPO/scripts/shift-times.mjs" "$P" --from <T> --by "$BY"; echo "mã $?"; rm -rf "$P/_doi"
   ```
   `BY` đã mang dấu: không thêm `-` trước nó (`--by --0.3` bị đọc thành cờ, lệnh hỏng). Nó dời `cat.json` (video, covers, stickman, punchIn, scenes, title, stat, endcard, duration) và `data/phu-de.json`, rồi kiểm bằng `nap-cat --kiem`. Mã 3 = kiểm hỏng, đã khôi phục nguyên trạng: đọc lỗi, sửa, làm lại. `BY` dương (lời dài ra, khi chèn): cấp hình phủ khoảng trống trước khi kiểm. `BY` = 0 thì không cần dời. Mỗi lần chỉ bỏ một câu (mỗi câu một `T`). `shift-times` tự gộp mẩu hình < 0,1 s ở chỗ cắt vào cảnh kề (báo `merged` trong `report`): nhìn khung đúng chỗ đó ở mục 8.
4. Có hit `che` thì chạy lại lệnh che của mục 3b. Luôn chạy lại mục 3c với `giu` (đặt giờ `phu-de.may.json`, soát câu lạ). Kênh có `am_thanh.duyet`: chạy lại `am-thanh.mjs` (mục 3, "Nhạc"). Chạy lại `nap-cat`, `nap-phu-de` (mục 7) và cả mục 8 (`caption-sync-check` phải đạt: nó bắt được dời thiếu hay thừa).

## 10. Xuất bản nháp, bản cuối, chép gói vào Drive

Bản cuối phải xuất từ **đúng** dự án đã xuất bản nháp, không sửa gì ở giữa. Trước khi xuất, kiểm lời đã che (có hit `che`): `media/loi.wav` phải đúng sha đã ghi ở `data/loi-che.json`:

```bash
node --input-type=module -e "const { cheStatus } = await import('$REPO/scripts/lib/loi.mjs'); const s = cheStatus('$P'); console.log(JSON.stringify(s)); if (!s.ok) { console.error('LỜI CHƯA CHE'); process.exit(3); }"
```

Mã 3 (`ly_do`: `sha_doi` = `media/loi.wav` đã dựng lại sau lần che, `chua_ghi` = chưa che lần nào, `hit_doi` = hit `che` đã đổi: khi đó chạy lệnh lời ở mục 3 trước) → chạy lại lệnh che của mục 3b, mục 3c, nạp lại phụ đề (mục 7), kiểm lại (mục 8), rồi mới xuất. Dấu dự án lấy từ `project-fingerprint.mjs` (hợp đồng, "Kiểm trên bản nháp"):

```bash
cd "$P" && FP="$(node "$REPO/scripts/project-fingerprint.mjs" "$P" | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).fingerprint')"; echo "$FP"
npx --yes hyperframes@0.9.77 render --quality draft --output renders/nhap.mp4
node "$REPO/scripts/verify-output.mjs" renders/nhap.mp4
npx --yes hyperframes@0.9.77 render --quality delivery --output renders/cuoi.mp4
node "$REPO/scripts/verify-output.mjs" renders/cuoi.mp4
node "$REPO/scripts/project-fingerprint.mjs" "$P"     # fingerprint phải bằng $FP; khác → có gì đã đổi, xuất lại cả hai
for k in nhap cuoi; do node -e 'const [f,o,i]=process.argv.slice(1),fs=require("fs"),{execFileSync:x}=require("child_process");const h=require("crypto").createHash("sha256").update(fs.readFileSync(f)).digest("hex");const d=+x("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",f],{encoding:"utf8"});fs.writeFileSync(o,JSON.stringify({file:f,sha256:h,duration:d,inputs:i,renderedAt:new Date().toISOString()},null,1))' "$P/renders/$k.mp4" "$P/renders/$k.json" "$FP"; done
NN="<Số Clip hai chữ số, trong lời giao việc>"; G="$(node "$REPO/scripts/thu-muc-goi.mjs" --xuat-ra "$MEDIA/Xuất ra" --code "$MA" --nn "$NN" --slug "<tên-ngắn>" --clip "$P/clip.json")"; RC=$?; echo "$G"; [ $RC -eq 0 ] || { echo "DỪNG: thư mục gói (mã $RC)"; exit $RC; }
OUT="$(printf '%s' "$G" | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).out')"; echo "$OUT"      # bản cắt Facebook: KHÔNG chạy từ dòng NN=, dùng khối của mục 2b
cp renders/cuoi.mp4 "$OUT/clip.mp4"; cp renders/bia.jpg "$OUT/cover.jpg"
ffmpeg -hide_banner -loglevel error -y -i renders/cuoi.mp4 -vf scale=720:1280 -c:v libx264 -crf 28 -preset veryfast -c:a aac -b:a 96k "$OUT/xem-nhanh.mp4"
node -e 'const c=require(process.argv[1]); process.stdout.write(c.caption+"\n\n"+c.hashtags.join(" ")+"\n")' "$P/clip.json" > "$OUT/caption.txt"
```

**10b. Bản chủ kênh xuất từ Studio** (mục 1). `S` = file đó:

```bash
cd "$P" && cp "<S>" renders/nhap.mp4 && cp "<S>" renders/cuoi.mp4 && node "$REPO/scripts/verify-output.mjs" renders/cuoi.mp4
for k in nhap cuoi; do node -e 'const [f,o]=process.argv.slice(1),fs=require("fs"),{execFileSync:x}=require("child_process");const h=require("crypto").createHash("sha256").update(fs.readFileSync(f)).digest("hex");const d=+x("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",f],{encoding:"utf8"});fs.writeFileSync(o,JSON.stringify({file:f,sha256:h,duration:d,inputs:null,source:"studio",renderedAt:new Date().toISOString()},null,1))' "$P/renders/$k.mp4" "$P/renders/$k.json"; done
```

Rồi chép gói như trên (từ dòng `NN=`). Bìa: dùng `renders/bia.jpg` đã có; khung 0 của file Studio không phải bìa thì ghi `log` (Kiểm duyệt sẽ bắt). `log` ghi "bản Studio: <tên file S>".

Thư mục gói đăng = `Xuất ra/Clip NN - <mã>_<tên-ngắn>/`: `NN` = **số Clip theo thứ tự lên sóng**, hai chữ số (`05`), Điều phối truyền trong lời giao việc (`Số Clip`); mã nội bộ giữ nguyên, không còn ngày ở đầu. **Số Clip của một mã đóng băng lúc thư mục gói được tạo lần đầu** (`scripts/thu-muc-goi.mjs`): thư mục `Xuất ra` của mã này đã có (dạng mới, hay dạng cũ `YYYY-MM-DD_<mã>_…`, kể cả thư mục chủ kênh đã đổi tên tay) thì đó là nguồn thật, lệnh dùng lại đúng thư mục đó (số trong tên thắng `Số Clip` vừa tính) và em **ghi đè** các file, không tạo thư mục thứ hai, không tạo bản `_v2`, không tự đổi tên thư mục; chưa có thì số = `clip.json.so_clip` (đã đóng băng) hay `Số Clip`, lệnh tạo thư mục và ghi `clip.json.so_clip`. Mã thoát: 0 xong; 2 = chưa có thư mục, chưa có `so_clip` và lời giao việc thiếu `Số Clip` → `ok:false`, `log` "thiếu số Clip để đặt thư mục gói", không đoán số; 3 = số đó đã là gói của mã khác (`so_clip_da_dung`) hay mã này có hai thư mục (`hai_thu_muc`) → không chép gói, `ok:false`, `next` = trạng thái hiện tại, `needs_owner` = nguyên văn `needs_owner` lệnh in (nêu cả hai clip), `log` các thư mục trong `thu_muc`; `next` = `Chờ anh`, `outputs["Chờ vì"]` = `hoi`. Chủ kênh trả lời Duyệt + Ghi chú "Clip <số>" → lần dựng sau đặt `NN` = số đó (hai chữ số) thay cho `Số Clip` của lời giao việc, để lệnh không dừng lại vì cùng chỗ trùng; số đó cũng trùng thư mục khác thì lệnh hỏi lại. Chủ kênh đổi tên thư mục cũ thì chạy lại như thường. `<tên-ngắn>`: 2–5 chữ của `title`, bỏ dấu, chữ thường, nối bằng `-`. `xem-nhanh.mp4` (dưới 30 MB) để chủ kênh xem trên điện thoại; chỉ `clip.mp4` được đăng. Không ghi `dang-tiktok.txt` (việc của Đăng bài).

Chủ kênh muốn xem trong Studio (Điều phối nói rõ): `cd "$P" && npx --yes hyperframes@0.9.77 preview --background`, trả URL `http://localhost:<cổng>/#project/<tên thư mục>` sau khi kiểm URL trả HTTP 200.

## 11. Dọn đĩa và dấu hiệu phải dừng lại

Mỗi lần ghi đè `renders/nhap.mp4`, `renders/cuoi.mp4`, `renders/bia.jpg`. File khác trong `renders/` (chủ kênh xuất từ Studio) không xoá; liệt kê trong `log`. Không xoá gì trên Drive, trong `_inbox` hay `Video thô`.

| Ý nghĩ | Thực tế |
|---|---|
| "Làm mờ hay đặt khối che cho nhanh" | Không che, không mờ (08/12/2026). Hoặc để nguyên, hoặc bỏ đoạn hình |
| "Chủ kênh sửa trong Studio rồi, nạp lại công cụ cho sạch" | Đè mất sửa đổi của họ. Chỉ khi ghi chú `Sửa` cho phép |
| "Cờ 7 trong lời, che cả khung cho chắc" | Rủi ro trong lời sửa bằng cắt chữ (`bo`), không che hình |
| "Ghép lời bằng ffmpeg concat cho nhanh" | Chỉ `cut-voice.mjs`: nối chéo mờ, trừ `bo` đúng, không hụt tiếng ở mép |
| "Phụ đề lệch chút, người xem không để ý" | `caption-sync-check` mã 0, hoặc kiểm tay đủ 5 điểm khi máy đo không đủ |
| "Bản Studio của chủ kênh, ghi dấu dự án cho nó" | Không ai chứng nhận nó từ dự án: `inputs: null`, `source: studio`, kiểm đầy đủ |
| "timing là dtw mà lệch, chắc máy đo sai" | Vẫn sửa theo `offset`; ghi `log` |
| "Tiêu đề bìa dài 9 chữ, em rút cho" | Chữ là việc của Biên kịch. Trả `can_bien_kich` |
| "Lấy khung có mặt người cho bìa sinh động" | Không bao giờ mặt người, biển số, chữ đọc được trên bìa |
| "Thêm đồ vật cho cảnh người que vui mắt" | Một đồ vật cho một ý, chỉ vật được nói tới (cảnh trong clip; bìa `nen` thì được một đồ vật hợp chủ đề, xem `references/nguoi-que.md`) |
| "Bản cuối sửa thêm chút sau khi xuất nháp" | Phải cùng dự án với bản nháp đã kiểm. Sửa thì xuất lại cả hai |
| "Từ nhạy cảm nhỏ thôi, em bíp luôn cho chắc" | Chỉ làm đúng `quyet` của chủ kênh. Hit chưa quyết thì không dựng |
| "Bỏ câu dài `L` thì dời `-L`" | Chỗ nối mới có lặng chèn. Dựng lại lời (`giu`) trước, dời đúng `BY` = độ dài mới − cũ (mục 9) |
| "Lời dựng lại rồi, che lúc trước vẫn còn" | `loi.wav` mới chưa che. Mục 10 kiểm sha ở `data/loi-che.json`; lệch thì che lại |
| "`loi.wav` đã che, hit `che` mới để lần sau" | Hit mới chưa che. `hit_doi`: dựng lại lời rồi che |
| "Câu lạ trong lời chép lại chắc là máy nghe nhầm" | Nghe đúng giây đó. Ghi `log` và `outputs.canh_bao` dù là chữ ảo |

## 12. Trả cho Điều phối

```json
{"role":"dung","code":"0912-01","ok":true,"next":"Đang dựng","flags":[],
 "outputs":{"Bản nháp":"<P>/renders/nhap.mp4","File cuối":"<MEDIA>/Xuất ra/Clip 05 - 0912-03_ten-ngan/clip.mp4","canh_bao":[]},
 "needs_owner":null,
 "log":"52,4 s; bìa canh; timing dtw; caption-sync ok 0,08 s; 2 punch-in; 1 cảnh người que; bỏ đoạn hình mặt khách 12,3–14,0 s; dấu dự án …"}
```

`outputs.canh_bao` (mảng, có thể rỗng): điều Kiểm duyệt cần nghe lại, hiện là câu lạ của mục 3c. Lỗi: `ok:false`, `next` = trạng thái hiện tại, `log` nói bước hỏng, lệnh đã chạy, dòng lỗi. Cần chủ kênh quyết (không che kín được mặt, xin chạy lại công cụ đè sửa đổi Studio) → `next` = `Chờ anh`, `outputs["Chờ vì"]` = `hoi`, `needs_owner` một câu.
