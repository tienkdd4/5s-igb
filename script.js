// =========================================================================
// [HÀM GIAO DIỆN] Bật/tắt chế độ Sáng (Aero Glass) và Tối (Neon Cyberpunk)
// =========================================================================
let isLightTheme = localStorage.getItem("AUDIT_5S_LIGHT_MODE") !== "0";

function applySavedTheme() {
  document.body.classList.toggle("light-mode", isLightTheme);
  const btn = document.getElementById("btnThemeToggle");
  if (btn) {
    btn.textContent = isLightTheme ? "🌙 Tối" : "☀️ Sáng";
    btn.style.background = isLightTheme ? "#130924" : "rgba(34,211,238,0.18)";
    btn.style.color = isLightTheme ? "#67e8f9" : "#22d3ee";
    btn.style.borderColor = isLightTheme ? "#c026d3" : "#22d3ee";
  }
}

window.toggleThemeMode = function () {
  isLightTheme = !isLightTheme;
  localStorage.setItem("AUDIT_5S_LIGHT_MODE", isLightTheme ? "1" : "0");
  applySavedTheme();
  if (typeof window.updateDashboard === "function") window.updateDashboard();
};

applySavedTheme();
// =========================================================================
// [CẤU HÌNH API & BIẾN TOÀN CỤC] Kết nối Google Apps Script của bạn
// =========================================================================
const GOOGLE_SHEET_API_URL ="https://script.google.com/macros/s/AKfycbwCkk0zHbDYAw-kLK0sr9Z5vLhXy9SnyedGd0d6ymBvAd7y9G0rwRHz8kCWzTomiV8cBA/exec";
const LOCAL_CACHE_KEY = "AUDIT_5S_SYSTEM_CACHE_V36";
const DRAFT_CACHE_KEY = "AUDIT_5S_CHECKLIST_DRAFT_V1";

let scheduleData = [];
let openListData = [];
let feedbackListData = [];
let currentAuditId = null;
let tempFailImages = {};
let isSyncingNow = false;
let adminPassword = "admin5s";
let auditorEmails = {};
let ccManagerEmails = "tnguyenthanh02@lear.com";
let companyHolidays = [];
let scoreTargetPercent = Number(localStorage.getItem("AUDIT_5S_TARGET_PCT")) || 75;
let isAdminUnlocked = sessionStorage.getItem("AUDIT_5S_ADMIN_OK") === "1";
// =========================================================================
// [HÀM KHÓA TRƯỚC NGÀY] Chặn mở phiếu nếu ngày lịch lớn hơn ngày hôm nay
// =========================================================================
function getTodayIsoStr() {
  const now = new Date();
  return (
    now.getFullYear() +
    "-" +
    String(now.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(now.getDate()).padStart(2, "0")
  );
}

function isFutureAuditDate(isoDateStr) {
  const s = String(isoDateStr || "").trim();
  if (!s) return false;
  return s > getTodayIsoStr();
}
// =========================================================================
// [HÀM QUẢN TRỊ ADMIN] Mở khóa, khóa phiên & đổi mật khẩu Admin
// =========================================================================
function updateAdminButtonUI() {
  const btn = document.getElementById("btnAdminLock");
  if (!btn) return;
  if (isAdminUnlocked) {
    btn.textContent = "🔓 Admin (Mở)";
    btn.style.background = "rgba(16,185,129,0.25)";
    btn.style.color = "#065f46";
    btn.style.borderColor = "#10b981";
  } else {
    btn.textContent = "🔒 Admin";
    btn.style.background = "rgba(244,63,94,0.22)";
    btn.style.color = "#9f1239";
    btn.style.borderColor = "#f43f5e";
  }
}

function requireAdminAuth(actionLabel) {
  if (isAdminUnlocked) return true;
  const entered = prompt(
    "🔐 Yêu cầu quyền Admin\nNhập mật khẩu (mặc định: admin5s) để " +
      (actionLabel || "thao tác") +
      ":"
  );
  if (entered === null) return false;
  if (String(entered).trim() === String(adminPassword).trim()) {
    isAdminUnlocked = true;
    sessionStorage.setItem("AUDIT_5S_ADMIN_OK", "1");
    updateAdminButtonUI();
    return true;
  }
  alert("❌ Mật khẩu không chính xác!");
  return false;
}

window.toggleAdminAuth = function () {
  if (isAdminUnlocked) window.lockAdminSession();
  else if (requireAdminAuth("mở khóa Admin")) {
    alert("✅ Đã mở khóa chế độ Quản trị Admin!");
  }
};

window.lockAdminSession = function () {
  isAdminUnlocked = false;
  sessionStorage.removeItem("AUDIT_5S_ADMIN_OK");
  updateAdminButtonUI();
  const stg = document.getElementById("settings");
  if (stg && !stg.classList.contains("hidden")) window.showPage("dashboard");
  alert("🔒 Đã khóa chế độ Quản trị Admin!");
};

window.changeAdminPassword = function () {
  if (!requireAdminAuth("đổi mật khẩu")) return;
  const inp = document.getElementById("newAdminPassInput");
  const val = inp ? inp.value.trim() : "";
  if (val.length < 4) {
    alert("⚠️ Mật khẩu mới phải có ít nhất 4 ký tự!");
    return;
  }
  adminPassword = val;
  inp.value = "";
  window.saveToGoogleSheet(false);
  alert("✅ Đã cập nhật mật khẩu Admin mới!");
};
// =========================================================================
// [HÀM XỬ LÝ NGÀY & ẢNH] Hỗ trợ ảnh Base64 lưu thẳng Sheet & link Drive cũ
// =========================================================================
function normalizeSheetDate(rawVal) {
  if (!rawVal) return { dateStr: "", isoDate: "" };
  const s = String(rawVal).trim();
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    const p = s.split("/");
    const dd = String(p.slice(0, 1).shift()).padStart(2, "0");
    const mm = String(p.slice(1, 2).shift()).padStart(2, "0");
    const yyyy = String(p.slice(2, 3).shift());
    return { dateStr: dd + "/" + mm + "/" + yyyy, isoDate: yyyy + "-" + mm + "-" + dd };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const p = s.split("-");
    return {
      dateStr: p.slice(2, 3).shift() + "/" + p.slice(1, 2).shift() + "/" + p.slice(0, 1).shift(),
      isoDate: s
    };
  }
  return { dateStr: s, isoDate: "" };
}

function extractDriveIdSafe(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s || s.startsWith("data:image/")) return "";
  if (/^[a-zA-Z0-9_-]{25,}$/.test(s)) return s;
  const m = /\/file\/d\/([a-zA-Z0-9_-]+)|\/d\/([a-zA-Z0-9_-]+)|[?&]id=([a-zA-Z0-9_-]+)/.exec(s);
  return m ? (m[1] || m[2] || m[3] || "") : "";
}

function makeDriveThumbUrl(fileId) {
  return "https://drive." + "https://google.com" + fileId + "&sz=w1000";
}

function resolveDisplayImageUrl(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  if (s.startsWith("data:image/")) return s;
  const fileId = extractDriveIdSafe(s);
  if (fileId) return makeDriveThumbUrl(fileId);
  return s;
}
// =========================================================================
// [HÀM NÉN ẢNH SIÊU NHẸ] Đảm bảo chuỗi ảnh < 38.000 ký tự để lưu vào 1 ô Sheet
// =========================================================================
function compressImageToBase64(file, cb) {
  if (!file) return;
  const objUrl = URL.createObjectURL(file);
  const img = new Image();
  img.onload = function () {
    let maxW = 320;
    let quality = 0.48;
    let w = img.width;
    let h = img.height;
    if (w > maxW) {
      h = Math.round((h * maxW) / w);
      w = maxW;
    }
    const c = document.createElement("canvas");
    c.width = Math.max(1, w);
    c.height = Math.max(1, h);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);

    let dataUrl = c.toDataURL("image/jpeg", quality);
    while (dataUrl.length > 38000 && quality > 0.18) {
      quality -= 0.08;
      dataUrl = c.toDataURL("image/jpeg", quality);
    }
    c.width = 0;
    c.height = 0;
    URL.revokeObjectURL(objUrl);
    cb(dataUrl);
  };
  img.onerror = function () {
    URL.revokeObjectURL(objUrl);
  };
  img.src = objUrl;
}
// =========================================================================
// [HÀM CHUẨN HÓA DỮ LIỆU SHEET] Nạp cấu hình, phản hồi, lịch & Open List
// =========================================================================
function normalizeSyncedPayload(data) {
  if (!data) return;
  if (data.configData) {
    const cfg = data.configData;
    if (cfg.adminPassword) adminPassword = String(cfg.adminPassword);
    if (cfg.auditorEmails && typeof cfg.auditorEmails === "object") auditorEmails = cfg.auditorEmails;
    if (cfg.ccEmails) ccManagerEmails = String(cfg.ccEmails);
    if (Array.isArray(cfg.holidays)) companyHolidays = cfg.holidays;
    if (Array.isArray(cfg.feedbacks)) feedbackListData = cfg.feedbacks;
    if (cfg.targetPercent) scoreTargetPercent = Number(cfg.targetPercent) || 75;
    if (Array.isArray(cfg.lines) && cfg.lines.length) {
      defaultMasterLines.splice(0, defaultMasterLines.length, ...cfg.lines);
    }
    if (Array.isArray(cfg.auditors) && cfg.auditors.length) {
      defaultMasterAuditors.splice(0, defaultMasterAuditors.length, ...cfg.auditors);
    }
    if (cfg.managedLines && typeof cfg.managedLines === "object") auditorManagedLines = cfg.managedLines;
    if (Array.isArray(cfg.questions) && cfg.questions.length) {
      checklistQuestions.splice(0, checklistQuestions.length, ...cfg.questions);
    }
  }
  if (Array.isArray(data.feedbackData)) feedbackListData = data.feedbackData;
  if (Array.isArray(data.scheduleData)) {
    const totalQ = checklistQuestions.length || 17;
    scheduleData = data.scheduleData.map(function (item) {
      const norm = normalizeSheetDate(item.isoDate || item.date);
      let res = item.results || {}, fail = item.failDetails || {};
      if (typeof res === "string") { try { res = JSON.parse(res); } catch (e) { res = {}; } }
      if (typeof fail === "string") { try { fail = JSON.parse(fail); } catch (e) { fail = {}; } }
      const st = String(item.status || "Chưa đánh giá").trim();
      const pc = Number(item.passCount) || 0;
      let sp = (item.scorePercent === "" || item.scorePercent === null || item.scorePercent === undefined) ? null : Number(item.scorePercent);
      if (st === "Hoàn thành" && (sp === null || isNaN(sp))) sp = Number(((pc / totalQ) * 100).toFixed(1));
      return Object.assign({}, item, {
        id: Number(item.id),
        date: norm.dateStr || String(item.date || "").trim(),
        isoDate: norm.isoDate || String(item.isoDate || "").trim(),
        year: String(item.year || (norm.isoDate ? norm.isoDate.slice(0, 4) : "")).trim(),
        month: String(item.month || (norm.isoDate ? norm.isoDate.slice(5, 7) : "")).trim().padStart(2, "0"),
        week: String(item.week || "").trim(),
        line: String(item.line || "").trim(),
        auditor: String(item.auditor || "").trim(),
        status: st,
        results: res,
        failDetails: fail,
        passCount: pc,
        scorePercent: sp
      });
    }).sort(function (a, b) { return a.isoDate !== b.isoDate ? a.isoDate.localeCompare(b.isoDate) : a.id - b.id; });
  }
  if (Array.isArray(data.openListData)) {
    openListData = data.openListData.map(function (item) {
      const norm = normalizeSheetDate(item.date), normDue = normalizeSheetDate(item.dueDate);
      return Object.assign({}, item, {
        uid: String(item.uid || (item.auditId + "_" + item.qNum)),
        auditId: Number(item.auditId),
        date: norm.dateStr || String(item.date || "").trim(),
        year: String(item.year || "").trim(),
        month: String(item.month || "").trim().padStart(2, "0"),
        week: String(item.week || "").trim(),
        line: String(item.line || "").trim(),
        auditor: String(item.auditor || "").trim(),
        qNum: Number(item.qNum),
        dueDate: normDue.isoDate || String(item.dueDate || "").trim(),
        isOk: item.isOk === true || String(item.isOk).toUpperCase() === "TRUE",
        rejectReason: String(item.rejectReason || "").trim()
      });
    });
  }
}
// =========================================================================
// [HÀM BỘ NHỚ ĐỆM TRÌNH DUYỆT] Lưu và đọc nhanh dữ liệu từ LocalStorage
// =========================================================================
function getMasterConfigSnapshot() {
  return {
    lines: defaultMasterLines,
    auditors: defaultMasterAuditors,
    managedLines: auditorManagedLines,
    questions: checklistQuestions,
    adminPassword: adminPassword,
    auditorEmails: auditorEmails,
    ccEmails: ccManagerEmails,
    targetPercent: scoreTargetPercent,
    holidays: companyHolidays,
    feedbacks: feedbackListData
  };
}

function saveLocalCache() {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify({
      scheduleData: scheduleData,
      openListData: openListData,
      feedbackData: feedbackListData,
      configData: getMasterConfigSnapshot()
    }));
  } catch (e) {}
}

function loadLocalCache() {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return false;
    normalizeSyncedPayload(JSON.parse(raw));
    return scheduleData.length > 0;
  } catch (e) {
    return false;
  }
}
// =========================================================================
// [HÀM LƯU GOOGLE SHEET] Đẩy toàn bộ Lịch, Ảnh nén, Open List & Phản hồi lên Sheet
// =========================================================================
window.saveToGoogleSheet = function (isAdminReplace) {
  saveLocalCache();
  if (!GOOGLE_SHEET_API_URL) return;
  const btn = document.getElementById("btnSyncCloud");
  if (btn) btn.textContent = "⏳ Đang lưu Sheet...";
  try {
    let iframe = document.getElementById("gs_hidden_iframe");
    if (!iframe) {
      iframe = document.createElement("iframe");
      iframe.id = "gs_hidden_iframe";
      iframe.name = "gs_hidden_iframe";
      iframe.style.display = "none";
      document.body.appendChild(iframe);
    }
    const form = document.createElement("form");
    form.method = "POST";
    form.action = GOOGLE_SHEET_API_URL;
    form.target = "gs_hidden_iframe";
    form.style.display = "none";
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = "payload";
    input.value = JSON.stringify({
      replaceAll: Boolean(isAdminReplace),
      scheduleData: scheduleData,
      openListData: openListData,
      feedbackData: feedbackListData,
      configData: getMasterConfigSnapshot()
    });
    form.appendChild(input);
    document.body.appendChild(form);
    form.submit();
    setTimeout(function () {
      if (form.parentNode) form.parentNode.removeChild(form);
      if (btn) {
        btn.textContent = "✅ Đã lưu (" + scheduleData.length + " lịch)";
        setTimeout(function () { btn.textContent = "🔄 Đồng bộ Sheet"; }, 3000);
      }
    }, 1500);
  } catch (err) {
    if (btn) btn.textContent = "❌ Lỗi lưu Sheet";
  }
};
// =========================================================================
// [HÀM TẢI & ĐỒNG BỘ] Bảo toàn ảnh khi F5 & không làm mới khi đang ở tab Checklist
// =========================================================================
function applyLoadedSheetPayload(data, isSilent) {
  if (data && (Array.isArray(data.scheduleData) || data.configData)) {
    const prevOpenMap = new Map();
    openListData.forEach(function (x) { prevOpenMap.set(x.uid, x); });
    normalizeSyncedPayload(data);
    openListData.forEach(function (item) {
      const old = prevOpenMap.get(item.uid);
      if (old) {
        if (!item.image && old.image) item.image = old.image;
        if (!item.afterImage && old.afterImage) item.afterImage = old.afterImage;
      }
    });
    syncOpenListFromSchedules();
    saveLocalCache();
  }
  updateScheduleCreatedRangeBanner();
  refreshAutoScheduleDropdowns();
  buildFilters();
  buildDashboardFilters();
  buildTrendFilters();
  buildPendingAlertFilters();
  buildScoreFilters();
  refreshChecklistQuickSelector();

  const chkPage = document.getElementById("checklist");
  const isOnChecklistTab = chkPage && !chkPage.classList.contains("hidden");
  if (!isOnChecklistTab) renderChecklist();

  renderFeedbackPage();
  renderSettingsPage();
  window.applyFilters();
  window.updateDashboard();
  const btn = document.getElementById("btnSyncCloud");
  if (btn && !isSilent) {
    btn.textContent = "✅ Đã đồng bộ (" + scheduleData.length + " lịch)";
    setTimeout(function () { btn.textContent = "🔄 Đồng bộ Sheet"; }, 2500);
  }
}

window.loadFromGoogleSheet = function (isSilent) {
  if (!GOOGLE_SHEET_API_URL || isSyncingNow) return;
  isSyncingNow = true;
  const btn = document.getElementById("btnSyncCloud");
  if (btn && !isSilent) btn.textContent = "⏳ Đang tải...";
  fetch(GOOGLE_SHEET_API_URL + "?t=" + Date.now())
    .then(function (r) { return r.json(); })
    .then(function (d) { isSyncingNow = false; applyLoadedSheetPayload(d, isSilent); })
    .catch(function () {
      isSyncingNow = false;
      if (btn && !isSilent) btn.textContent = "🔄 Đồng bộ Sheet";
    });
};
// =========================================================================
// [DANH MỤC GỐC] 9 Line, 17 Auditor, Bảng phân công & 17 tiêu chí 5S
// =========================================================================
const defaultMasterLines = [
  "Stitching", "Taping", "W/H + ITCU", "HOD manual",
  "HOD Semi-Auto", "Soldering+ Punching", "EOL", "HOD Assembly", "SBR +Lumbar"
];

const defaultMasterAuditors = [
  "Mr.Tien", "Mr.Chuong", "Mr.Dy", "Mrs.Hien", "Mr.Duyen", "Mr.Dinh",
  "Mrs.Dieu", "Mrs.Phuong", "Mr.Duy", "Mr.Hanh", "Mrs.Sang", "Mr.Dong",
  "Mrs.Chau", "Mrs.Hieu", "Mrs.Xuan", "Mrs.Hang", "Mrs.Quy"
];

let auditorManagedLines = {
  "Mr.Tien": [], "Mr.Chuong": [], "Mr.Dy": [], "Mrs.Hien": [],
  "Mr.Duyen": ["Stitching", "Taping"], "Mrs.Dieu": ["Stitching", "Taping"],
  "Mr.Duy": ["W/H + ITCU"], "Mrs.Phuong": ["W/H + ITCU"],
  "Mr.Dong": ["HOD manual", "HOD Semi-Auto"],
  "Mrs.Sang": ["HOD manual", "HOD Semi-Auto"],
  "Mr.Hanh": ["HOD manual", "HOD Semi-Auto"],
  "Mrs.Chau": ["Soldering+ Punching"], "Mrs.Hieu": ["Soldering+ Punching"],
  "Mrs.Xuan": ["EOL", "HOD Assembly"], "Mrs.Hang": ["EOL", "HOD Assembly"],
  "Mr.Dinh": ["SBR +Lumbar"], "Mrs.Quy": ["SBR +Lumbar"]
};

const checklistQuestions = [
  "Có rác nằm ở trên sàn không ?",
  "Quy định tiêu chuẩn màu sắc có được tuân thủ và đồng bộ không ?",
  "Có hiện tượng rò rỉ hay tràn đổ Nước, Dầu hay chất lỏng khác không?",
  "Có vật tư, bán thành phẩm, thành phẩm nào đặt trực tiếp dưới nền nhà không?",
  "Khu vực lối đi có được thông thoáng và không bị vật cản trở không ?",
  "Có nguyên vật liệu nào đặt để không đúng nơi quy định không ?",
  "Các dụng cụ chứa vật tư có bị hư hỏng và đảm bảo chức năng không ?",
  "Tất cả các thiết bị có được giữ gìn sạch sẽ không ?",
  "Các thiết bị an toàn có đang hoạt động bình thường và đúng chức năng không ?",
  "Thời điểm kiểm tra, có máy móc, thiết bị, vật tư,..bị hư hỏng mà không được hiển thị rõ ràng không ?",
  "Các thùng, kệ chứa hàng, vật tư có được dán nhãn thể hiện đúng không ?",
  "PPE có được dùng như quy định không ?",
  "Đồng phục có được dùng như đã quy định không ?",
  "Các dụng cụ không sử dụng có được đặt đúng nơi quy định không ?",
  "Dụng cụ có được đặt trực tiếp trên sàn không ?",
  "Rác đã được phân loại theo đúng quy định chưa ?",
  "Dụng cụ vệ sinh có được đặt đúng nơi quy định không?"
];

const checklist5sGroups = {
  1: "1S – SÀNG LỌC & VỆ SINH MẶT BẰNG (Seiri)",
  4: "2S – SẮP XẾP VẬT TƯ & LỐI ĐI (Seiton)",
  8: "3S – SẠCH SẼ & AN TOÀN THIẾT BỊ (Seiso)",
  11: "4S – SĂN SÓC, NHÃN MÁC & BẢO HỘ (Seiketsu)",
  14: "5S – SẴN SÀNG, KỶ LUẬT & DỤNG CỤ (Shitsuke)"
};
// =========================================================================
// [TAB PHẢN HỒI] Hiển thị danh sách, gửi báo lỗi mới & cập nhật trạng thái
// =========================================================================
function renderFeedbackPage() {
  const dateInp = document.getElementById("fbDateInput");
  if (dateInp && !dateInp.value) dateInp.value = getTodayIsoStr();
  const userSel = document.getElementById("fbUserSelect");
  if (userSel) {
    const curVal = userSel.value || mySavedUserName || "";
    userSel.innerHTML = '<option value="">-- Chọn tên bạn --</option>' +
      getMergedMasterAuditors().map(function (a) {
        return '<option value="' + a + '" ' + (curVal === a ? "selected" : "") + ">👤 " + a + "</option>";
      }).join("");
  }
  const cntEl = document.getElementById("fbTotalCount");
  if (cntEl) cntEl.textContent = feedbackListData.length;
  const area = document.getElementById("feedbackTableArea");
  if (!area) return;
  if (!feedbackListData.length) {
    area.innerHTML = '<div class="tableWrap"><p style="text-align:center; padding:24px;">💬 Chưa có phản hồi hoặc báo lỗi nào được gửi.</p></div>';
    return;
  }
  let h = '<div class="tableWrap"><table><tr><th style="width:50px; text-align:center;">STT</th><th>Ngày</th><th>Người gửi</th><th>Lỗi là gì / Nội dung góp ý</th><th style="text-align:center;">Trạng thái</th><th style="text-align:center;">Xóa</th></tr>';
  feedbackListData.slice().reverse().forEach(function (fb, idx) {
    const realIdx = feedbackListData.length - 1 - idx;
    const isDone = fb.status === "Đã xử lý";
    h += '<tr><td style="text-align:center;">' + (idx + 1) + "</td>" +
      "<td><strong>" + fb.date + "</strong></td>" +
      "<td>👤 " + (fb.sender || "Ẩn danh") + "</td>" +
      "<td>" + fb.content + "</td>" +
      '<td style="text-align:center;"><button type="button" class="status-btn ' + (isDone ? "status-done" : "status-pending") + '" onclick="toggleFeedbackStatus(' + realIdx + ')">' + (isDone ? "✅ Đã xử lý" : "⏳ Đang tiếp nhận") + "</button></td>" +
      '<td style="text-align:center;"><button type="button" class="tag-del-btn" onclick="deleteFeedbackItem(' + realIdx + ')">\uD83D\uDDD1</button></td></tr>';
  });
  area.innerHTML = h + "</table></div>";
}

window.submitFeedbackItem = function () {
  const dInp = document.getElementById("fbDateInput");
  const uSel = document.getElementById("fbUserSelect");
  const eInp = document.getElementById("fbErrorInput");
  const iso = dInp ? dInp.value.trim() : getTodayIsoStr();
  const sender = uSel ? uSel.value.trim() : "";
  const content = eInp ? eInp.value.trim() : "";
  if (!iso || !content) {
    alert("⚠️ Vui lòng chọn Ngày và nhập nội dung Lỗi là gì!");
    return;
  }
  const norm = normalizeSheetDate(iso);
  feedbackListData.push({
    id: Date.now(), date: norm.dateStr || iso, isoDate: iso,
    sender: sender || "Nhân viên", content: content, status: "Đang tiếp nhận"
  });
  if (eInp) eInp.value = "";
  renderFeedbackPage();
  window.saveToGoogleSheet(false);
  alert("✅ Đã gửi phản hồi thành công & lưu lên Google Sheet!");
};

window.toggleFeedbackStatus = function (idx) {
  if (!requireAdminAuth("cập nhật trạng thái Phản hồi")) return;
  const it = feedbackListData[idx];
  if (!it) return;
  it.status = it.status === "Đã xử lý" ? "Đang tiếp nhận" : "Đã xử lý";
  renderFeedbackPage();
  window.saveToGoogleSheet(false);
};

window.deleteFeedbackItem = function (idx) {
  if (!requireAdminAuth("xóa Phản hồi")) return;
  if (!confirm("🗑️ Xóa dòng phản hồi này?")) return;
  feedbackListData.splice(idx, 1);
  renderFeedbackPage();
  window.saveToGoogleSheet(false);
};
// =========================================================================
// [CHECKLIST LIVE BAR] Hiệu ứng điểm bay, thanh tiến độ & tự lưu nháp
// =========================================================================
let checklistStateMap = {};

function showCursorScoreToast(evt, isPass, qScorePct, currentTotalPct) {
  const x = evt && evt.clientX ? evt.clientX : window.innerWidth / 2;
  const y = evt && evt.clientY ? evt.clientY : window.innerHeight / 2;
  const toast = document.createElement("div");
  toast.className = "cursor-score-toast " + (isPass ? "cursor-score-pass" : "cursor-score-fail");
  toast.style.left = x + "px";
  toast.style.top = y + "px";
  toast.textContent = (isPass ? "+" : "-") + qScorePct.toFixed(1) + "% • Tổng: " + currentTotalPct.toFixed(1) + "%";
  document.body.appendChild(toast);
  setTimeout(function () { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 950);
}

function updateChecklistLiveBar() {
  const totalQ = checklistQuestions.length;
  let answered = 0, passCnt = 0, failCnt = 0;
  for (let i = 1; i <= totalQ; i++) {
    if (checklistStateMap[i] === "Đạt") { answered++; passCnt++; }
    else if (checklistStateMap[i] === "Không đạt") { answered++; failCnt++; }
  }
  const pct = totalQ > 0 ? Number(((passCnt / totalQ) * 100).toFixed(1)) : 0;
  const progEl = document.getElementById("chkLiveProgress");
  const passEl = document.getElementById("chkLivePassFail");
  const failEl = document.getElementById("chkLiveFailCnt");
  const pctEl = document.getElementById("chkLiveScorePct");
  const tagEl = document.getElementById("chkLiveTargetTag");
  if (progEl) progEl.textContent = answered + "/" + totalQ + " câu";
  if (passEl) passEl.textContent = passCnt + " Đạt";
  if (failEl) failEl.textContent = failCnt + " Rớt";
  if (pctEl) {
    pctEl.textContent = pct.toFixed(1) + "%";
    pctEl.style.color = pct >= scoreTargetPercent ? "#059669" : "#e11d48";
  }
  if (tagEl) {
    tagEl.className = "score-badge " + (pct >= scoreTargetPercent ? "score-green" : "score-red");
    tagEl.textContent = pct >= scoreTargetPercent ? ("Đạt ≥ " + scoreTargetPercent + "%") : ("Chưa đạt (" + scoreTargetPercent + "%)");
  }
  return { answered: answered, passCnt: passCnt, failCnt: failCnt, pct: pct };
}

function saveChecklistDraft() {
  if (currentAuditId === null) return;
  const fail = {};
  for (let i = 1; i <= checklistQuestions.length; i++) {
    const c = document.getElementById("comment_" + i);
    const p = document.getElementById("fail_pic_" + i);
    if ((c && c.value) || (p && p.value) || tempFailImages[i]) {
      fail[i] = { comment: c ? c.value : "", image: tempFailImages[i] || "", pic: p ? p.value : "" };
    }
  }
  try {
    const allDrafts = JSON.parse(localStorage.getItem(DRAFT_CACHE_KEY) || "{}");
    allDrafts[currentAuditId] = { results: Object.assign({}, checklistStateMap), failDetails: fail, updatedAt: Date.now() };
    localStorage.setItem(DRAFT_CACHE_KEY, JSON.stringify(allDrafts));
    const badge = document.getElementById("chkDraftBadge");
    if (badge) badge.textContent = "• Đã tự lưu nháp";
  } catch (e) {}
}

function getLineResponsiblePics(lineName) {
  const all = getMergedMasterAuditors();
  if (!lineName) return all;
  const specific = all.filter(function (aud) { return (auditorManagedLines[aud] || []).includes(lineName); });
  return specific.concat(all.filter(function (aud) { return !specific.includes(aud); }));
}

function buildPicOptionsHtml(lineName, selectedPic) {
  const allPics = getLineResponsiblePics(lineName);
  const specificSet = new Set(lineName ? allPics.filter(function (aud) { return (auditorManagedLines[aud] || []).includes(lineName); }) : []);
  let html = '<option value="">-- Chọn PIC --</option>';
  allPics.forEach(function (p) {
    html += '<option value="' + p + '" ' + (selectedPic === p ? "selected" : "") + ">" +
      (specificSet.has(p) ? ("★ " + p + " (Phụ trách)") : p) + "</option>";
  });
  return html;
}
// =========================================================================
// [BẢNG PHIẾU KIỂM TRA 5S] Render 17 câu hỏi, chọn Đạt/Không đạt & chụp ảnh lỗi
// =========================================================================
function renderChecklist(ansMap, failMap, lineName) {
  ansMap = ansMap || {};
  failMap = failMap || {};
  checklistStateMap = Object.assign({}, ansMap);
  const tbody = document.getElementById("checklistBody");
  const qLbl = document.getElementById("chkQuestionCount");
  if (!tbody) return;
  if (qLbl) qLbl.textContent = checklistQuestions.length;
  tempFailImages = {};
  let html = "";
  checklistQuestions.forEach(function (q, i) {
    const qNum = i + 1;
    const ans = checklistStateMap[qNum] || "";
    const det = failMap[qNum] || { comment: "", image: "", pic: "" };
    if (checklist5sGroups[qNum]) {
      html += '<tr class="chk-group-hdr"><td colspan="3">' + checklist5sGroups[qNum] + "</td></tr>";
    }
    if (det.image) tempFailImages[qNum] = det.image;
    const resolvedPrev = resolveDisplayImageUrl(det.image);
    const imgHtml = resolvedPrev
      ? '<img id="preview_' + qNum + '" class="photo-preview" referrerpolicy="no-referrer" src="' + resolvedPrev + '">'
      : '<img id="preview_' + qNum + '" class="photo-preview hidden" src="">';
    html += '<tr><td style="text-align:center; font-weight:bold;">' + qNum + "</td><td>" + q + "</td>" +
      '<td style="text-align:center;"><div class="chk-pill-group">' +
      '<button type="button" id="btnPass_' + qNum + '" class="chk-pill-btn chk-pill-pass ' + (ans === "Đạt" ? "active" : "") + '" onclick="onSelectChecklistAnswer(event, ' + qNum + ', \'Đạt\')">✅ Đạt</button>' +
      '<button type="button" id="btnFail_' + qNum + '" class="chk-pill-btn chk-pill-fail ' + (ans === "Không đạt" ? "active" : "") + '" onclick="onSelectChecklistAnswer(event, ' + qNum + ', \'Không đạt\')">❌ Không đạt</button>' +
      "</div></td></tr>" +
      '<tr id="fail_row_' + qNum + '" class="' + (ans === "Không đạt" ? "" : "hidden") + '"><td></td><td colspan="2"><div class="fail-box">' +
      '<label style="font-weight:bold;">📝 Nhận xét lỗi (Câu ' + qNum + "):</label>" +
      '<textarea id="comment_' + qNum + '" oninput="saveChecklistDraft()">' + (det.comment || "") + "</textarea>" +
      '<div class="fail-photo-controls"><label style="font-weight:bold;">📷 Ảnh lỗi:</label><input type="file" accept="image/*" onchange="handleFailImage(' + qNum + ', this)">' + imgHtml +
      '<label style="font-weight:bold; margin-left:8px;">👷 PIC:</label><select id="fail_pic_' + qNum + '" onchange="saveChecklistDraft()">' + buildPicOptionsHtml(lineName, det.pic) + "</select></div></div></td></tr>";
  });
  tbody.innerHTML = html;
  updateChecklistLiveBar();
}

window.onSelectChecklistAnswer = function (evt, qNum, val) {
  const prevVal = checklistStateMap[qNum] || "";
  checklistStateMap[qNum] = val;
  const bPass = document.getElementById("btnPass_" + qNum);
  const bFail = document.getElementById("btnFail_" + qNum);
  const fRow = document.getElementById("fail_row_" + qNum);
  if (bPass) bPass.classList.toggle("active", val === "Đạt");
  if (bFail) bFail.classList.toggle("active", val === "Không đạt");
  if (fRow) fRow.classList.toggle("hidden", val !== "Không đạt");
  const stats = updateChecklistLiveBar();
  const qWeight = checklistQuestions.length > 0 ? (100 / checklistQuestions.length) : 0;
  if (prevVal !== val) showCursorScoreToast(evt, val === "Đạt", qWeight, stats.pct);
  saveChecklistDraft();
};

window.markAllRemainingPass = function () {
  if (currentAuditId === null) { alert("💡 Chọn một lượt đánh giá trước!"); return; }
  for (let i = 1; i <= checklistQuestions.length; i++) {
    if (!checklistStateMap[i]) {
      checklistStateMap[i] = "Đạt";
      const bPass = document.getElementById("btnPass_" + i);
      const bFail = document.getElementById("btnFail_" + i);
      const fRow = document.getElementById("fail_row_" + i);
      if (bPass) bPass.classList.add("active");
      if (bFail) bFail.classList.remove("active");
      if (fRow) fRow.classList.add("hidden");
    }
  }
  updateChecklistLiveBar();
  saveChecklistDraft();
};

window.handleFailImage = function (qNum, el) {
  const f = el.files ? el.files.item(0) : null;
  if (!f) return;
  compressImageToBase64(f, function (img) {
    tempFailImages[qNum] = img;
    const p = document.getElementById("preview_" + qNum);
    if (p) { p.src = img; p.classList.remove("hidden"); }
    saveChecklistDraft();
  });
};
// =========================================================================
// [CHUYỂN TRANG & LƯU CHECKLIST] Chặn mở trước ngày & lưu thẳng ảnh vào Sheet
// =========================================================================
function refreshChecklistQuickSelector() {
  const sel = document.getElementById("chkQuickAuditSelect");
  if (!sel) return;
  const availablePending = scheduleData.filter(function (x) {
    return x.status !== "Hoàn thành" && !isFutureAuditDate(x.isoDate);
  });
  const doneList = scheduleData.filter(function (x) { return x.status === "Hoàn thành"; }).slice(-15);
  let optHtml = '<option value="">📋 Chọn nhanh lượt hợp lệ hôm nay (' + availablePending.length + " lượt)...</option>";
  availablePending.forEach(function (it) {
    optHtml += '<option value="' + it.id + '">' + it.date + " • " + it.line + " • " + it.auditor + "</option>";
  });
  doneList.forEach(function (it) {
    optHtml += '<option value="' + it.id + '">[Done] ' + it.date + " • " + it.line + " • " + it.auditor + "</option>";
  });
  sel.innerHTML = optHtml;
}

window.onQuickSelectAuditInChecklist = function (val) {
  const id = Number(val);
  if (id) window.openChecklistForAudit(id);
};

window.showPage = function (page) {
  if (page === "settings" && !requireAdminAuth("mở trang Cài đặt")) return;
  document.querySelectorAll(".page").forEach(function (x) { x.classList.add("hidden"); });
  const t = document.getElementById(page);
  if (t) t.classList.remove("hidden");
  document.querySelectorAll("nav button").forEach(function (b) { b.classList.remove("active"); });
  const nb = document.getElementById("nav-" + page);
  if (nb) nb.classList.add("active");
  if (page === "checklist") refreshChecklistQuickSelector();
  else if (page === "openlist") syncOpenListFromSchedules();
  else if (page === "dashboard") window.updateDashboard();
  else if (page === "score") renderScoreSummaryTable();
  else if (page === "feedback") renderFeedbackPage();
  else if (page === "settings") renderSettingsPage();
};

window.openChecklistForAudit = function (id) {
  const item = scheduleData.find(function (x) { return x.id === id; });
  if (!item) return;
  if (isFutureAuditDate(item.isoDate) && !isAdminUnlocked) {
    alert(
      "🔒 KHÓA ĐÁNH GIÁ TRƯỚC NGÀY!\n" +
      "Lượt đánh giá Line '" + item.line + "' được xếp lịch vào ngày " + item.date + ".\n" +
      "Hệ thống không cho phép chấm trước ngày quy định!"
    );
    return;
  }
  if (item.status === "Hoàn thành" && !requireAdminAuth("sửa lại kết quả đã Hoàn thành")) return;
  currentAuditId = id;
  const mb = document.getElementById("auditMetaInfo");
  if (mb) {
    mb.innerHTML = "<strong>📅 Ngày:</strong> " + item.date + " | <strong>🏭 Line:</strong> " + item.line + " | <strong>👤 Auditor:</strong> " + item.auditor;
  }
  const act = document.getElementById("checklistActions");
  if (act) act.style.display = "block";
  renderChecklist(item.results || {}, item.failDetails || {}, item.line);
  window.showPage("checklist");
};

window.saveChecklist = function () {
  if (currentAuditId === null) { alert("Chọn lượt đánh giá trước!"); return; }
  const item = scheduleData.find(function (x) { return x.id === currentAuditId; });
  if (item && isFutureAuditDate(item.isoDate) && !isAdminUnlocked) {
    alert("🔒 Không thể lưu kết quả cho lịch chưa đến ngày (" + item.date + ")!");
    return;
  }
  const res = {}, fail = {};
  let ans = 0, pass = 0;
  for (let i = 1; i <= checklistQuestions.length; i++) {
    const v = checklistStateMap[i];
    if (v === "Đạt" || v === "Không đạt") {
      res[i] = v; ans++;
      if (v === "Đạt") pass++;
      else {
        const c = document.getElementById("comment_" + i);
        const p = document.getElementById("fail_pic_" + i);
        fail[i] = { comment: c ? c.value.trim() : "", image: tempFailImages[i] || "", pic: p ? p.value : "" };
      }
    }
  }
  if (ans < checklistQuestions.length) { alert("Mới chấm " + ans + "/" + checklistQuestions.length + " câu!"); return; }
  const pct = Number(((pass / checklistQuestions.length) * 100).toFixed(1));
  if (item) {
    item.status = "Hoàn thành";
    item.results = res;
    item.failDetails = fail;
    item.passCount = pass;
    item.scorePercent = pct;
  }
  currentAuditId = null;
  syncOpenListFromSchedules();
  window.updateDashboard();
  window.saveToGoogleSheet(false);
  alert("Đã lưu & đồng bộ Google Sheet! Điểm: " + pass + "/" + checklistQuestions.length + " (" + pct + "%)");
  window.applyFilters();
  window.showPage("schedule");
};
// =========================================================================
// [BỘ CHỌN MULTI-SELECT] Menu thả xuống chọn nhiều Tháng / Tuần / Line
// =========================================================================
window.toggleWeekMenu = function (id) {
  document.querySelectorAll(".multi-week-dropdown").forEach(function (e) {
    if (e.id !== id) e.classList.add("hidden");
  });
  const t = document.getElementById(id);
  if (t) t.classList.toggle("hidden");
};

document.addEventListener("click", function (e) {
  if (!e.target.closest(".multi-week-box")) {
    document.querySelectorAll(".multi-week-dropdown").forEach(function (el) {
      el.classList.add("hidden");
    });
  }
});

function renderMultiOptions(lId, lblId, arr, fn, defText, unitName) {
  const l = document.getElementById(lId);
  const lb = document.getElementById(lblId);
  if (!l || !lb) return;
  lb.textContent = defText;
  l.innerHTML = arr.length
    ? arr.map(function (v) {
        return '<label class="multi-week-item"><input type="checkbox" value="' + v +
          '" onchange="onMultiCheck(\'' + lId + '\', \'' + lblId + '\', ' + fn + ', \'' + defText + '\', \'' + unitName + '\')"><span>' +
          (unitName === "tháng" ? ("Tháng " + v) : v) + "</span></label>";
      }).join("")
    : '<div style="padding:8px; font-size:12px;">Không có dữ liệu</div>';
}

window.onMultiCheck = function (lId, lblId, cb, defText, unitName) {
  const sel = getSelectedMulti(lId);
  const lb = document.getElementById(lblId);
  if (lb) {
    if (sel.length === 0) lb.textContent = defText;
    else if (sel.length <= 2) {
      lb.textContent = sel.map(function (x) { return unitName === "tháng" ? ("T" + x) : x; }).join(", ");
    } else {
      lb.textContent = "Đã chọn " + sel.length + " " + unitName;
    }
  }
  if (typeof cb === "function") cb();
};

function getSelectedMulti(id) {
  const el = document.getElementById(id);
  return el ? Array.from(el.querySelectorAll("input:checked")).map(function (c) { return c.value; }) : [];
}

function resetMultiSelect(lId, lblId, defText) {
  const el = document.getElementById(lId);
  const lb = document.getElementById(lblId);
  if (el) el.querySelectorAll("input").forEach(function (c) { c.checked = false; });
  if (lb) lb.textContent = defText;
}

const allMonthsMaster = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];

function getMergedMasterLines() {
  return Array.from(new Set(defaultMasterLines.concat(scheduleData.map(function (x) { return x.line; }).filter(Boolean))));
}

function getMergedMasterAuditors() {
  return Array.from(new Set(defaultMasterAuditors.concat(scheduleData.map(function (x) { return x.auditor; }).filter(Boolean))));
}

function renderManagedLineConfig() {
  const p = document.getElementById("managedLinePanel");
  if (!p) return;
  let h = '<div style="font-size:12px; font-weight:bold; margin-bottom:6px;">Line phụ trách (tự động né):</div>';
  getMergedMasterAuditors().forEach(function (a) {
    const arr = auditorManagedLines[a] || [];
    h += '<div style="display:flex; justify-content:space-between; font-size:12px; padding:3px 0;">' +
      "<span>" + a + ":</span><span>" + (arr.length ? arr.join(", ") : "Không") + "</span></div>";
  });
  p.innerHTML = h;
}
// =========================================================================
// [TẠO LỊCH TỰ ĐỘNG] Chia đều 9 Line, né Line phụ trách, bỏ CN & Ngày nghỉ
// =========================================================================
function renderAutoMultiSelect(lId, lblId, items, def) {
  const l = document.getElementById(lId);
  const lb = document.getElementById(lblId);
  if (!l || !lb) return;
  lb.textContent = def;
  let h = '<label class="multi-week-item" style="font-weight:bold;">' +
    '<input type="checkbox" checked onchange="toggleSelectAllAuto(\'' + lId + '\', \'' + lblId + '\', \'' + def + '\', this.checked)">' +
    "<span>Chọn tất cả (" + items.length + ")</span></label>";
  items.forEach(function (v) {
    h += '<label class="multi-week-item"><input type="checkbox" class="auto-item-cb" value="' + v +
      '" checked onchange="updateAutoMultiLabel(\'' + lId + '\', \'' + lblId + '\', \'' + def + '\')"><span>' + v + "</span></label>";
  });
  l.innerHTML = h;
  window.updateAutoMultiLabel(lId, lblId, def);
}

window.toggleSelectAllAuto = function (lId, lblId, def, chk) {
  const el = document.getElementById(lId);
  if (el) el.querySelectorAll(".auto-item-cb").forEach(function (c) { c.checked = chk; });
  window.updateAutoMultiLabel(lId, lblId, def);
};

window.updateAutoMultiLabel = function (lId, lblId, def) {
  const el = document.getElementById(lId);
  const lb = document.getElementById(lblId);
  if (!el || !lb) return;
  const all = el.querySelectorAll(".auto-item-cb");
  const chk = el.querySelectorAll(".auto-item-cb:checked");
  if (chk.length === 0) lb.textContent = def;
  else if (chk.length === all.length) lb.textContent = "Tất cả (" + all.length + ")";
  else lb.textContent = "Đã chọn " + chk.length + "/" + all.length;
};

function getSelectedAutoItems(id) {
  const el = document.getElementById(id);
  return el ? Array.from(el.querySelectorAll(".auto-item-cb:checked")).map(function (c) { return c.value; }) : [];
}

function refreshAutoScheduleDropdowns() {
  renderAutoMultiSelect("autoLineList", "autoLineLabel", getMergedMasterLines(), "Chọn Line");
  renderAutoMultiSelect("autoAuditorList", "autoAuditorLabel", getMergedMasterAuditors(), "Chọn Auditor");
  renderManagedLineConfig();
}

function getIsoWeekInfo(d0) {
  const d = new Date(Date.UTC(d0.getFullYear(), d0.getMonth(), d0.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const ys = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return {
    isoYear: String(d.getUTCFullYear()),
    weekStr: "W" + String(Math.ceil((((d - ys) / 86400000) + 1) / 7)).padStart(2, "0")
  };
}

function shuffleArray(a) {
  const c = a.slice();
  for (let i = c.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = c[i]; c[i] = c[j]; c[j] = t;
  }
  return c;
}

window.generateAutoSchedule = function () {
  if (!requireAdminAuth("tạo Lịch tự động")) return;
  const s1 = document.getElementById("autoStartDate").value;
  const s2 = document.getElementById("autoEndDate").value;
  if (!s1 || !s2) { alert("Chọn Từ ngày và Đến ngày!"); return; }
  const d1 = new Date(s1 + "T00:00:00"), d2 = new Date(s2 + "T00:00:00");
  if (d2 < d1) { alert("Đến ngày phải >= Từ ngày!"); return; }
  const lines = getSelectedAutoItems("autoLineList"), auds = getSelectedAutoItems("autoAuditorList");
  if (!lines.length || !auds.length) { alert("Chọn ít nhất 1 Line và 1 Auditor!"); return; }

  const holidaySet = new Set(companyHolidays.map(function (h) { return h.date; }));
  const targetIsoSet = new Set();
  for (let d = new Date(d1); d <= d2; d.setDate(d.getDate() + 1)) {
    const isoStr = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    if (d.getDay() !== 0 && !holidaySet.has(isoStr)) targetIsoSet.add(isoStr);
  }
  if (!targetIsoSet.size) { alert("⚠️ Toàn bộ khoảng ngày là Chủ nhật hoặc Ngày nghỉ!"); return; }
  const existingOverlaps = scheduleData.filter(function (x) { return targetIsoSet.has(x.isoDate); });
  if (existingOverlaps.length > 0) {
    if (!confirm("⚠️ Khoảng ngày này đã có " + existingOverlaps.length + " lịch. Bạn có muốn TẠO ĐÈ không?")) return;
    scheduleData = scheduleData.filter(function (x) { return !targetIsoSet.has(x.isoDate); });
  }
  const wMap = new Map();
  for (let d = new Date(d1); d <= d2; d.setDate(d.getDate() + 1)) {
    const dd = String(d.getDate()).padStart(2, "0"), mm = String(d.getMonth() + 1).padStart(2, "0"), yy = String(d.getFullYear());
    const isoDateStr = yy + "-" + mm + "-" + dd;
    if (d.getDay() === 0 || holidaySet.has(isoDateStr)) continue;
    const iso = getIsoWeekInfo(d), k = iso.isoYear + "_" + iso.weekStr;
    if (!wMap.has(k)) wMap.set(k, []);
    wMap.get(k).push({ dateVal: dd + "/" + mm + "/" + yy, isoDate: isoDateStr, year: yy, month: mm, week: iso.weekStr });
  }
  let maxId = scheduleData.reduce(function (m, x) { return Math.max(m, Number(x.id) || 0); }, 0);
  const globalLineCnt = {}; lines.forEach(function (l) { globalLineCnt[l] = 0; });
  let addedCount = 0;
  wMap.forEach(function (days) {
    const n = days.length, maxD = Math.ceil(auds.length / n);
    const sAuds = shuffleArray(auds).sort(function (a, b) { return (auditorManagedLines[b] || []).length - (auditorManagedLines[a] || []).length; });
    const usedL = days.map(function () { return new Set(); }), dCnt = days.map(function () { return 0; });
    const weekLineCnt = {}; lines.forEach(function (l) { weekLineCnt[l] = 0; });
    sAuds.forEach(function (aud) {
      const mg = auditorManagedLines[aud] || [];
      const idxs = shuffleArray(days.map(function (_, i) { return i; })).sort(function (a, b) { return dCnt[a] - dCnt[b]; });
      for (let k = 0; k < idxs.length; k++) {
        const di = idxs[k];
        if (dCnt[di] >= maxD) continue;
        let cands = lines.filter(function (l) { return !mg.includes(l) && !usedL[di].has(l); });
        if (cands.length) {
          cands = shuffleArray(cands).sort(function (a, b) { return (weekLineCnt[a] - weekLineCnt[b]) || (globalLineCnt[a] - globalLineCnt[b]); });
          const ch = cands.slice().shift();
          usedL[di].add(ch); dCnt[di]++; weekLineCnt[ch]++; globalLineCnt[ch]++;
          const inf = days[di];
          scheduleData.push({
            id: ++maxId, date: inf.dateVal, isoDate: inf.isoDate, year: inf.year, month: inf.month, week: inf.week,
            line: ch, auditor: aud, status: "Chưa đánh giá", results: {}, failDetails: {}, passCount: 0, scorePercent: null
          });
          addedCount++; break;
        }
      }
    });
  });
  scheduleData.sort(function (a, b) { return a.isoDate !== b.isoDate ? a.isoDate.localeCompare(b.isoDate) : a.line.localeCompare(b.line); });
  refreshAllAfterScheduleChange();
  window.saveToGoogleSheet(true);
  alert("✅ Đã tạo " + addedCount + " lịch chia đều cho " + lines.length + " Line!");
};
// =========================================================================
// [QUẢN LÝ LỊCH] Xóa lịch kèm điểm theo ngày, dọn kỳ cũ & sửa từng dòng lịch
// =========================================================================
window.deleteScheduleByRange = function () {
  if (!requireAdminAuth("xóa Lịch & Điểm theo ngày")) return;
  const s1 = document.getElementById("autoStartDate").value, s2 = document.getElementById("autoEndDate").value;
  if (!s1 || !s2 || s2 < s1) { alert("⚠️ Chọn Từ ngày và Đến ngày hợp lệ!"); return; }
  const toDelete = scheduleData.filter(function (x) { return x.isoDate && x.isoDate >= s1 && x.isoDate <= s2; });
  if (!toDelete.length) { alert("ℹ️ Không có lịch nào trong khoảng ngày này."); return; }
  if (!confirm("⚠️ Xóa vĩnh viễn " + toDelete.length + " lịch (kèm Điểm & Open List liên quan) từ " + s1 + " đến " + s2 + "?")) return;
  const delIds = new Set(toDelete.map(function (x) { return x.id; }));
  scheduleData = scheduleData.filter(function (x) { return !delIds.has(x.id); });
  openListData = openListData.filter(function (x) { return !delIds.has(x.auditId); });
  refreshAllAfterScheduleChange();
  window.saveToGoogleSheet(true);
  alert("✅ Đã xóa sạch Lịch, Điểm và Open List trong khoảng ngày đã chọn!");
};

window.deleteSingleSchedule = function (id) {
  if (!requireAdminAuth("xóa dòng lịch & điểm này")) return;
  const it = scheduleData.find(function (x) { return x.id === id; });
  if (!it) return;
  if (!confirm("🗑️ Xóa lịch ngày " + it.date + " (" + it.line + ") cùng toàn bộ Điểm & Open List của lượt này?")) return;
  scheduleData = scheduleData.filter(function (x) { return x.id !== id; });
  openListData = openListData.filter(function (x) { return x.auditId !== id; });
  refreshAllAfterScheduleChange();
  window.saveToGoogleSheet(true);
};

window.purgeAllOldAuditData = function () {
  if (!requireAdminAuth("xóa sạch toàn bộ dữ liệu cũ")) return;
  if (!confirm("🚨 XÓA SẠCH 100% Lịch, Điểm và Open List cũ (giữ lại danh mục Line, Auditor & 17 câu hỏi)?")) return;
  scheduleData = []; openListData = []; currentAuditId = null;
  localStorage.removeItem(DRAFT_CACHE_KEY);
  refreshAllAfterScheduleChange();
  window.saveToGoogleSheet(true);
  alert("✅ Đã dọn sạch toàn bộ Lịch, Điểm đánh giá và Open List cũ!");
};

window.updateScheduleField = function (id, field, val) {
  if (!requireAdminAuth("sửa Lịch")) { window.applyFilters(); return; }
  const it = scheduleData.find(function (x) { return x.id === id; });
  if (!it) return;
  if (field === "isoDate" && val) {
    const p = val.split("-"), yy = p.slice(0, 1).shift(), mm = p.slice(1, 2).shift(), dd = p.slice(2, 3).shift();
    const dObj = new Date(parseInt(yy, 10), parseInt(mm, 10) - 1, parseInt(dd, 10));
    it.isoDate = val; it.date = dd + "/" + mm + "/" + yy; it.year = yy; it.month = mm; it.week = getIsoWeekInfo(dObj).weekStr;
  } else if (field === "line") it.line = val;
  else if (field === "auditor") it.auditor = val;
  refreshAllAfterScheduleChange();
  window.applyFilters();
  window.saveToGoogleSheet(false);
};
// =========================================================================
// [BẢNG DANH SÁCH LỊCH] Lọc theo tên tôi, trạng thái & khóa nút chưa đến ngày
// =========================================================================
let mySavedUserName = localStorage.getItem("AUDIT_5S_MY_NAME") || "";
let onlyMySchedule = false, onlyMyOpenList = false, schQuickStatusFilter = "all";

function syncMyUserDropdown() {
  const sel = document.getElementById("myUserSelector");
  if (!sel) return;
  sel.innerHTML = '<option value="">👤 Chọn tên tôi...</option>' +
    getMergedMasterAuditors().map(function (a) {
      return '<option value="' + a + '" ' + (mySavedUserName === a ? "selected" : "") + ">👤 " + a + "</option>";
    }).join("");
  updateMyFilterButtonsUI();
}

window.setMyUserProfile = function (name) {
  mySavedUserName = String(name || "").trim();
  localStorage.setItem("AUDIT_5S_MY_NAME", mySavedUserName);
  if (!mySavedUserName) { onlyMySchedule = false; onlyMyOpenList = false; }
  updateMyFilterButtonsUI();
  window.applyFilters();
  window.applyOpenListFilters();
};

function updateMyFilterButtonsUI() {
  const bSch = document.getElementById("btnMySchedule"), bOl = document.getElementById("btnMyOpenList");
  if (bSch) {
    bSch.textContent = onlyMySchedule && mySavedUserName ? "👤 Lịch: " + mySavedUserName + " ✓" : "👤 Lịch của tôi";
    bSch.classList.toggle("my-filter-active", Boolean(onlyMySchedule && mySavedUserName));
  }
  if (bOl) {
    bOl.textContent = onlyMyOpenList && mySavedUserName ? "👤 Việc: " + mySavedUserName + " ✓" : "👤 Việc của tôi";
    bOl.classList.toggle("my-filter-active", Boolean(onlyMyOpenList && mySavedUserName));
  }
}

window.toggleMyFilter = function (tab) {
  if (!mySavedUserName) { alert("💡 Chọn tên bạn ở ô '👤 Chọn tên tôi...' trước nhé!"); return; }
  if (tab === "schedule") { onlyMySchedule = !onlyMySchedule; updateMyFilterButtonsUI(); window.applyFilters(); }
  else { onlyMyOpenList = !onlyMyOpenList; updateMyFilterButtonsUI(); window.applyOpenListFilters(); }
};

window.setSchQuickStatus = function (mode) {
  schQuickStatusFilter = mode;
  const map = { all: "schQuickAll", pending: "schQuickPending", done: "schQuickDone" };
  Object.keys(map).forEach(function (k) {
    const el = document.getElementById(map[k]);
    if (el) el.classList.toggle("quick-tab-active", k === mode);
  });
  window.applyFilters();
};

function updateScheduleCreatedRangeBanner() {
  const el = document.getElementById("scheduleCreatedRangeInfo");
  if (!el) return;
  if (!scheduleData.length) { el.innerHTML = "📅 <strong>Trạng thái lịch:</strong> Chưa có lịch nào."; return; }
  const validDates = scheduleData.map(function (x) { return x.isoDate; }).filter(Boolean).sort();
  const minIso = validDates.slice().shift(), maxIso = validDates[validDates.length - 1];
  const p1 = minIso.split("-"), p2 = maxIso.split("-");
  el.innerHTML = "📅 <strong>Lịch đã tạo:</strong> từ <strong>" + p1.slice(2, 3).shift() + "/" + p1.slice(1, 2).shift() + "/" + p1.slice(0, 1).shift() +
    "</strong> đến <strong>" + p2.slice(2, 3).shift() + "/" + p2.slice(1, 2).shift() + "/" + p2.slice(0, 1).shift() + "</strong> (" + scheduleData.length + " lượt)";
}

function refreshAllAfterScheduleChange() {
  updateScheduleCreatedRangeBanner(); buildFilters(); buildDashboardFilters(); buildTrendFilters();
  buildPendingAlertFilters(); buildScoreFilters(); refreshChecklistQuickSelector();
  syncOpenListFromSchedules(); window.updateDashboard(); window.applyFilters();
}

function fillDropdown(id, vals, def) {
  const d = document.getElementById(id);
  if (!d) return;
  d.innerHTML = '<option value="">' + def + "</option>";
  Array.from(new Set(vals.filter(Boolean))).forEach(function (v) {
    let o = document.createElement("option"); o.value = v; o.text = v; d.add(o);
  });
}

function buildFilters() {
  syncMyUserDropdown();
  fillDropdown("yearFilter", scheduleData.map(function (x) { return x.year; }), "Tất cả năm");
  renderMultiOptions("schMonthList", "schMonthLabel", allMonthsMaster, "window.onYearOrMonthChange", "Tất cả tháng", "tháng");
  updateWeekOptions();
  fillDropdown("lineFilter", getMergedMasterLines(), "Tất cả Line");
  fillDropdown("auditorFilter", getMergedMasterAuditors(), "Tất cả Auditor");
}

function updateWeekOptions() {
  const y = document.getElementById("yearFilter").value, selM = getSelectedMulti("schMonthList");
  const weeks = Array.from(new Set(scheduleData.filter(function (x) {
    return (y === "" || x.year === y) && (selM.length === 0 || selM.includes(x.month));
  }).map(function (x) { return x.week; }).filter(Boolean))).sort();
  renderMultiOptions("schWeekList", "schWeekLabel", weeks, "window.applyFilters", "Tất cả tuần", "tuần");
}

window.onYearOrMonthChange = function () { updateWeekOptions(); window.applyFilters(); };

window.applyFilters = function () {
  const y = document.getElementById("yearFilter").value, m = getSelectedMulti("schMonthList"), w = getSelectedMulti("schWeekList");
  const l = document.getElementById("lineFilter").value, a = document.getElementById("auditorFilter").value;
  const kw = String((document.getElementById("schSearchInput") || {}).value || "").trim().toLowerCase();
  renderTable(scheduleData.filter(function (x) {
    if (schQuickStatusFilter === "pending" && x.status === "Hoàn thành") return false;
    if (schQuickStatusFilter === "done" && x.status !== "Hoàn thành") return false;
    if (onlyMySchedule && mySavedUserName && x.auditor !== mySavedUserName) return false;
    if (kw && !(x.line.toLowerCase().includes(kw) || x.auditor.toLowerCase().includes(kw) || x.week.toLowerCase().includes(kw))) return false;
    return (y === "" || x.year === y) && (m.length === 0 || m.includes(x.month)) && (w.length === 0 || w.includes(x.week)) && (l === "" || x.line === l) && (a === "" || x.auditor === a);
  }));
};

window.clearFilters = function () {
  onlyMySchedule = false; updateMyFilterButtonsUI(); window.setSchQuickStatus("all");
  document.getElementById("yearFilter").selectedIndex = 0;
  resetMultiSelect("schMonthList", "schMonthLabel", "Tất cả tháng"); updateWeekOptions();
  resetMultiSelect("schWeekList", "schWeekLabel", "Tất cả tuần");
  document.getElementById("lineFilter").selectedIndex = 0; document.getElementById("auditorFilter").selectedIndex = 0;
  renderTable(scheduleData);
};

function renderTable(data) {
  const area = document.getElementById("tableArea");
  if (!area) return;
  if (!data.length) { area.innerHTML = '<div class="tableWrap"><p style="text-align:center; padding:24px;">Không có lịch đánh giá khớp bộ lọc.</p></div>'; return; }
  const mLines = getMergedMasterLines(), mAuds = getMergedMasterAuditors();
  let html = '<div class="tableWrap"><table><tr><th>Ngày & Tuần</th><th>Line & Auditor</th><th style="text-align:center;">Trạng thái</th><th style="text-align:center;">Điểm</th><th style="text-align:center;">Xóa</th></tr>';
  data.forEach(function (it) {
    const ok = it.status === "Hoàn thành";
    const isLockedFuture = !ok && isFutureAuditDate(it.isoDate);
    const btnCls = ok ? "status-done" : (isLockedFuture ? "status-locked" : "status-pending");
    const btnTxt = ok ? "Hoàn thành" : (isLockedFuture ? "🔒 Chưa đến ngày" : "Chưa đánh giá");
    const sc = (ok && it.scorePercent !== null)
      ? '<span class="score-badge ' + (it.scorePercent >= scoreTargetPercent ? "score-green" : "score-red") + '">' + it.passCount + "/" + checklistQuestions.length + "<br><strong>" + it.scorePercent + "%</strong></span>"
      : "-";
    const lineOpts = mLines.map(function (ln) { return '<option value="' + ln + '" ' + (it.line === ln ? "selected" : "") + ">🏭 " + ln + "</option>"; }).join("");
    const audOpts = mAuds.map(function (au) { return '<option value="' + au + '" ' + (it.auditor === au ? "selected" : "") + ">👤 " + au + "</option>"; }).join("");
    html += '<tr><td><div class="sch-date-box"><div class="sch-date-main"><span>' + it.date + '</span>' +
      '<span class="sch-date-edit-btn" title="Đổi ngày">📅<input type="date" value="' + (it.isoDate || "") + '" onchange="updateScheduleField(' + it.id + ', \'isoDate\', this.value)"></span></div>' +
      '<span class="sch-date-sub">' + it.week + " • T" + it.month + "/" + it.year + "</span></div></td>" +
      '<td><div class="sch-cell-stack"><select class="sch-mini-select" onchange="updateScheduleField(' + it.id + ', \'line\', this.value)">' + lineOpts + "</select>" +
      '<select class="sch-mini-select" onchange="updateScheduleField(' + it.id + ', \'auditor\', this.value)">' + audOpts + "</select></div></td>" +
      '<td style="text-align:center;"><button class="status-btn ' + btnCls + '" onclick="openChecklistForAudit(' + it.id + ')">' + btnTxt + "</button></td>" +
      '<td style="text-align:center;">' + sc + "</td>" +
      '<td style="text-align:center;"><button type="button" class="tag-del-btn" onclick="deleteSingleSchedule(' + it.id + ')">\uD83D\uDDD1</button></td></tr>';
  });
  area.innerHTML = html + "</table></div>";
}
// =========================================================================
// [OPEN LIST] Đồng bộ mục Không đạt, bảo toàn ảnh trước/sau & lọc Open List
// =========================================================================
let olQuickStatusFilter = "all";

window.setOlQuickStatus = function (mode) {
  olQuickStatusFilter = mode;
  const map = { all: "olQuickAll", open: "olQuickOpen", done: "olQuickDone" };
  Object.keys(map).forEach(function (k) {
    const el = document.getElementById(map[k]);
    if (el) el.classList.toggle("quick-tab-active", k === mode);
  });
  window.applyOpenListFilters();
};

function addDaysToIsoDate(iso, days) {
  const p = String(iso || "").split("-");
  if (p.length !== 3) return "";
  const d = new Date(parseInt(p.slice(0, 1).shift(), 10), parseInt(p.slice(1, 2).shift(), 10) - 1, parseInt(p.slice(2, 3).shift(), 10));
  d.setDate(d.getDate() + days);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function syncOpenListFromSchedules() {
  const map = new Map();
  openListData.forEach(function (x) { map.set(x.uid, x); });
  const list = [];
  scheduleData.forEach(function (a) {
    if (a.status === "Hoàn thành" && a.results) {
      Object.keys(a.results).forEach(function (q) {
        if (a.results[q] === "Không đạt") {
          const qn = parseInt(q, 10), uid = a.id + "_" + qn, pr = map.get(uid);
          const dt = (a.failDetails && a.failDetails[qn]) || { comment: "", image: "", pic: "" };
          const resolvedCmt = (dt.comment !== undefined && dt.comment !== "") ? dt.comment : (pr ? (pr.comment || "") : "");
          const resolvedImg = dt.image ? dt.image : (pr ? (pr.image || "") : "");
          const resolvedPic = dt.pic ? dt.pic : (pr ? (pr.pic || "") : "");
          const actTxt = pr ? (pr.actionText || "") : "", afterImg = pr ? (pr.afterImage || "") : "", rejReason = pr ? (pr.rejectReason || "") : "";
          const finalOk = pr ? (pr.isOk || (!rejReason && Boolean(actTxt.trim()) && Boolean(afterImg))) : false;
          list.push({
            uid: uid, auditId: a.id, date: a.date, year: a.year, month: a.month, week: a.week,
            line: a.line, auditor: a.auditor, qNum: qn, questionText: checklistQuestions[qn - 1] || "",
            comment: resolvedCmt, image: resolvedImg, dueDate: pr ? pr.dueDate : addDaysToIsoDate(a.isoDate, 7),
            actionText: actTxt, afterImage: afterImg, isOk: finalOk, rejectReason: rejReason, pic: resolvedPic
          });
        }
      });
    }
  });
  openListData = list;
  buildOpenListFilters();
  window.applyOpenListFilters();
}

function buildOpenListFilters() {
  fillDropdown("olYearFilter", openListData.map(function (x) { return x.year; }), "Tất cả năm");
  renderMultiOptions("olMonthList", "olMonthLabel", allMonthsMaster, "window.onOpenListYearOrMonthChange", "Tất cả tháng", "tháng");
  updateOpenListWeekOptions();
  fillDropdown("olLineFilter", getMergedMasterLines(), "Tất cả Line");
  fillDropdown("olAuditorFilter", getMergedMasterAuditors(), "Tất cả Auditor");
}

function updateOpenListWeekOptions() {
  const y = document.getElementById("olYearFilter"), selM = getSelectedMulti("olMonthList");
  if (!y) return;
  const weeks = Array.from(new Set(openListData.filter(function (x) {
    return (y.value === "" || x.year === y.value) && (selM.length === 0 || selM.includes(x.month));
  }).map(function (x) { return x.week; }).filter(Boolean))).sort();
  renderMultiOptions("olWeekList", "olWeekLabel", weeks, "window.applyOpenListFilters", "Tất cả tuần", "tuần");
}

window.onOpenListYearOrMonthChange = function () { updateOpenListWeekOptions(); window.applyOpenListFilters(); };

window.applyOpenListFilters = function () {
  const y = document.getElementById("olYearFilter").value, m = getSelectedMulti("olMonthList"), w = getSelectedMulti("olWeekList");
  const l = document.getElementById("olLineFilter").value, a = document.getElementById("olAuditorFilter").value;
  const kw = String((document.getElementById("olSearchInput") || {}).value || "").trim().toLowerCase();
  renderOpenListTable(openListData.filter(function (x) {
    if (olQuickStatusFilter === "open" && x.isOk) return false;
    if (olQuickStatusFilter === "done" && !x.isOk) return false;
    if (onlyMyOpenList && mySavedUserName && x.pic !== mySavedUserName && x.auditor !== mySavedUserName) return false;
    if (kw && !(x.line.toLowerCase().includes(kw) || (x.pic || "").toLowerCase().includes(kw) || (x.comment || "").toLowerCase().includes(kw))) return false;
    return (y === "" || x.year === y) && (m.length === 0 || m.includes(x.month)) && (w.length === 0 || w.includes(x.week)) && (l === "" || x.line === l) && (a === "" || x.auditor === a);
  }));
};

window.clearOpenListFilters = function () {
  onlyMyOpenList = false; updateMyFilterButtonsUI(); window.setOlQuickStatus("all");
  document.getElementById("olYearFilter").selectedIndex = 0;
  resetMultiSelect("olMonthList", "olMonthLabel", "Tất cả tháng"); updateOpenListWeekOptions();
  resetMultiSelect("olWeekList", "olWeekLabel", "Tất cả tuần");
  document.getElementById("olLineFilter").selectedIndex = 0; document.getElementById("olAuditorFilter").selectedIndex = 0;
  renderOpenListTable(openListData);
};
// =========================================================================
// [HIỂN THỊ ẢNH OPEN LIST] Hiển thị trực tiếp ảnh từ Google Sheet & Phóng to
// =========================================================================
window.updateOpenListField = function (uid, f, v) {
  if ((f === "comment" || f === "image") && !requireAdminAuth("sửa lỗi gốc")) {
    window.applyOpenListFilters();
    return;
  }
  const it = openListData.find(function (x) { return x.uid === uid; });
  if (!it) return;
  it[f] = v;
  const sch = scheduleData.find(function (s) { return s.id === it.auditId; });
  if (sch && sch.failDetails && sch.failDetails[it.qNum]) {
    if (f === "comment") sch.failDetails[it.qNum].comment = v;
    if (f === "image") sch.failDetails[it.qNum].image = v;
    if (f === "pic") sch.failDetails[it.qNum].pic = v;
  }
  if (f === "actionText" || f === "afterImage") {
    it.isOk = Boolean(String(it.actionText || "").trim()) && Boolean(String(it.afterImage || "").trim());
    if (it.isOk) it.rejectReason = "";
    window.applyOpenListFilters();
    window.updateDashboard();
  }
  window.saveToGoogleSheet(false);
};

window.rejectOpenListItem = function (uid) {
  const it = openListData.find(function (x) { return x.uid === uid; });
  if (!it) return;
  const reason = prompt("↩️ Nhập lý do trả lại:", it.rejectReason || "Chưa đạt yêu cầu 5S.");
  if (reason === null) return;
  it.isOk = false;
  it.rejectReason = reason;
  window.applyOpenListFilters();
  window.updateDashboard();
  window.saveToGoogleSheet(false);
};

window.handleBeforeImage = function (uid, el) {
  const f = el.files ? el.files.item(0) : null;
  if (!f) return;
  compressImageToBase64(f, function (img) {
    window.updateOpenListField(uid, "image", img);
    window.applyOpenListFilters();
  });
};

window.handleAfterImage = function (uid, el) {
  const f = el.files ? el.files.item(0) : null;
  if (!f) return;
  compressImageToBase64(f, function (img) {
    window.updateOpenListField(uid, "afterImage", img);
  });
};

window.viewFullImage = function (src, caption) {
  const resolved = resolveDisplayImageUrl(src);
  if (!resolved) return;
  let modal = document.getElementById("imgLightboxModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "imgLightboxModal";
    modal.style.cssText =
      "position:fixed;inset:0;background:rgba(2,10,24,0.92);z-index:9999;" +
      "display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;";
    modal.onclick = function () { modal.style.display = "none"; };
    document.body.appendChild(modal);
  }
  modal.innerHTML =
    '<div style="color:#22d3ee;font-weight:bold;margin-bottom:10px;">' + (caption || "Phóng to") + '</div>' +
    '<img src="' + resolved + '" referrerpolicy="no-referrer" style="max-width:95vw;max-height:78vh;border-radius:10px;border:2px solid #22d3ee;">' +
    '<button type="button" style="margin-top:14px;background:#ef4444;color:#fff;border:none;padding:8px 20px;border-radius:8px;font-weight:bold;">✕ Đóng</button>';
  modal.style.display = "flex";
};

window.handleThumbLoadFallback = function (imgEl, fileId) {
  if (!imgEl || !fileId) {
    if (imgEl && imgEl.parentNode) imgEl.parentNode.innerHTML = '<span class="ol-no-img">Lỗi tải ảnh</span>';
    return;
  }
  const step = Number(imgEl.getAttribute("data-retry") || "0");
  if (step === 0) {
    imgEl.setAttribute("data-retry", "1");
    imgEl.src = "https://lh3." + "https://googleusercontent.com" + fileId;
  } else if (step === 1) {
    imgEl.setAttribute("data-retry", "2");
    imgEl.src = "https://drive." + "https://google.com" + fileId;
  } else if (imgEl.parentNode) {
    imgEl.parentNode.innerHTML = '<span class="ol-no-img">Lỗi tải ảnh</span>';
  }
};

function buildSafeThumbHtml(imgSrc, caption, isMob) {
  const s = String(imgSrc || "").trim();
  const slotCls = isMob ? "ol-photo-frame" : "ol-img-slot";
  if (!s) {
    return '<div class="' + slotCls + '"><span class="ol-no-img">Chưa có ảnh</span></div>';
  }
  if (s.startsWith("data:image/")) {
    return '<div class="' + slotCls + '" onclick="viewFullImage(this.querySelector(\'img\').src, \'' + caption + '\')">' +
      '<img src="' + s + '" class="ol-thumb" alt="Ảnh 5S">' +
      "</div>";
  }
  const fileId = extractDriveIdSafe(s);
  const resolved = fileId ? makeDriveThumbUrl(fileId) : resolveDisplayImageUrl(s);
  return '<div class="' + slotCls + '" onclick="viewFullImage(\'' + resolved + '\', \'' + caption + '\')">' +
    '<img src="' + resolved + '" referrerpolicy="no-referrer" class="ol-thumb" ' +
    'onerror="handleThumbLoadFallback(this, \'' + fileId + '\')">' +
    "</div>";
}
// =========================================================================
// [BẢNG & THẺ MOBILE OPEN LIST] Hiển thị danh sách lỗi Before / After
// =========================================================================
function renderOpenListTable(data) {
  const c = document.getElementById("openListTableArea");
  if (!c) return;
  if (!data.length) {
    c.innerHTML = '<div class="tableWrap"><p style="text-align:center; padding:24px;">✅ Không có hạng mục Open List nào.</p></div>';
    return;
  }
  let desk = '<div class="tableWrap desktop-ol-table"><table><tr><th>Thời gian & Line</th><th>Câu & Tiêu chí</th><th>Nội dung lỗi</th><th style="text-align:center;">Ảnh trước</th><th>Hạn & PIC</th><th>Khắc phục (PIC)</th><th style="text-align:center;">Ảnh sau</th><th style="text-align:center;">Trạng thái</th></tr>';
  let mob = '<div class="ol-mobile-list">';
  data.forEach(function (it) {
    const po = buildPicOptionsHtml(it.line, it.pic);
    const bDesk = buildSafeThumbHtml(it.image, "Ảnh trước - " + it.line, false);
    const aDesk = buildSafeThumbHtml(it.afterImage, "Ảnh sau - " + it.line, false);
    const isRejected = !it.isOk && Boolean(it.rejectReason);
    const sCls = it.isOk ? "ol-status-done" : (isRejected ? "ol-status-rejected" : "ol-status-open");
    const sTxt = it.isOk ? "✅ Đã đóng" : (isRejected ? "⚠️ Trả lại" : "🔴 Chờ khắc phục");
    const actHint = it.isOk
      ? '<br><button type="button" class="btn-reject-ol" onclick="rejectOpenListItem(\'' + it.uid + '\')">↩️ Trả lại</button>'
      : (isRejected ? '<div class="ol-reject-note"><strong>Lý do:</strong> ' + it.rejectReason + "</div>" : "");
    desk += "<tr><td><strong>" + it.line + "</strong><br><small>" + it.date + " (" + it.auditor + ")</small></td>" +
      '<td><span class="q-badge">Câu ' + it.qNum + "</span><div>" + it.questionText + "</div></td>" +
      '<td><textarea class="ol-action-textarea" onchange="updateOpenListField(\'' + it.uid + '\', \'comment\', this.value)">' + (it.comment || "") + "</textarea></td>" +
      '<td style="text-align:center;">' + bDesk + '<label class="ol-file-label">📷 Ảnh trước<input type="file" accept="image/*" style="display:none;" onchange="handleBeforeImage(\'' + it.uid + '\', this)"></label></td>' +
      '<td><input type="date" value="' + (it.dueDate || "") + '" onchange="updateOpenListField(\'' + it.uid + '\', \'dueDate\', this.value)"><br><select onchange="updateOpenListField(\'' + it.uid + '\', \'pic\', this.value)">' + po + "</select></td>" +
      '<td><textarea class="ol-action-textarea" onchange="updateOpenListField(\'' + it.uid + '\', \'actionText\', this.value)">' + (it.actionText || "") + "</textarea></td>" +
      '<td style="text-align:center;">' + aDesk + '<label class="ol-file-label">📷 Ảnh sau<input type="file" accept="image/*" style="display:none;" onchange="handleAfterImage(\'' + it.uid + '\', this)"></label></td>' +
      '<td style="text-align:center;"><span class="ol-status-badge ' + sCls + '">' + sTxt + "</span>" + actHint + "</td></tr>";
    mob += buildOpenListMobileCard(it, po, sCls, sTxt, isRejected);
  });
  c.innerHTML = desk + "</table></div>" + mob + "</div>";
}

function buildOpenListMobileCard(it, po, sCls, sTxt, isRejected) {
  const bMob = buildSafeThumbHtml(it.image, "Ảnh trước - " + it.line, true);
  const aMob = buildSafeThumbHtml(it.afterImage, "Ảnh sau - " + it.line, true);
  return '<div class="ol-card"><div class="ol-card-head"><div><span class="q-badge">Câu ' + it.qNum +
    '</span><span class="ol-card-line">' + it.line + '</span><div class="ol-card-sub">' + it.date + " • " + it.auditor +
    '</div></div><div><span class="ol-status-badge ' + sCls + '">' + sTxt + "</span>" +
    (it.isOk ? '<br><button type="button" class="btn-reject-ol" onclick="rejectOpenListItem(\'' + it.uid + '\')">↩️ Trả lại</button>' : "") +
    "</div></div>" +
    (isRejected ? '<div class="ol-reject-note" style="margin-bottom:8px;"><strong>⚠️ Trả lại:</strong> ' + it.rejectReason + "</div>" : "") +
    '<div class="ol-card-question">' + it.questionText + '</div><div class="ol-photo-compare">' +
    '<div class="ol-photo-card"><div>1. Ảnh trước</div>' + bMob + '<label class="ol-file-label">📷 Chọn ảnh<input type="file" accept="image/*" style="display:none;" onchange="handleBeforeImage(\'' + it.uid + '\', this)"></label></div>' +
    '<div class="ol-photo-card"><div>2. Ảnh sau</div>' + aMob + '<label class="ol-file-label">📷 Chọn ảnh<input type="file" accept="image/*" style="display:none;" onchange="handleAfterImage(\'' + it.uid + '\', this)"></label></div></div>' +
    '<div class="ol-sec-after"><div class="ol-card-grid2"><select onchange="updateOpenListField(\'' + it.uid + '\', \'pic\', this.value)">' + po +
    '</select><input type="date" value="' + (it.dueDate || "") + '" onchange="updateOpenListField(\'' + it.uid + '\', \'dueDate\', this.value)"></div>' +
    '<textarea rows="2" placeholder="Nhập khắc phục..." onchange="updateOpenListField(\'' + it.uid + '\', \'actionText\', this.value)">' + (it.actionText || "") + "</textarea></div></div>";
}
// =========================================================================
// [BỘ LỌC CẢNH BÁO CHƯA ĐÁNH GIÁ] Lọc theo Năm, Tháng, Tuần, Line & Auditor
// =========================================================================
function formatIsoDateStr(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function formatShortDateStr(d) {
  return String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0");
}
function buildPendingAlertFilters() {
  fillDropdown("paYearFilter", scheduleData.map(function (x) { return x.year; }), "Tất cả năm");
  renderMultiOptions("paMonthList", "paMonthLabel", allMonthsMaster, "window.onPendingYearOrMonthChange", "Tất cả tháng", "tháng");
  updatePendingWeekOptions();
  fillDropdown("paLineFilter", getMergedMasterLines(), "Tất cả Line");
  fillDropdown("paAuditorFilter", getMergedMasterAuditors(), "Tất cả Auditor");
}
function updatePendingWeekOptions() {
  const y = document.getElementById("paYearFilter");
  const selM = getSelectedMulti("paMonthList");
  if (!y) return;
  const weeks = Array.from(new Set(scheduleData.filter(function (x) {
    return (y.value === "" || x.year === y.value) && (selM.length === 0 || selM.includes(x.month));
  }).map(function (x) { return x.week; }).filter(Boolean))).sort();
  renderMultiOptions("paWeekList", "paWeekLabel", weeks, "window.renderPendingAuditorsAlert", "Mặc định", "tuần");
}
window.onPendingYearOrMonthChange = function () {
  updatePendingWeekOptions();
  window.renderPendingAuditorsAlert();
};
window.resetPendingAlertFilters = function () {
  document.getElementById("paYearFilter").selectedIndex = 0;
  resetMultiSelect("paMonthList", "paMonthLabel", "Tất cả tháng");
  updatePendingWeekOptions();
  resetMultiSelect("paWeekList", "paWeekLabel", "Mặc định");
  document.getElementById("paLineFilter").selectedIndex = 0;
  document.getElementById("paAuditorFilter").selectedIndex = 0;
  window.renderPendingAuditorsAlert();
};
// =========================================================================
// [BẢNG CẢNH BÁO DASHBOARD] Thành viên trễ/chưa đánh giá & Open Point quá hạn
// =========================================================================
window.renderPendingAuditorsAlert = function () {
  const c = document.getElementById("dashboardPendingAuditorsArea");
  const rLbl = document.getElementById("pendingAuditRangeLabel");
  const cBadge = document.getElementById("pendingAuditCountBadge");
  if (!c) return;
  const today = new Date(), diff = today.getDay() === 0 ? -6 : 1 - today.getDay();
  const thisMon = new Date(today); thisMon.setDate(today.getDate() + diff); thisMon.setHours(0, 0, 0, 0);
  const lastMon = new Date(thisMon); lastMon.setDate(thisMon.getDate() - 7);
  const sIso = formatIsoDateStr(lastMon), tIso = formatIsoDateStr(today), mIso = formatIsoDateStr(thisMon);
  const fY = document.getElementById("paYearFilter").value, fM = getSelectedMulti("paMonthList");
  const fW = getSelectedMulti("paWeekList"), fL = document.getElementById("paLineFilter").value, fA = document.getElementById("paAuditorFilter").value;
  const custom = fY !== "" || fM.length > 0 || fW.length > 0 || fL !== "" || fA !== "";
  if (rLbl) rLbl.textContent = !custom ? "Mặc định: " + formatShortDateStr(lastMon) + " - " + formatShortDateStr(today) : "Đang lọc tùy chỉnh";
  const pending = scheduleData.filter(function (it) {
    if (it.status === "Hoàn thành" || !it.isoDate || it.isoDate > tIso) return false;
    if (!custom) return it.isoDate >= sIso && it.isoDate <= tIso;
    return (fY === "" || it.year === fY) && (fM.length === 0 || fM.includes(it.month)) &&
      (fW.length === 0 || fW.includes(it.week)) && (fL === "" || it.line === fL) && (fA === "" || it.auditor === fA);
  }).sort(function (a, b) { return a.isoDate.localeCompare(b.isoDate); });
  if (cBadge) cBadge.textContent = pending.length + " lượt chưa đánh giá";
  if (!pending.length) {
    c.innerHTML = '<div style="text-align:center; padding:12px;">✅ Không có thành viên nào trễ hoặc chưa đánh giá.</div>';
    return;
  }
  let h = '<div style="overflow-x:auto;"><table class="danger-table"><tr><th>STT</th><th>Auditor</th><th>Line</th><th>Ngày</th><th>Tuần</th><th>Cảnh báo</th><th>Thao tác</th></tr>';
  pending.forEach(function (it, i) {
    const b = it.isoDate < mIso ? "🚨 Quá hạn" : (it.isoDate < tIso ? "⚠️ Trễ hạn" : "⏰ Hôm nay");
    h += '<tr class="danger-row"><td>' + (i + 1) + '</td><td><span class="auditor-red-pill">👤 ' + it.auditor +
      "</span></td><td>" + it.line + "</td><td>" + it.date + "</td><td>" + it.week + "</td><td>" + b +
      '</td><td><button class="btn-audit-now" onclick="openChecklistForAudit(' + it.id + ')">Đánh giá ngay</button></td></tr>';
  });
  c.innerHTML = h + "</table></div>";
};

window.jumpToOverdueOpenItem = function (lineName) {
  window.showPage("openlist");
  window.clearOpenListFilters();
  window.setOlQuickStatus("open");
  const lf = document.getElementById("olLineFilter");
  if (lf) {
    lf.value = lineName;
    window.applyOpenListFilters();
  }
};

window.renderOverdueOpenPointsAlert = function () {
  const area = document.getElementById("dashboardOverdueOpenArea");
  const badge = document.getElementById("overdueOpenCountBadge");
  if (!area) return;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tIso = formatIsoDateStr(today);
  const overdue = openListData.filter(function (it) {
    return !it.isOk && it.dueDate && it.dueDate < tIso;
  }).sort(function (a, b) { return a.dueDate.localeCompare(b.dueDate); });
  if (badge) badge.textContent = overdue.length + " mục quá hạn";
  if (!overdue.length) {
    area.innerHTML = '<div style="text-align:center; padding:12px;">✅ Không có hạng mục Open Point nào quá hạn khắc phục.</div>';
    return;
  }
  let h = '<div style="overflow-x:auto;"><table class="danger-table"><tr><th>STT</th><th>Line</th><th>Câu</th><th>Nội dung lỗi</th><th>PIC</th><th>Thời hạn</th><th>Thao tác</th></tr>';
  overdue.forEach(function (it, idx) {
    h += '<tr class="danger-row"><td>' + (idx + 1) + "</td><td><strong>" + it.line +
      '</strong></td><td><span class="q-badge">Câu ' + it.qNum + "</span></td><td>" +
      (it.comment || it.questionText) + "</td><td>👷 " + (it.pic || "Chưa gán") +
      "</td><td>" + it.dueDate + '</td><td><button class="btn-audit-now" style="background:#d97706;" onclick="jumpToOverdueOpenItem(\'' + it.line + '\')">🛠️ Xử lý</button></td></tr>';
  });
  area.innerHTML = h + "</table></div>";
};
// =========================================================================
// [BIỂU ĐỒ XU HƯỚNG TUẦN] Vẽ biểu đồ đường điểm 5S theo từng Line
// =========================================================================
const trendLinePalette = ["#06b6d4", "#d946ef", "#10b981", "#f97316", "#3b82f6", "#ec4899", "#14b8a6", "#8b5cf6", "#eab308"];

window.onTrendTargetChange = function (val) {
  const num = Math.min(100, Math.max(1, Number(val) || 75));
  scoreTargetPercent = num;
  localStorage.setItem("AUDIT_5S_TARGET_PCT", String(num));
  const inp = document.getElementById("trendTargetInput");
  if (inp) inp.value = num;
  window.renderLineTrendSection();
  window.updateDashboard();
  renderScoreSummaryTable();
  window.saveToGoogleSheet(false);
};

function buildTrendFilters() {
  const inp = document.getElementById("trendTargetInput");
  if (inp) inp.value = scoreTargetPercent;
  fillDropdown("trYearFilter", scheduleData.map(function (x) { return x.year; }), "Tất cả năm");
  renderMultiOptions("trMonthList", "trMonthLabel", allMonthsMaster, "window.onTrendYearOrMonthChange", "Tất cả tháng", "tháng");
  updateTrendWeekOptions();
  renderMultiOptions("trLineList", "trLineLabel", getMergedMasterLines(), "window.renderLineTrendSection", "Tất cả Line", "Line");
}

function updateTrendWeekOptions() {
  const y = document.getElementById("trYearFilter");
  const selM = getSelectedMulti("trMonthList");
  if (!y) return;
  const weeks = Array.from(new Set(scheduleData.filter(function (x) {
    return (y.value === "" || x.year === y.value) && (selM.length === 0 || selM.includes(x.month));
  }).map(function (x) { return x.week; }).filter(Boolean))).sort();
  renderMultiOptions("trWeekList", "trWeekLabel", weeks, "window.renderLineTrendSection", "Tất cả tuần", "tuần");
}

window.onTrendYearOrMonthChange = function () {
  updateTrendWeekOptions();
  window.renderLineTrendSection();
};

window.clearTrendFilters = function () {
  const y = document.getElementById("trYearFilter");
  if (y) y.selectedIndex = 0;
  resetMultiSelect("trMonthList", "trMonthLabel", "Tất cả tháng");
  updateTrendWeekOptions();
  resetMultiSelect("trWeekList", "trWeekLabel", "Tất cả tuần");
  resetMultiSelect("trLineList", "trLineLabel", "Tất cả Line");
  window.renderLineTrendSection();
};

window.renderLineTrendSection = function () {
  const el = document.getElementById("weeklyTrendChart");
  const legBar = document.getElementById("trendLegendBar");
  if (!el || !el.parentNode) return;
  const holder = el.parentNode;
  const y = (document.getElementById("trYearFilter") || {}).value || "";
  const m = getSelectedMulti("trMonthList"), w = getSelectedMulti("trWeekList"), selLines = getSelectedMulti("trLineList");
  const activeLines = selLines.length > 0 ? selLines : getMergedMasterLines();
  const txtMain = isLightTheme ? "#0f172a" : "#e2e8f0";
  const gridStroke = isLightTheme ? "rgba(15,23,42,0.12)" : "rgba(192,38,211,0.18)";
  const done = scheduleData.filter(function (x) {
    return x.status === "Hoàn thành" && x.week && (y === "" || x.year === y) &&
      (m.length === 0 || m.includes(x.month)) && (w.length === 0 || w.includes(x.week)) && activeLines.includes(x.line);
  });
  const weekKeys = Array.from(new Set(done.map(function (x) { return (x.year || "") + "_" + x.week; }))).sort().slice(-10);
  const weekLabels = weekKeys.map(function (k) { return k.split("_").pop(); });
  if (legBar) {
    legBar.innerHTML = '<span style="font-weight:700; color:#10b981;">● ≥ ' + scoreTargetPercent + '% (Đạt)</span>' +
      '<span style="font-weight:700; color:#f97316;">● Gần đạt</span>' +
      '<span style="font-weight:700; color:#f43f5e;">● Thấp</span>';
  }
  if (!weekLabels.length) {
    holder.innerHTML = '<canvas id="weeklyTrendChart" style="display:none;"></canvas><div style="text-align:center; padding:65px 10px;">Chưa có dữ liệu tuần hoàn thành.</div>';
    return;
  }
  const W = Math.max(holder.clientWidth || 340, 290), H = 275, pL = 34, pR = 14, pT = 22, pB = 55;
  const cW = W - pL - pR, cH = H - pT - pB;
  let svg = '<svg width="100%" height="' + H + '" viewBox="0 0 ' + W + " " + H + '">';
  for (let g = 0; g <= 4; g++) {
    const v = g * 25, yp = pT + cH - (cH * g) / 4;
    svg += '<line x1="' + pL + '" y1="' + yp + '" x2="' + (W - pR) + '" y2="' + yp + '" stroke="' + gridStroke + '"/>' +
      '<text x="' + (pL - 5) + '" y="' + (yp + 3) + '" fill="' + txtMain + '" font-size="10" font-weight="600" text-anchor="end">' + v + "%</text>";
  }
  const targetY = pT + cH - (scoreTargetPercent / 100) * cH;
  svg += '<line x1="' + pL + '" y1="' + targetY + '" x2="' + (W - pR) + '" y2="' + targetY + '" stroke="#f97316" stroke-dasharray="5,4" stroke-width="1.6"/>';
  const stepX = weekLabels.length > 1 ? cW / (weekLabels.length - 1) : 0;
  weekLabels.forEach(function (wl, idx) {
    const lx = weekLabels.length > 1 ? pL + idx * stepX : pL + cW / 2;
    svg += '<text x="' + lx + '" y="' + (pT + cH + 17) + '" fill="' + txtMain + '" font-size="10.5" font-weight="bold" text-anchor="middle">' + wl + "</text>";
  });
  activeLines.forEach(function (ln, lIdx) {
    const col = trendLinePalette[lIdx % trendLinePalette.length], pts = [];
    weekKeys.forEach(function (wk, wIdx) {
      const items = done.filter(function (x) { return x.line === ln && ((x.year || "") + "_" + x.week) === wk; });
      if (items.length) {
        const avg = Number((items.reduce(function (s, x) { return s + (Number(x.scorePercent) || 0); }, 0) / items.length).toFixed(1));
        pts.push({ x: weekLabels.length > 1 ? pL + wIdx * stepX : pL + cW / 2, y: pT + cH - (avg / 100) * cH, val: avg });
      }
    });
    if (pts.length > 1) svg += '<polyline fill="none" stroke="' + col + '" stroke-width="2.6" points="' + pts.map(function (p) { return p.x + "," + p.y; }).join(" ") + '"/>';
    pts.forEach(function (p) {
      svg += '<circle cx="' + p.x + '" cy="' + p.y + '" r="4.5" fill="' + col + '" stroke="#ffffff" stroke-width="1.5"><title>' + ln + ": " + p.val + "%</title></circle>";
    });
  });
  holder.innerHTML = '<canvas id="weeklyTrendChart" style="display:none;"></canvas>' + svg + "</svg>";
};
// =========================================================================
// [THỐNG KÊ 9 LINE & PARETO] Thanh tỷ lệ Đạt/Lỗi, Top 5 lỗi & Xếp hạng thi đua
// =========================================================================
function renderNineLineChartsAndTable(fSch, fOl) {
  const barArea = document.getElementById("passFailBarArea");
  const tblArea = document.getElementById("nineLineSummaryArea");
  if (!barArea || !tblArea) return;
  let barHtml = '<div style="display:flex; flex-direction:column; gap:10px;">';
  let tblHtml = '<table><tr><th>Line</th><th style="text-align:center;">Đánh giá</th><th style="text-align:center;">Tỷ lệ Đạt</th><th style="text-align:center;">Đạt</th><th style="text-align:center;">Lỗi</th><th style="text-align:center;">Open</th><th style="text-align:center;">Done</th></tr>';
  getMergedMasterLines().forEach(function (ln) {
    const lineAudits = fSch.filter(function (x) { return x.line === ln; });
    const doneAudits = lineAudits.filter(function (x) { return x.status === "Hoàn thành"; });
    let passQ = 0, failQ = 0;
    doneAudits.forEach(function (a) {
      if (a.results) {
        Object.keys(a.results).forEach(function (q) {
          if (a.results[q] === "Đạt") passQ++;
          else if (a.results[q] === "Không đạt") failQ++;
        });
      }
    });
    const tot = passQ + failQ;
    const passPct = tot > 0 ? Math.round((passQ / tot) * 100) : 0;
    barHtml += '<div><div style="display:flex; justify-content:space-between; font-size:12.5px; font-weight:700; margin-bottom:3px;"><span>' + ln + "</span><span>" + passQ + "/" + failQ + "</span></div>" +
      '<div style="height:12px; background:rgba(148,163,184,0.3); border-radius:6px; overflow:hidden; display:flex;">' +
      (tot > 0 ? '<div style="width:' + passPct + '%; background:linear-gradient(90deg,#10b981,#06b6d4);"></div><div style="width:' + (100 - passPct) + '%; background:linear-gradient(90deg,#c026d3,#f43f5e);"></div>' : "") + "</div></div>";
    const lineOl = fOl.filter(function (x) { return x.line === ln; });
    tblHtml += "<tr><td><strong>" + ln + '</strong></td><td style="text-align:center;">' + lineAudits.length +
      '</td><td style="text-align:center; font-weight:800; color:#10b981;">' + (tot > 0 ? passPct + "%" : "-") +
      '</td><td style="text-align:center;">' + passQ + '</td><td style="text-align:center;">' + failQ +
      '</td><td style="text-align:center;">' + lineOl.filter(function (x) { return !x.isOk; }).length +
      '</td><td style="text-align:center;">' + lineOl.filter(function (x) { return x.isOk; }).length + "</td></tr>";
  });
  barArea.innerHTML = barHtml + "</div>";
  tblArea.innerHTML = tblHtml + "</table>";
}

function renderParetoAndLeaderboard(fSch, fOl) {
  const paretoBox = document.getElementById("topRecurringDefectsArea");
  const leaderBox = document.getElementById("lineLeaderboardArea");
  if (!paretoBox || !leaderBox) return;
  const qFailCounts = {};
  let totalFails = 0;
  fSch.forEach(function (a) {
    if (a.status === "Hoàn thành" && a.results) {
      Object.keys(a.results).forEach(function (q) {
        if (a.results[q] === "Không đạt") {
          qFailCounts[q] = (qFailCounts[q] || 0) + 1;
          totalFails++;
        }
      });
    }
  });
  const top5 = Object.keys(qFailCounts).map(function (q) {
    const qn = parseInt(q, 10);
    return { qNum: qn, text: checklistQuestions[qn - 1] || ("Câu " + qn), count: qFailCounts[q] };
  }).sort(function (a, b) { return b.count - a.count; }).slice(0, 5);
  paretoBox.innerHTML = top5.length ? top5.map(function (it) {
    const pct = Math.round((it.count / totalFails) * 100);
    return '<div style="margin-bottom:8px; padding:8px; border:1px solid rgba(192,38,211,0.35); border-radius:9px;">' +
      '<div style="display:flex; justify-content:space-between; font-size:12.5px; font-weight:700;"><span>Câu ' + it.qNum + ": " + it.text +
      '</span><span style="color:#f43f5e;">' + it.count + " lần (" + pct + "%)</span></div></div>";
  }).join("") : '<div style="text-align:center; padding:20px;">✅ Chưa ghi nhận lỗi nào.</div>';

  const rankings = getMergedMasterLines().map(function (ln) {
    const done = fSch.filter(function (x) { return x.line === ln && x.status === "Hoàn thành"; });
    const avgScore = done.length ? Number((done.reduce(function (s, x) { return s + (Number(x.scorePercent) || 0); }, 0) / done.length).toFixed(1)) : -1;
    const olItems = fOl.filter(function (x) { return x.line === ln; });
    const doneOl = olItems.filter(function (x) { return x.isOk; }).length;
    return { line: ln, audits: done.length, avgScore: avgScore, fixRate: olItems.length ? Math.round((doneOl / olItems.length) * 100) : 100 };
  }).filter(function (r) { return r.audits > 0; }).sort(function (a, b) { return b.avgScore - a.avgScore; });
  leaderBox.innerHTML = rankings.length ? '<div class="tableWrap"><table><tr><th>Hạng</th><th>Line</th><th>Điểm TB</th><th>Đóng Open</th></tr>' +
    rankings.map(function (r, i) {
      return "<tr><td>#" + (i + 1) + "</td><td><strong>" + r.line + '</strong></td><td style="color:#10b981; font-weight:800;">' + r.avgScore + "%</td><td>" + r.fixRate + "%</td></tr>";
    }).join("") + "</table></div>" : '<div style="text-align:center; padding:20px;">Chưa có dữ liệu xếp hạng.</div>';
}
// =========================================================================
// [CẬP NHẬT DASHBOARD] Tính 4 thẻ KPI & vẽ 3 biểu đồ cột SVG Neon nhẹ
// =========================================================================
function buildDashboardFilters() {
  fillDropdown("dbYearFilter", scheduleData.map(function (x) { return x.year; }), "Tất cả năm");
  renderMultiOptions("dbMonthList", "dbMonthLabel", allMonthsMaster, "window.onDashboardYearOrMonthChange", "Tất cả tháng", "tháng");
  updateDashboardWeekOptions();
  fillDropdown("dbLineFilter", getMergedMasterLines(), "Tất cả Line");
}
function updateDashboardWeekOptions() {
  const y = document.getElementById("dbYearFilter");
  const selM = getSelectedMulti("dbMonthList");
  if (!y) return;
  const weeks = Array.from(new Set(scheduleData.filter(function (x) {
    return (y.value === "" || x.year === y.value) && (selM.length === 0 || selM.includes(x.month));
  }).map(function (x) { return x.week; }).filter(Boolean))).sort();
  renderMultiOptions("dbWeekList", "dbWeekLabel", weeks, "window.updateDashboard", "Tất cả tuần", "tuần");
}
window.onDashboardYearOrMonthChange = function () { updateDashboardWeekOptions(); window.updateDashboard(); };
window.clearDashboardFilters = function () {
  document.getElementById("dbYearFilter").selectedIndex = 0;
  resetMultiSelect("dbMonthList", "dbMonthLabel", "Tất cả tháng");
  updateDashboardWeekOptions();
  resetMultiSelect("dbWeekList", "dbWeekLabel", "Tất cả tuần");
  document.getElementById("dbLineFilter").selectedIndex = 0;
  window.updateDashboard();
};
window.onKpiClick = function (t) {
  if (t === "schedule") window.showPage("schedule");
  else if (t === "score") window.showPage("score");
  else if (t === "openlist") window.showPage("openlist");
};
function setKpiRing(rId, pId, val) {
  const p = Math.min(100, Math.max(0, Math.round(val))), r = document.getElementById(rId), t = document.getElementById(pId);
  if (r) r.style.setProperty("--p", p);
  if (t) t.textContent = p + "%";
}

window.updateDashboard = function () {
  window.renderPendingAuditorsAlert();
  window.renderOverdueOpenPointsAlert();
  const y = document.getElementById("dbYearFilter").value;
  const m = getSelectedMulti("dbMonthList");
  const w = getSelectedMulti("dbWeekList");
  const l = document.getElementById("dbLineFilter").value;
  const fSch = scheduleData.filter(function (x) {
    return (y === "" || x.year === y) && (m.length === 0 || m.includes(x.month)) && (w.length === 0 || w.includes(x.week)) && (l === "" || x.line === l);
  });
  const fOl = openListData.filter(function (x) {
    return (y === "" || x.year === y) && (m.length === 0 || m.includes(x.month)) && (w.length === 0 || w.includes(x.week)) && (l === "" || x.line === l);
  });
  const done = fSch.filter(function (x) { return x.status === "Hoàn thành"; });
  document.getElementById("auditCount").textContent = done.length;
  document.getElementById("auditPlanSub").textContent = fSch.length + " Kế hoạch";
  setKpiRing("ringAudit", "ringAuditPct", fSch.length ? (done.length / fSch.length) * 100 : 0);
  const avgVal = done.length ? Number((done.reduce(function (s, x) { return s + (Number(x.scorePercent) || 0); }, 0) / done.length).toFixed(1)) : 0;
  document.getElementById("avgScoreKpi").textContent = avgVal + "%";
  setKpiRing("ringScore", "ringScorePct", avgVal);
  const openLeft = fOl.filter(function (x) { return !x.isOk; }).length;
  const openDone = fOl.filter(function (x) { return x.isOk; }).length;
  document.getElementById("openPointKpi").textContent = openLeft;
  document.getElementById("openTotalSub").textContent = fOl.length + " Tổng lỗi (" + openDone + " Done)";
  setKpiRing("ringOpen", "ringOpenPct", fOl.length ? (openDone / fOl.length) * 100 : 100);
  const lines = l === "" ? getMergedMasterLines() : [l];
  document.getElementById("lineCount").textContent = lines.length;
  const avgS = [], openC = [], doneC = [], totO = [];
  lines.forEach(function (ln) {
    const ld = done.filter(function (x) { return x.line === ln; });
    avgS.push(ld.length ? Number((ld.reduce(function (s, x) { return s + (Number(x.scorePercent) || 0); }, 0) / ld.length).toFixed(1)) : 0);
    const li = fOl.filter(function (x) { return x.line === ln; });
    openC.push(li.filter(function (x) { return !x.isOk; }).length);
    doneC.push(li.filter(function (x) { return x.isOk; }).length);
    totO.push(li.length);
  });
  renderSvgChart("lineScoreChart", lines, [{ label: "Điểm TB (%)", data: avgS, color: "#06b6d4", dyn: function (v) { return v >= scoreTargetPercent ? "#10b981" : "#f43f5e"; } }], 100, true);
  renderSvgChart("lineStatusChart", lines, [{ label: "Open", data: openC, color: "#f97316" }, { label: "Done", data: doneC, color: "#06b6d4" }], null, false);
  renderSvgChart("totalOpenChart", lines, [{ label: "Tổng Open", data: totO, color: "#d946ef" }], null, false);
  renderNineLineChartsAndTable(fSch, fOl);
  renderParetoAndLeaderboard(fSch, fOl);
  window.renderLineTrendSection();
};

function renderSvgChart(id, labels, series, maxY, isPct) {
  const el = document.getElementById(id);
  if (!el || !el.parentNode) return;
  const holder = el.parentNode;
  const W = Math.max(holder.clientWidth || 340, 290), H = 255;
  const pL = 32, pR = 10, pT = 20, pB = 64;
  const cW = W - pL - pR, cH = H - pT - pB;
  const txtCol = isLightTheme ? "#0f172a" : "#f8fafc";
  const gridStroke = isLightTheme ? "rgba(15,23,42,0.12)" : "rgba(192,38,211,0.18)";
  let highest = 1;
  series.forEach(function (s) {
    s.data.forEach(function (v) { if (Number(v) > highest) highest = Number(v); });
  });
  let mY = maxY || Math.max(2, Math.ceil(highest * 1.25));
  let svg = '<svg width="100%" height="' + H + '" viewBox="0 0 ' + W + " " + H + '">';
  for (let g = 0; g <= 4; g++) {
    const v = isPct ? Math.round((mY / 4) * g) : Number(((mY / 4) * g).toFixed(1));
    const yp = pT + cH - (cH * g) / 4;
    svg += '<line x1="' + pL + '" y1="' + yp + '" x2="' + (W - pR) + '" y2="' + yp + '" stroke="' + gridStroke + '"/>' +
      '<text x="' + (pL - 4) + '" y="' + (yp + 3) + '" fill="' + txtCol + '" font-size="9.5" font-weight="600" text-anchor="end">' + v + (isPct ? "%" : "") + "</text>";
  }
  const gW = cW / Math.max(labels.length, 1);
  labels.forEach(function (lbl, i) {
    const gx = pL + i * gW;
    const bW = Math.min(24, (gW * 0.72) / series.length);
    const startX = gx + (gW - (bW * series.length + (series.length - 1) * 2)) / 2;
    series.forEach(function (s, si) {
      const val = Number(s.data[i]) || 0;
      const bH = val > 0 ? Math.max(4, (val / mY) * cH) : 0;
      const bx = startX + si * (bW + 2), by = pT + cH - bH;
      if (bH > 0) {
        svg += '<rect x="' + bx + '" y="' + by + '" width="' + bW + '" height="' + bH + '" rx="3" fill="' + (s.dyn ? s.dyn(val) : s.color) + '"/>' +
          '<text x="' + (bx + bW / 2) + '" y="' + (by - 3) + '" fill="' + txtCol + '" font-size="9.5" font-weight="bold" text-anchor="middle">' + val + (isPct ? "%" : "") + "</text>";
      }
    });
    const tx = gx + gW / 2, ty = pT + cH + 11;
    const shortLbl = lbl.length > 11 ? lbl.slice(0, 10) + ".." : lbl;
    svg += '<text x="' + tx + '" y="' + ty + '" fill="' + txtCol + '" font-size="9.5" font-weight="600" text-anchor="end" transform="rotate(-40 ' + tx + " " + ty + ')">' + shortLbl + "</text>";
  });
  holder.innerHTML = '<canvas id="' + id + '" style="display:none;"></canvas>' + svg + "</svg>";
}
// =========================================================================
// [TAB ĐIỂM ĐÁNH GIÁ] Bảng phân tích điểm TB & lịch sử từng lượt chấm theo Line
// =========================================================================
function buildScoreFilters() {
  fillDropdown("scYearFilter", scheduleData.map(function (x) { return x.year; }), "Tất cả năm");
  renderMultiOptions("scMonthList", "scMonthLabel", allMonthsMaster, "window.onScoreYearOrMonthChange", "Tất cả tháng", "tháng");
  updateScoreWeekOptions();
  fillDropdown("scLineFilter", getMergedMasterLines(), "Tất cả Line");
}

function updateScoreWeekOptions() {
  const y = document.getElementById("scYearFilter");
  const selM = getSelectedMulti("scMonthList");
  if (!y) return;
  const weeks = Array.from(new Set(scheduleData.filter(function (x) {
    return (y.value === "" || x.year === y.value) && (selM.length === 0 || selM.includes(x.month));
  }).map(function (x) { return x.week; }).filter(Boolean))).sort();
  renderMultiOptions("scWeekList", "scWeekLabel", weeks, "renderScoreSummaryTable", "Tất cả tuần", "tuần");
}

window.onScoreYearOrMonthChange = function () {
  updateScoreWeekOptions();
  renderScoreSummaryTable();
};

window.clearScoreFilters = function () {
  document.getElementById("scYearFilter").selectedIndex = 0;
  resetMultiSelect("scMonthList", "scMonthLabel", "Tất cả tháng");
  updateScoreWeekOptions();
  resetMultiSelect("scWeekList", "scWeekLabel", "Tất cả tuần");
  document.getElementById("scLineFilter").selectedIndex = 0;
  renderScoreSummaryTable();
};

window.toggleScoreLineDetail = function (idx) {
  const row = document.getElementById("scoreDetailRow_" + idx);
  if (row) row.classList.toggle("hidden");
};

function renderScoreSummaryTable() {
  const c = document.getElementById("scoreTableArea");
  const kpiBox = document.getElementById("scoreKpiOverview");
  if (!c) return;
  const y = (document.getElementById("scYearFilter") || {}).value || "";
  const m = getSelectedMulti("scMonthList"), w = getSelectedMulti("scWeekList");
  const l = (document.getElementById("scLineFilter") || {}).value || "";
  const doneAll = scheduleData.filter(function (x) {
    return x.status === "Hoàn thành" && (y === "" || x.year === y) &&
      (m.length === 0 || m.includes(x.month)) && (w.length === 0 || w.includes(x.week)) && (l === "" || x.line === l);
  });
  const totalAvg = doneAll.length ? Number((doneAll.reduce(function (s, x) { return s + (Number(x.scorePercent) || 0); }, 0) / doneAll.length).toFixed(1)) : 0;
  const passAudits = doneAll.filter(function (x) { return Number(x.scorePercent) >= scoreTargetPercent; }).length;
  const passRate = doneAll.length ? Math.round((passAudits / doneAll.length) * 100) : 0;
  if (kpiBox) {
    kpiBox.innerHTML =
      '<div class="kpi-card"><div><div class="kpi-title">Điểm TB Toàn Xưởng</div><div class="kpi-sub">Target ≥ ' + scoreTargetPercent + '%</div><div class="kpi-value">' + totalAvg + '%</div></div><div class="kpi-ring" style="--p:' + Math.round(totalAvg) + '; --c:#10b981;"><span>' + Math.round(totalAvg) + '%</span></div></div>' +
      '<div class="kpi-card"><div><div class="kpi-title">Lượt Đạt Chuẩn Target</div><div class="kpi-sub">' + passAudits + "/" + doneAll.length + ' lượt đạt</div><div class="kpi-value">' + passRate + '%</div></div><div class="kpi-ring" style="--p:' + passRate + '; --c:#d946ef;"><span>' + passRate + '%</span></div></div>';
  }
  const linesToShow = l === "" ? getMergedMasterLines() : [l];
  let h = '<div class="tableWrap"><table><tr><th>Line (Bấm xem lịch sử)</th><th style="text-align:center;">Số lượt</th><th style="text-align:center;">Điểm TB</th><th style="text-align:center;">Open List</th></tr>';
  linesToShow.forEach(function (ln, idx) {
    const d = doneAll.filter(function (x) { return x.line === ln; });
    const avg = d.length ? Number((d.reduce(function (s, x) { return s + (Number(x.scorePercent) || 0); }, 0) / d.length).toFixed(1)) + "%" : "Chưa có";
    const iss = openListData.filter(function (x) { return x.line === ln; });
    h += '<tr style="cursor:pointer;" onclick="toggleScoreLineDetail(' + idx + ')"><td><strong>▾ ' + ln + '</strong></td><td style="text-align:center;">' + d.length + '</td><td style="text-align:center; color:#10b981; font-weight:800;">' + avg + '</td><td style="text-align:center;">' + iss.filter(function (x) { return x.isOk; }).length + "/" + iss.length + " Done</td></tr>";
    const subRows = d.length ? d.map(function (a) { return '<div style="padding:5px 0; border-bottom:1px dashed rgba(148,163,184,0.3);">📅 ' + a.date + " • 👤 " + a.auditor + " • Điểm: <strong>" + a.scorePercent + "%</strong></div>"; }).join("") : "<div>Chưa có lượt chấm.</div>";
    h += '<tr id="scoreDetailRow_' + idx + '" class="hidden"><td colspan="4" style="background:rgba(148,163,184,0.1); padding:8px 14px;">' + subRows + "</td></tr>";
  });
  c.innerHTML = h + "</table></div>";
}
// =========================================================================
// [TAB CÀI ĐẶT ADMIN] Hiển thị danh mục Line, Auditor, Ngày nghỉ & Câu hỏi
// =========================================================================
function applyMasterConfigChanges() {
  refreshAutoScheduleDropdowns();
  buildFilters();
  buildOpenListFilters();
  buildDashboardFilters();
  buildTrendFilters();
  buildPendingAlertFilters();
  buildScoreFilters();
  refreshChecklistQuickSelector();
  renderChecklist();
  renderFeedbackPage();
  window.updateDashboard();
  renderSettingsPage();
  window.saveToGoogleSheet(false);
}

function renderSettingsPage() {
  const lineBox = document.getElementById("settingsLineList");
  const audBox = document.getElementById("settingsAuditorList");
  const holBox = document.getElementById("settingsHolidayList");
  const matBox = document.getElementById("settingsManagedMatrix");
  const qBox = document.getElementById("settingsQuestionList");
  if (!lineBox || !audBox || !matBox || !qBox) return;
  lineBox.innerHTML = defaultMasterLines.map(function (ln, idx) {
    return '<span class="master-tag">' + ln + '<button type="button" class="tag-del-btn" onclick="deleteMasterLine(' + idx + ')">✕</button></span>';
  }).join("");
  audBox.innerHTML = defaultMasterAuditors.map(function (aud, idx) {
    return '<span class="master-tag">' + aud + '<button type="button" class="tag-del-btn" onclick="deleteMasterAuditor(' + idx + ')">✕</button></span>';
  }).join("");
  if (holBox) {
    holBox.innerHTML = companyHolidays.length ? companyHolidays.map(function (h, idx) {
      const p = h.date.split("-");
      return '<span class="master-tag" style="border-color:#f97316;">📅 ' + p.slice(2, 3).shift() + "/" + p.slice(1, 2).shift() + "/" + p.slice(0, 1).shift() + " (" + h.name + ')<button type="button" class="tag-del-btn" onclick="deleteCompanyHoliday(' + idx + ')">✕</button></span>';
    }).join("") : '<span style="font-size:12.5px; color:#64748b;">Chưa có ngày nghỉ nào được thêm.</span>';
  }
  let matHtml = "<table><tr><th>Auditor / PIC</th><th>Email nhận nhắc nhở</th><th>Các Line phụ trách (Tích chọn)</th></tr>";
  defaultMasterAuditors.forEach(function (aud) {
    const cur = auditorManagedLines[aud] || [], em = auditorEmails[aud] || "";
    const checks = defaultMasterLines.map(function (ln) {
      return '<label class="matrix-check-lbl"><input type="checkbox" ' + (cur.includes(ln) ? "checked" : "") + ' onchange="toggleAuditorLine(\'' + aud + '\', \'' + ln + '\', this.checked)"><span>' + ln + "</span></label>";
    }).join("");
    matHtml += "<tr><td><strong>" + aud + '</strong></td><td><input type="text" value="' + em + '" placeholder="email@lear.com" onchange="updateAuditorEmail(\'' + aud + '\', this.value)"></td><td><div class="matrix-check-wrap">' + checks + "</div></td></tr>";
  });
  matBox.innerHTML = matHtml + "</table>";

  const qCnt = document.getElementById("settingsQCount");
  if (qCnt) qCnt.textContent = checklistQuestions.length;
  let qHtml = "<table><tr><th>STT</th><th>Nội dung tiêu chí kiểm tra 5S</th><th>Xóa</th></tr>";
  checklistQuestions.forEach(function (q, idx) {
    qHtml += "<tr><td>" + (idx + 1) + '</td><td><input type="text" value="' + q.replace(/"/g, "&quot;") + '" style="width:100%;" onchange="editChecklistQuestion(' + idx + ', this.value)"></td><td><button type="button" class="tag-del-btn" onclick="deleteChecklistQuestion(' + idx + ')">✕</button></td></tr>';
  });
  qBox.innerHTML = qHtml + "</table>";
}
// =========================================================================
// [THÊM / XÓA DANH MỤC] Quản lý Ngày nghỉ, Line sản xuất & Auditor
// =========================================================================
window.addCompanyHoliday = function () {
  if (!requireAdminAuth("thêm ngày nghỉ")) return;
  const sInp = document.getElementById("newHolidayStartInput");
  const eInp = document.getElementById("newHolidayEndInput");
  const nInp = document.getElementById("newHolidayNameInput");
  const sIso = sInp ? sInp.value.trim() : "";
  const eIso = (eInp && eInp.value.trim()) ? eInp.value.trim() : sIso;
  const name = (nInp && nInp.value.trim()) ? nInp.value.trim() : "Ngày nghỉ";
  if (!sIso || eIso < sIso) { alert("⚠️ Chọn khoảng ngày nghỉ hợp lệ!"); return; }
  let added = 0;
  for (let d = new Date(sIso + "T00:00:00"); d <= new Date(eIso + "T00:00:00"); d.setDate(d.getDate() + 1)) {
    const iso = formatIsoDateStr(d);
    if (!companyHolidays.some(function (h) { return h.date === iso; })) {
      companyHolidays.push({ date: iso, name: name });
      added++;
    }
  }
  companyHolidays.sort(function (a, b) { return a.date.localeCompare(b.date); });
  if (sInp) sInp.value = "";
  if (eInp) eInp.value = "";
  if (nInp) nInp.value = "";
  applyMasterConfigChanges();
  alert("✅ Đã thêm " + added + " ngày nghỉ vào danh sách loại trừ!");
};

window.deleteCompanyHoliday = function (idx) {
  if (!requireAdminAuth("xóa ngày nghỉ")) return;
  companyHolidays.splice(idx, 1);
  applyMasterConfigChanges();
};

window.addMasterLine = function () {
  if (!requireAdminAuth("thêm Line")) return;
  const inp = document.getElementById("newLineInput");
  const v = inp ? inp.value.trim() : "";
  if (v && !defaultMasterLines.includes(v)) {
    defaultMasterLines.push(v);
    inp.value = "";
    applyMasterConfigChanges();
  }
};

window.deleteMasterLine = function (idx) {
  if (!requireAdminAuth("xóa Line")) return;
  const ln = defaultMasterLines[idx];
  if (!confirm("Xóa Line '" + ln + "'?")) return;
  defaultMasterLines.splice(idx, 1);
  Object.keys(auditorManagedLines).forEach(function (a) {
    auditorManagedLines[a] = (auditorManagedLines[a] || []).filter(function (x) { return x !== ln; });
  });
  applyMasterConfigChanges();
};

window.addMasterAuditor = function () {
  if (!requireAdminAuth("thêm Auditor")) return;
  const inp = document.getElementById("newAuditorInput");
  const v = inp ? inp.value.trim() : "";
  if (v && !defaultMasterAuditors.includes(v)) {
    defaultMasterAuditors.push(v);
    auditorManagedLines[v] = [];
    inp.value = "";
    applyMasterConfigChanges();
  }
};

window.deleteMasterAuditor = function (idx) {
  if (!requireAdminAuth("xóa Auditor")) return;
  const aud = defaultMasterAuditors[idx];
  if (!confirm("Xóa Auditor '" + aud + "'?")) return;
  defaultMasterAuditors.splice(idx, 1);
  delete auditorManagedLines[aud];
  delete auditorEmails[aud];
  applyMasterConfigChanges();
};

window.toggleAuditorLine = function (aud, ln, chk) {
  if (!requireAdminAuth("sửa phân công")) return;
  if (!auditorManagedLines[aud]) auditorManagedLines[aud] = [];
  if (chk && !auditorManagedLines[aud].includes(ln)) auditorManagedLines[aud].push(ln);
  if (!chk) auditorManagedLines[aud] = auditorManagedLines[aud].filter(function (x) { return x !== ln; });
  applyMasterConfigChanges();
};
// =========================================================================
// [EMAIL NHẮC NHỞ & CÂU HỎI] Cập nhật Email, gửi nhắc ngay & sửa câu hỏi 5S
// =========================================================================
window.updateAuditorEmail = function (aud, val) {
  if (!requireAdminAuth("cập nhật Email")) return;
  auditorEmails[aud] = String(val || "").trim();
  saveLocalCache();
  window.saveToGoogleSheet(false);
};

window.saveCcManagerEmails = function (val) {
  if (!requireAdminAuth("cập nhật Email CC")) return;
  ccManagerEmails = String(val || "").trim();
  saveLocalCache();
  window.saveToGoogleSheet(false);
};

window.triggerSendReminderEmailsNow = function () {
  if (!requireAdminAuth("gửi Email nhắc nhở")) return;
  if (!confirm("Lưu dữ liệu mới nhất và gửi Email nhắc nhở ngay (CC: " + ccManagerEmails + ")?")) return;
  let iframe = document.getElementById("gs_hidden_iframe");
  if (!iframe) {
    iframe = document.createElement("iframe");
    iframe.id = "gs_hidden_iframe";
    iframe.name = "gs_hidden_iframe";
    iframe.style.display = "none";
    document.body.appendChild(iframe);
  }
  const form = document.createElement("form");
  form.method = "POST";
  form.action = GOOGLE_SHEET_API_URL;
  form.target = "gs_hidden_iframe";
  form.style.display = "none";
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "payload";
  input.value = JSON.stringify({
    scheduleData: scheduleData,
    openListData: openListData,
    feedbackData: feedbackListData,
    configData: getMasterConfigSnapshot(),
    triggerSendEmail: true
  });
  form.appendChild(input);
  document.body.appendChild(form);
  form.submit();
  setTimeout(function () {
    if (form.parentNode) form.parentNode.removeChild(form);
    alert("✅ Đã kích hoạt gửi Email nhắc nhở thành công!");
  }, 1500);
};

window.addChecklistQuestion = function () {
  if (!requireAdminAuth("thêm câu hỏi")) return;
  const inp = document.getElementById("newQuestionInput");
  const v = inp ? inp.value.trim() : "";
  if (!v) return;
  checklistQuestions.push(v);
  inp.value = "";
  applyMasterConfigChanges();
};

window.editChecklistQuestion = function (idx, val) {
  if (!requireAdminAuth("sửa câu hỏi")) return;
  if (String(val || "").trim()) {
    checklistQuestions[idx] = String(val).trim();
    applyMasterConfigChanges();
  }
};

window.deleteChecklistQuestion = function (idx) {
  if (!requireAdminAuth("xóa câu hỏi")) return;
  if (checklistQuestions.length > 1 && confirm("Xóa câu hỏi số " + (idx + 1) + "?")) {
    checklistQuestions.splice(idx, 1);
    applyMasterConfigChanges();
  }
};
// =========================================================================
// [NHẬP EXCEL] Đọc file .xlsx / .xls và đồng bộ thẳng lên Google Sheet
// =========================================================================
window.loadExcel = function () {
  if (!requireAdminAuth("nhập Lịch từ Excel")) return;
  const f = document.getElementById("excelFile").files.item(0);
  if (!f) { alert("Chọn file Excel trước!"); return; }
  function parseExcelFile() {
    const r = new FileReader();
    r.onload = function (e) {
      const wb = XLSX.read(new Uint8Array(e.target.result), { type: "array" });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames.slice().shift()]);
      let maxId = scheduleData.reduce(function (m, x) { return Math.max(m, Number(x.id) || 0); }, 0);
      rows.forEach(function (x) {
        const ds = String(x.Date || x["Ngày"] || "").trim();
        const ln = String(x.Line || "").trim();
        const au = String(x.Auditor || "").trim();
        if (!ds || !ln || !au) return;
        const norm = normalizeSheetDate(ds), iso = norm.isoDate || "2026-01-01", dObj = new Date(iso + "T00:00:00");
        scheduleData.push({
          id: ++maxId, date: norm.dateStr || ds, isoDate: iso,
          year: iso.slice(0, 4), month: iso.slice(5, 7), week: getIsoWeekInfo(dObj).weekStr,
          line: ln, auditor: au, status: "Chưa đánh giá", results: {}, failDetails: {}, passCount: 0, scorePercent: null
        });
      });
      refreshAllAfterScheduleChange();
      window.saveToGoogleSheet(true);
      alert("✅ Đã nhập dữ liệu từ Excel thành công!");
    };
    r.readAsArrayBuffer(f);
  }
  if (window.XLSX) return parseExcelFile();
  const s = document.createElement("script");
  s.src = "https://cdnjs." + "https://cloudflare.com";
  s.onload = parseExcelFile;
  document.body.appendChild(s);
};
// =========================================================================
// [THÔNG BÁO CẬP NHẬT] Kiểm tra version.json & hiện hộp thoại góc trên
// =========================================================================
(function startVersionChecker() {
  const BASE_VER = "2026.12.07.01";
  let skippedVer = "";

  function checkNow() {
    fetch("version.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (info) {
        if (!info || !info.version) return;
        const acceptedVer = localStorage.getItem("ACCEPTED_APP_VER") || BASE_VER;
        if (info.version === acceptedVer || info.version === skippedVer) return;
        if (document.getElementById("updatePromptBox")) return;

        const box = document.createElement("div");
        box.id = "updatePromptBox";
        box.style.cssText =
          "position:fixed;top:16px;right:16px;z-index:2147483647;" +
          "width:330px;max-width:calc(100vw - 32px);" +
          "background:rgba(19,9,36,0.96);color:#f8fafc;" +
          "backdrop-filter:blur(18px);border:1.5px solid #22d3ee;" +
          "border-radius:14px;padding:15px;" +
          "box-shadow:0 16px 36px rgba(0,0,0,0.55);font-size:13px;line-height:1.45;";

        const safeNotes = String(info.notes || "Cập nhật lưu ảnh thẳng Google Sheet & đồng bộ 30s")
          .replace(/\n/g, "<br>");

        box.innerHTML =
          '<div style="margin-bottom:8px;">' +
            '<strong style="color:#67e8f9;font-size:14.5px;">🚀 Có bản cập nhật mới (' + info.version + ')</strong>' +
          '</div>' +
          '<div style="background:rgba(255,255,255,0.08);border-radius:9px;' +
            'padding:8px 10px;margin-bottom:12px;font-size:12.5px;">' + safeNotes +
          '</div>' +
          '<div style="display:flex;gap:8px;justify-content:flex-end;">' +
            '<button type="button" id="btnLaterUpd" style="background:rgba(148,163,184,0.2);' +
              'color:#cbd5e1;border:1px solid rgba(148,163,184,0.35);' +
              'padding:7px 12px;border-radius:8px;cursor:pointer;">Để sau</button>' +
            '<button type="button" id="btnOkUpd" style="background:linear-gradient(135deg,#06b6d4,#c026d3);color:#fff;' +
              'border:none;padding:7px 14px;border-radius:8px;font-weight:700;' +
              'cursor:pointer;">✅ Đồng ý cập nhật</button>' +
          '</div>';
        document.body.appendChild(box);

        document.getElementById("btnOkUpd").onclick = function () {
          localStorage.setItem("ACCEPTED_APP_VER", info.version);
          window.location.reload(true);
        };
        document.getElementById("btnLaterUpd").onclick = function () {
          skippedVer = info.version;
          box.remove();
        };
      })
      .catch(function () {});
  }

  setTimeout(checkNow, 2500);
  setInterval(checkNow, 15000);
})();
// =========================================================================
// [KHỞI CHẠY & ĐỒNG BỘ 30S] Nạp dữ liệu ban đầu & cập nhật ngầm mỗi 30 giây
// =========================================================================
(function init() {
  updateAdminButtonUI();
  loadLocalCache();
  updateScheduleCreatedRangeBanner();
  syncOpenListFromSchedules();
  renderChecklist();
  renderFeedbackPage();
  renderSettingsPage();
  refreshAutoScheduleDropdowns();
  buildFilters();
  buildOpenListFilters();
  buildDashboardFilters();
  buildTrendFilters();
  buildPendingAlertFilters();
  buildScoreFilters();
  refreshChecklistQuickSelector();
  renderTable(scheduleData);
  window.applyOpenListFilters();
  window.updateDashboard();
  window.loadFromGoogleSheet(false);

  setInterval(function () {
    if (document.hidden) return;
    const chkPage = document.getElementById("checklist");
    const isOnChecklistTab = chkPage && !chkPage.classList.contains("hidden");
    const activeTag = document.activeElement ? document.activeElement.tagName : "";
    const isTyping = activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT";

    if (!isOnChecklistTab && !isTyping) {
      window.loadFromGoogleSheet(true);
    }
  }, 30000);
})();
