// Kiểm đầu vào: mọi thứ chủ kênh phải khai hoặc đưa trước khi Biên kịch lên kế hoạch.
// Chỉ đọc, không ghi gì. Mỗi mục có câu hỏi để hỏi chủ kênh và bước ti-setup lo mục đó.
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { docChienLuoc } from "./chien-luoc.mjs";
import { join } from "node:path";

export const TEN_KENH_MAU = "Kênh Mẫu Hư Cấu";
const SKILL_HYPERFRAMES = ["hyperframes", "hyperframes-core", "hyperframes-cli", "hyperframes-studio", "hyperframes-audio", "hyperframes-creative"];
const MUC_QUY_DINH = ["## Cấm", "## Phải có", "## Phải xin duyệt trước", "## Chưa rõ"];

export class LoiCauHinh extends Error {}

const laChuoi = (v) => typeof v === "string" && v.trim() !== "" && !v.includes("PLACEHOLDER");
const laThuMuc = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
const laFile = (p) => { try { return statSync(p).isFile() && statSync(p).size > 0; } catch { return false; } };
const doc = (p) => { try { return readFileSync(p, "utf8"); } catch { return null; } };
const docJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };

export function kiemDauVao({ configPath, home = homedir() } = {}) {
  const path = configPath ?? join(home, "VideoAgent", "config.json");
  if (!existsSync(path)) throw new LoiCauHinh(`Không tìm thấy file cấu hình (config.json): ${path}. Chạy install.sh trước.`);
  let c;
  try { c = JSON.parse(readFileSync(path, "utf8")) ?? {}; } catch (e) { throw new LoiCauHinh(`File cấu hình (config.json) không đọc được: ${path}: ${e.message}`); }
  const mo = (p) => (typeof p !== "string" ? "" : p === "~" ? home : p.startsWith("~/") ? join(home, p.slice(2)) : p);
  const media = mo(c.driveMedia), docs = mo(c.docsDir), repo = mo(c.repoPath);
  const coDocs = laChuoi(c.docsDir) && laThuMuc(docs);
  const trong = (f) => (coDocs ? join(docs, f) : "");
  const skills = join(home, ".claude", "skills");
  const muc = [];
  const them = (id, nhom, ten, batBuoc, lyDo, hoi, buoc) => muc.push({ id, nhom, ten, bat_buoc: batBuoc, trang_thai: lyDo ? "thieu" : "co", ly_do: lyDo || "", hoi, buoc });
  const tuKiem = (id, ten, hoi, buoc, batBuoc = true) => muc.push({ id, nhom: "Kết nối", ten, bat_buoc: batBuoc, trang_thai: "tu_kiem", ly_do: "máy không tự kiểm được; trợ lý kiểm bằng công cụ của phiên", hoi, buoc });

  // Kênh
  const kenh = coDocs ? docJson(trong("kenh.json")) : null;
  const tenKenh = kenh && typeof kenh.ten_kenh === "string" ? kenh.ten_kenh.trim() : "";
  them("ten-kenh", "Kênh", "Tên kênh do chủ kênh đặt", true,
    !tenKenh ? "chưa có kenh.json hoặc chưa có ten_kenh" : tenKenh === TEN_KENH_MAU ? "tên kênh vẫn là tên mẫu của khuôn" : "",
    "Bạn đặt tên kênh là gì?", "Bước 9");
  them("lo-mat", "Kênh", "Lộ mặt hay chưa", true, ["an_danh", "lo_dien"].includes(c.phase) ? "" : "chủ kênh chưa chọn (config.phase)",
    "Theo ý tưởng kênh của bạn, bạn lộ mặt hay chưa lộ mặt?", "Bước 3");
  them("hashtag", "Kênh", "Hashtag riêng của kênh", true, laChuoi(c.channelHashtag) ? "" : "chưa có (config.channelHashtag)",
    "Hashtag riêng của kênh bạn là gì?", "Bước 3");
  const hoSo = coDocs ? doc(trong("ho-so-nhan-vat.md")) : null;
  them("ho-so-nhan-vat", "Kênh", "Hồ sơ nhân vật (câu chuyện của chủ kênh)", true,
    hoSo === null ? "chưa có ho-so-nhan-vat.md" : !hoSo.includes("Không kể") ? "hồ sơ chưa có ô Không kể" : !/Lộ mặt:/.test(hoSo) ? "hồ sơ chưa có dòng Lộ mặt" : "",
    "Kể em nghe, điều gì khiến bạn muốn làm kênh này vào lúc này?", "Bước 8");
  const quyDinh = coDocs ? doc(trong("quy-dinh-cong-ty.md")) : null;
  const thieuMuc = quyDinh === null ? [] : MUC_QUY_DINH.filter((h) => !quyDinh.includes(h));
  them("quy-dinh-cong-ty", "Kênh", "Quy định của công ty về việc đăng nội dung", true,
    quyDinh === null ? "chưa có quy-dinh-cong-ty.md" : thieuMuc.length ? `thiếu mục: ${thieuMuc.map((h) => h.slice(3)).join(", ")}` : "",
    "Nơi bạn làm có văn bản nào quy định việc đăng bài trên mạng xã hội không?", "Bước 8b");
  them("tu-cam", "Kênh", "Danh sách từ cấm", true, Array.isArray(c.bannedTerms) && c.bannedTerms.length ? "" : "danh sách trống (config.bannedTerms)",
    "Những tên công ty, sản phẩm, thương hiệu, tên người nào không được xuất hiện trong clip?", "Bước 3");
  them("tu-nhay-cam", "Kênh", "Danh sách từ nhạy cảm với nền tảng", true, laChuoi(c.sensitiveList) && laFile(mo(c.sensitiveList)) ? "" : "chưa có file (config.sensitiveList)",
    "Em đọc danh sách từ nhạy cảm với nền tảng, bạn rà và bổ sung giúp em nhé?", "Bước 3");
  them("bang-phong-cach", "Kênh", "Bảng phong cách đã duyệt", true, coDocs && laFile(trong("bang-phong-cach.md")) ? "" : "chưa có bang-phong-cach.md",
    "Bạn gửi em 3 đến 5 clip bạn thích để em lập bảng phong cách nhé?", "Bước 9");
  const thieuNhac = ["tam_su.mp3", "gon.mp3"].filter((f) => !(coDocs && laFile(trong(join("nhac", f)))));
  them("nhac-nen", "Kênh", "Hai bài nhạc nền có quyền dùng", true, thieuNhac.length ? `thiếu trong nhac/: ${thieuNhac.join(", ")}` : "",
    "Bạn có hai bài nhạc không lời được phép dùng (một bài êm, một bài sáng) chưa?", "Bước 10");

  // Nơi làm việc và đăng bài
  them("thu-muc-media", "Đăng bài", "Thư mục media trên Google Drive", true,
    !laChuoi(c.driveMedia) ? "chưa khai (config.driveMedia)" : !laThuMuc(join(media, "Video thô")) ? "chưa có thư mục Video thô" : "",
    "Thư mục nào trên Google Drive của bạn dùng để chứa clip?", "Bước 3");
  them("thu-muc-tai-lieu", "Đăng bài", "Thư mục tài liệu riêng của kênh", true, coDocs ? "" : "chưa khai hoặc chưa tồn tại (config.docsDir)",
    "Thư mục nào dùng để chứa tài liệu riêng của kênh bạn?", "Bước 3");
  them("sheet", "Đăng bài", "Google Sheet kế hoạch", true, laChuoi(c.sheetId) ? "" : "chưa tạo (config.sheetId)",
    "Em tạo bảng kế hoạch trên Google Sheets của bạn nhé?", "Bước 4");
  them("facebook", "Đăng bài", "Fanpage Facebook để đăng", true, laChuoi(c.facebookPageId) && laChuoi(c.composioFacebookAccount) ? "" : "chưa chọn fanpage (config.facebookPageId, composioFacebookAccount)",
    "Fanpage nào của bạn sẽ đăng clip?", "Bước 5");
  them("cach-dang-tiktok", "Đăng bài", "Cách đăng TikTok", true, ["thu_cong", "chrome", "trinh_duyet"].includes(c.tiktokMode) ? "" : "chủ kênh chưa chọn (config.tiktokMode)",
    "TikTok: bạn muốn tự hẹn giờ từ gói đăng em chuẩn bị, hay để em hẹn giúp qua Chrome của bạn?", "Bước 6");
  const tg = c.telegram ?? {};
  them("telegram", "Đăng bài", "Thông báo Telegram", false, laChuoi(String(tg.chatId ?? "")) && laChuoi(tg.tokenFile) && laFile(mo(tg.tokenFile)) ? "" : "chưa có mã chat hoặc file token (config.telegram)",
    "Bạn tạo bot Telegram qua @BotFather và tự lưu token vào file giúp em nhé?", "Bước 7");

  // Công cụ và skill
  them("model-chep-loi", "Công cụ", "Model chép lời", true, laChuoi(c.modelPath) && laFile(mo(c.modelPath)) ? "" : "chưa tải (config.modelPath)",
    "Em chạy lại install.sh --install để tải model chép lời (khoảng 1,6 GB) nhé?", "Bước 1");
  const thieuHf = SKILL_HYPERFRAMES.filter((s) => !existsSync(join(skills, s)));
  them("skill-hyperframes", "Công cụ", "Bộ skill HyperFrames (lấy từ nơi khác)", true, thieuHf.length ? `thiếu: ${thieuHf.join(", ")}` : "",
    "Em cài bộ skill HyperFrames bằng lệnh npx skills add heygen-com/hyperframes --all nhé?", "Bước 1");
  let cuaBoCai = [];
  try { cuaBoCai = readdirSync(join(repo, "skills")).filter((d) => d.startsWith("ti-")); } catch { /* repoPath sai: báo ở dưới */ }
  const thieuTi = cuaBoCai.filter((s) => !existsSync(join(skills, s)));
  them("skill-bo-cai", "Công cụ", "Skill của bộ cài đã liên kết", true,
    !cuaBoCai.length ? "không đọc được thư mục skills của bộ cài (config.repoPath)" : thieuTi.length ? `chưa liên kết: ${thieuTi.join(", ")}` : "",
    "Em chạy lại install.sh để liên kết skill nhé?", "Bước 1");

  // Loại chuyện của kênh (không bắt buộc: chưa khai thì máy dùng bộ mẫu của kênh tư vấn viên)
  const cl = docChienLuoc(kenh);
  them("loai-chuyen", "Kênh", "Loại chuyện và mốc riêng của kênh", false,
    !cl.ok ? `kenh.json.chien_luoc khai sai: ${cl.loi.join("; ")}` : cl.nguon === "mau" ? "chưa khai (kenh.json.chien_luoc), đang dùng bộ mẫu của kênh tư vấn viên" : "",
    "Em đề xuất các loại chuyện sẽ lặp lại trên kênh của bạn từ hồ sơ, bạn duyệt giúp em nhé?", "Bước 8");

  // Chăm sóc kênh (không bắt buộc: tài khoản không có loại Dashboard vẫn lên kế hoạch được)
  const tt = coDocs ? doc(trong("tuong-tac.json")) : null;
  them("cham-soc-kenh", "Chăm sóc kênh", "Cấu hình chăm sóc kênh", false,
    tt === null ? "chưa có tuong-tac.json" : tt.includes("PLACEHOLDER") ? "tuong-tac.json còn chỗ trống" : "",
    "Kênh của bạn thuộc ngách nào, tả trong một câu?", "Bước 12c");

  // Bài hình (không bắt buộc): bộ dựng hình của kênh có khuôn Canva
  let coKhuon = false;
  if (coDocs) {
    try {
      for (const d of readdirSync(trong("ho-so-kenh"))) if (laFile(join(trong("ho-so-kenh"), d, "bo-dung-hinh", "khuon.json"))) coKhuon = true;
    } catch { /* chưa có thư mục ho-so-kenh */ }
  }
  them("bai-hinh", "Bài hình", "Bộ dựng hình của kênh (khuôn Canva, icon, chữ hay dùng)", false, coKhuon ? "" : "chưa có ho-so-kenh/<bộ nhận diện>/bo-dung-hinh/khuon.json",
    "Bạn có muốn đăng thêm bài hình mỗi ngày không?", "Bước 12f");

  // Thứ máy không tự kiểm được: trợ lý kiểm bằng công cụ của phiên rồi mới coi là có
  tuKiem("ket-noi-google", "Connector Google Drive và Google Sheets", "Bạn bật connector Google Drive và Google Sheets trong app Claude giúp em nhé?", "Bước 4");
  tuKiem("ket-noi-facebook", "Composio đã nối Facebook", "Bạn mở Composio và nối Facebook, chọn đúng fanpage giúp em nhé?", "Bước 5");
  tuKiem("claude-in-chrome", "Tiện ích Claude in Chrome, đã đăng nhập TikTok và Facebook", "Bạn cài tiện ích Claude in Chrome và đăng nhập TikTok, Facebook trong Chrome đó giúp em nhé?", "Bước 12c");
  tuKiem("tac-vu-dinh-ky", "Các tác vụ định kỳ đã tạo và chạy thử không kẹt", "Bạn bấm Run now từng tác vụ và chọn cho phép luôn khi được hỏi giúp em nhé?", "Bước 12d");
  tuKiem("dashboard", "Bảng điều hành kênh mang tên kênh của chủ kênh", "Bạn mở bảng điều hành và bấm cho phép Google Sheets giúp em nhé?", "Bước 12b");

  tuKiem("ket-noi-canva", "Connector Canva (chỉ cần khi làm bài hình)", "Nếu làm bài hình: bạn bật connector Canva trong app Claude giúp em nhé?", "Bước 12f", false);

  const thieu = muc.filter((m) => m.trang_thai === "thieu");
  return { ok: !thieu.some((m) => m.bat_buoc), ten_kenh: tenKenh && tenKenh !== TEN_KENH_MAU ? tenKenh : "", muc, thieu: thieu.map((m) => m.id) };
}

export function inBaoCao(r) {
  const dong = [`Kênh: ${r.ten_kenh || "(chưa đặt tên)"}`, ""];
  const nhan = { co: "Có", thieu: "THIẾU", tu_kiem: "Trợ lý tự kiểm" };
  for (const nhom of [...new Set(r.muc.map((m) => m.nhom))]) {
    dong.push(`${nhom}:`);
    for (const m of r.muc.filter((x) => x.nhom === nhom)) {
      dong.push(`  [${nhan[m.trang_thai]}] ${m.ten}${m.bat_buoc ? "" : " (không bắt buộc)"}  (${m.id}, ${m.buoc})${m.trang_thai === "thieu" ? `: ${m.ly_do}` : ""}`);
      if (m.trang_thai !== "co") dong.push(`      Hỏi chủ kênh: ${m.hoi}`);
    }
  }
  const batBuoc = r.muc.filter((m) => m.trang_thai === "thieu" && m.bat_buoc).length;
  dong.push("", r.ok ? "Đủ để lên kế hoạch (sau khi trợ lý kiểm xong các mục tự kiểm)." : `Chưa đủ để lên kế hoạch: còn ${batBuoc} mục bắt buộc.`);
  return dong.join("\n");
}

/** Chỉ các câu cần hỏi chủ kênh: mục bắt buộc trước, rồi mục không bắt buộc; mục đã có thì không in. */
export function inCauHoi(r) {
  const can = r.muc.filter((m) => m.trang_thai !== "co");
  const xep = [...can.filter((m) => m.bat_buoc), ...can.filter((m) => !m.bat_buoc)];
  return xep.map((m, i) => `${i + 1}. ${m.hoi}${m.bat_buoc ? "" : " (không bắt buộc)"}`).join("\n");
}
