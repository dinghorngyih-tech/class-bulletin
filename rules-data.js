/**
 * rules-data.js — 班級佈告欄專業解讀規則、邊界提醒邏輯與實務範例庫
 * 純前端零外部依賴，同時支援瀏覽器（window.BulletinRules）與 Node.js 測試環境。
 */
(function (root) {
  "use strict";

  const SCHEMA_VERSION = 1;
  const UPDATED_AT = "2026-12-30T01:55:00+08:00";

  const RULES = {
    urgent: {
      id: "urgent",
      label: "緊急通知",
      shortLabel: "緊急",
      priority: 1,
      autoPin: true,
      keywords: ["停課", "調課", "補考", "更改教室", "改至", "調換教室", "緊急", "停班停課"],
      description: "包含停課、調課、補考、更改教室等字眼或手動標記為緊急／置頂，系統將自動置頂並以高醒目樣式顯示。"
    },
    academic: {
      id: "academic",
      label: "課業／作業",
      shortLabel: "課業",
      priority: 2,
      autoPin: false,
      tracksDueDate: true,
      keywords: ["實驗報告", "報告", "小考", "測驗", "學習單", "作業", "滴定", "段考"],
      description: "實驗報告、小考、學習單等課業事項；附帶有效截止日期（dueDate）時自動計算倒數天數與急迫度提醒。"
    },
    admin: {
      id: "admin",
      label: "班務／行政",
      shortLabel: "班務",
      priority: 3,
      autoPin: false,
      keywords: ["獎學金", "校外教學", "回條", "同意書", "家長簽名", "班費", "補助"],
      parentSignKeywords: ["回條", "同意書", "家長簽名", "家長同意"],
      description: "獎學金、校外教學回條、同意書等常態班務；若涉及回條／同意書，系統會特別提醒留意是否標註「需家長簽名」。"
    },
    system: {
      id: "system",
      label: "防呆降級",
      shortLabel: "降級",
      priority: 4,
      fallbackCategory: "admin",
      hideCountdownOnInvalidDate: true,
      description: "缺少 category、dueDate 或日期格式錯誤（如 2026-02-30）時，安全歸入「班務／行政（admin）」且隱藏倒數天數，避免出現 NaN 天。"
    }
  };

  const BOUNDARY_ALERTS = [
    {
      id: "expired",
      label: "已截止",
      level: "expired",
      rangeText: "剩餘 < 0 小時",
      actionText: "標示「已截止」並預設折疊移至歷史區",
      collapseToHistory: true
    },
    {
      id: "dueToday",
      label: "今天截止",
      level: "critical",
      rangeText: "剩餘 0～24 小時",
      actionText: "顯示「今天截止」高急迫度醒目提醒",
      collapseToHistory: false
    },
    {
      id: "dueSoon",
      label: "剩餘 1-3 天",
      level: "warning",
      rangeText: "剩餘 1～3 天（24～72 小時）",
      actionText: "顯示「剩餘 1-3 天」提醒區間標示",
      collapseToHistory: false
    },
    {
      id: "ongoing",
      label: "進行中",
      level: "normal",
      rangeText: "剩餘 > 3 天（超過 72 小時）",
      actionText: "顯示「進行中」一般提醒樣式",
      collapseToHistory: false
    }
  ];

  const EXAMPLES = [
    {
      caseType: "standard",
      caseBadge: "標準案例",
      caseTitle: "課業作業標準流程（含正常截止日與安全連結）",
      expectedNote: "分類維持 academic（課業／作業），依 dueDate 正常計算剩餘天數，並保留合法 https:// 連結。",
      notice: {
        id: "notice-chem-titration-01",
        title: "選修化學：酸鹼滴定實驗報告繳交",
        category: "academic",
        pinned: false,
        dueDate: "2027-01-05",
        requiresParentSign: false,
        summary: "請於截止日前完成酸鹼滴定實驗數據整理、誤差分析與結論，並將報告繳交給化學小老師（實驗紀錄本請同步攜帶）。",
        link: "https://classroom.google.com/"
      }
    },
    {
      caseType: "boundary",
      caseBadge: "邊界案例",
      caseTitle: "緊急調換教室（自動置頂＋今天截止高急迫提醒）",
      expectedNote: "標題含「更改教室／改至」且標記 urgent，系統自動置頂；截止日落於 0～24 小時內觸發「今天截止」高急迫度樣式。",
      notice: {
        id: "notice-chem-room-change-02",
        title: "更改教室通知：明日第 3 節化學課改至自然科實驗室二上課",
        category: "urgent",
        pinned: true,
        dueDate: "2026-12-30",
        requiresParentSign: false,
        summary: "因原教室進行投影設備檢修，明日第 3 節化學課改至自然科實驗室二上課，請同學提早 5 分鐘攜帶實驗衣與護目鏡前往。",
        link: "https://www.edu.tw/"
      }
    },
    {
      caseType: "fallback",
      caseBadge: "例外防呆案例",
      caseTitle: "漏填分類＋無效日期 2026-02-30（安全降級不顯示 NaN）",
      expectedNote: "category 空白且 dueDate 為不存在的 2026-02-30；觸發 system 防呆降級歸入 admin、不顯示倒數天數，並保留「需家長簽名」提醒。",
      notice: {
        id: "notice-fieldtrip-consent-03",
        title: "春季校外教學同意書繳交",
        category: "",
        pinned: false,
        dueDate: "2026-02-30",
        requiresParentSign: true,
        summary: "本次校外教學需填寫同意書並請家長簽名，確切回收日期將待學務處更正後另行公告，請先帶回與家長確認行程。",
        link: ""
      }
    }
  ];

  const VALID_CATEGORIES = new Set(["urgent", "academic", "admin"]);

  function sanitizeText(value, maxLen) {
    if (typeof value !== "string") return "";
    return value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, maxLen);
  }

  /**
   * 嚴格驗證 YYYY-MM-DD 格式與實際曆法日期（可攔截 2026-02-30 等不存在日期）
   */
  function parseStrictDate(dateStr) {
    if (dateStr === null || dateStr === undefined || dateStr === "") {
      return { valid: false, empty: true, reason: "未填寫截止日期" };
    }
    if (typeof dateStr !== "string") {
      return { valid: false, empty: false, reason: "截止日期型別無效" };
    }
    const trimmed = dateStr.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return { valid: false, empty: false, reason: "日期格式非 YYYY-MM-DD（" + trimmed + "）" };
    }
    const parts = trimmed.split("-").map(Number);
    const year = parts[0];
    const month = parts[1];
    const day = parts[2];
    if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return { valid: false, empty: false, reason: "日期數值超出合理範圍（" + trimmed + "）" };
    }
    const utcCheck = new Date(Date.UTC(year, month - 1, day));
    if (
      utcCheck.getUTCFullYear() !== year ||
      utcCheck.getUTCMonth() !== month - 1 ||
      utcCheck.getUTCDate() !== day
    ) {
      return { valid: false, empty: false, reason: "無效的曆法日期（" + trimmed + "）" };
    }
    // 以截止日當天 23:59:59（UTC+8 台灣時間）為精準截止時刻
    const deadlineMs = Date.UTC(year, month - 1, day, 23 - 8, 59, 59);
    return {
      valid: true,
      empty: false,
      dateText: trimmed,
      deadlineMs,
      reason: null
    };
  }

  /**
   * 僅接受 https:// 開頭的合法網址，防範 javascript:/data:/http: 風險
   */
  function sanitizeHttpsLink(rawLink) {
    if (rawLink === null || rawLink === undefined || rawLink === "") {
      return { valid: true, url: null, ignored: false, reason: null };
    }
    if (typeof rawLink !== "string") {
      return { valid: false, url: null, ignored: true, reason: "連結型別無效，已安全略過" };
    }
    const trimmed = rawLink.trim();
    if (!trimmed) {
      return { valid: true, url: null, ignored: false, reason: null };
    }
    if (!/^https:\/\//i.test(trimmed)) {
      return { valid: false, url: null, ignored: true, reason: "連結非 https:// 開頭，已依安全規範阻擋" };
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") {
        return { valid: false, url: null, ignored: true, reason: "連結協定非 https://，已阻擋" };
      }
      return { valid: true, url: parsed.href, ignored: false, reason: null };
    } catch (_err) {
      return { valid: false, url: null, ignored: true, reason: "連結格式無法解析，已安全略過" };
    }
  }

  function findMatchedKeywords(text, keywords) {
    if (!text || !Array.isArray(keywords)) return [];
    return keywords.filter((kw) => text.includes(kw));
  }

  /**
   * 依邊界條件計算截止提醒狀態（保證不回傳 NaN）
   */
  function evaluateDueDate(rawDueDate, nowInput) {
    const parsed = parseStrictDate(rawDueDate);
    if (!parsed.valid) {
      return {
        hasValidDate: false,
        empty: parsed.empty,
        dateText: null,
        id: "none",
        label: null,
        detailText: null,
        level: "none",
        isExpired: false,
        remainingHours: null,
        remainingDays: null,
        reason: parsed.reason
      };
    }

    const nowMs = nowInput instanceof Date
      ? nowInput.getTime()
      : (typeof nowInput === "number" && Number.isFinite(nowInput) ? nowInput : Date.now());
    const diffMs = parsed.deadlineMs - nowMs;
    const remainingHours = diffMs / 3600000;

    if (!Number.isFinite(remainingHours)) {
      return {
        hasValidDate: false,
        empty: false,
        dateText: null,
        id: "none",
        label: null,
        detailText: null,
        level: "none",
        isExpired: false,
        remainingHours: null,
        remainingDays: null,
        reason: "時間計算異常，已隱藏倒數"
      };
    }

    if (remainingHours < 0) {
      const overdueDays = Math.max(1, Math.ceil(Math.abs(remainingHours) / 24));
      return {
        hasValidDate: true,
        empty: false,
        dateText: parsed.dateText,
        id: "expired",
        label: "已截止",
        detailText: "已截止（逾期約 " + overdueDays + " 天）",
        level: "expired",
        isExpired: true,
        remainingHours: Math.round(remainingHours * 10) / 10,
        remainingDays: -overdueDays,
        reason: "剩餘時間小於 0 小時，歸入已截止歷史區"
      };
    }

    if (remainingHours <= 24) {
      const hrsLeft = Math.max(1, Math.ceil(remainingHours));
      return {
        hasValidDate: true,
        empty: false,
        dateText: parsed.dateText,
        id: "dueToday",
        label: "今天截止",
        detailText: "今天截止（約剩 " + hrsLeft + " 小時）",
        level: "critical",
        isExpired: false,
        remainingHours: Math.round(remainingHours * 10) / 10,
        remainingDays: 0,
        reason: "剩餘時間介於 0～24 小時，觸發高急迫度「今天截止」提醒"
      };
    }

    const daysLeft = Math.floor(remainingHours / 24);
    if (daysLeft <= 3) {
      return {
        hasValidDate: true,
        empty: false,
        dateText: parsed.dateText,
        id: "dueSoon",
        label: "剩餘 1-3 天",
        detailText: "剩餘 " + daysLeft + " 天",
        level: "warning",
        isExpired: false,
        remainingHours: Math.round(remainingHours * 10) / 10,
        remainingDays: daysLeft,
        reason: "剩餘時間介於 1～3 天，觸發提醒區間"
      };
    }

    return {
      hasValidDate: true,
      empty: false,
      dateText: parsed.dateText,
      id: "ongoing",
      label: "進行中",
      detailText: "進行中（剩餘 " + daysLeft + " 天）",
      level: "normal",
      isExpired: false,
      remainingHours: Math.round(remainingHours * 10) / 10,
      remainingDays: daysLeft,
      reason: "剩餘時間大於 3 天，標示為進行中"
    };
  }

  /**
   * 單筆公告專業分類與防呆降級引擎（單筆異常只降級該筆，不拋出錯誤影響其他公告）
   */
  function classifyAndAnalyzeNotice(rawNotice, index, nowInput) {
    const inferenceReasons = [];
    const degradeReasons = [];
    let degraded = false;

    if (!rawNotice || typeof rawNotice !== "object" || Array.isArray(rawNotice)) {
      return {
        id: "degraded_" + (index + 1),
        title: "（異常公告紀錄 #" + (index + 1) + "）",
        category: RULES.system.fallbackCategory,
        categoryLabel: RULES.admin.label,
        pinned: false,
        dueDate: null,
        requiresParentSign: false,
        parentSignWarning: null,
        summary: "此筆公告原始格式損壞，已由系統安全降級顯示，不影響其他正常公告。",
        link: null,
        alert: evaluateDueDate(null, nowInput),
        degraded: true,
        degradeReasons: ["公告資料非有效物件格式，已套用 system 防呆降級"],
        inferenceReasons: ["套用 system 防呆規則：歸入「班務／行政」且隱藏倒數天數"]
      };
    }

    const id = sanitizeText(rawNotice.id, 64) || ("notice_auto_" + (index + 1));
    const title = sanitizeText(rawNotice.title, 120) || "未命名班級公告";
    if (!sanitizeText(rawNotice.title, 120)) {
      degraded = true;
      degradeReasons.push("缺少公告標題，已補上預設標題");
    }
    const summary = sanitizeText(rawNotice.summary, 600) || "（無詳細說明）";
    const fullText = title + " " + summary;

    const rawCat = typeof rawNotice.category === "string" ? rawNotice.category.trim().toLowerCase() : "";
    const matchedUrgent = findMatchedKeywords(fullText, RULES.urgent.keywords);
    const matchedAcademic = findMatchedKeywords(fullText, RULES.academic.keywords);
    const matchedAdmin = findMatchedKeywords(fullText, RULES.admin.keywords);
    const matchedParentSign = findMatchedKeywords(fullText, RULES.admin.parentSignKeywords);

    let category = null;
    if (matchedUrgent.length > 0 || rawCat === "urgent") {
      category = "urgent";
      if (matchedUrgent.length > 0) {
        inferenceReasons.push("命中緊急關鍵字「" + matchedUrgent.join("、") + "」→ 歸類為緊急通知並自動置頂");
      } else {
        inferenceReasons.push("公告標記為 urgent → 歸類為緊急通知並自動置頂");
      }
    } else if (VALID_CATEGORIES.has(rawCat)) {
      category = rawCat;
      inferenceReasons.push("依欄位 category=" + rawCat + " 歸類為「" + RULES[rawCat].label + "」");
      if (rawCat === "academic" && matchedAcademic.length > 0) {
        inferenceReasons.push("內容符合課業關鍵字「" + matchedAcademic.join("、") + "」");
      }
      if (rawCat === "admin" && matchedAdmin.length > 0) {
        inferenceReasons.push("內容符合班務關鍵字「" + matchedAdmin.join("、") + "」");
      }
    } else {
      category = RULES.system.fallbackCategory;
      degraded = true;
      const catReason = rawCat === ""
        ? "缺少 category 欄位 → 觸發 system 防呆降級，安全歸入「班務／行政」"
        : "未知分類「" + rawCat + "」→ 觸發 system 防呆降級，安全歸入「班務／行政」";
      degradeReasons.push(catReason);
      inferenceReasons.push(catReason);
    }

    const pinned = Boolean(rawNotice.pinned) || category === "urgent";
    if (Boolean(rawNotice.pinned) && category !== "urgent") {
      inferenceReasons.push("公告手動設為 pinned=true → 優先置頂顯示");
    }

    const alert = evaluateDueDate(rawNotice.dueDate, nowInput);
    if (!alert.hasValidDate) {
      if (!alert.empty) {
        degraded = true;
        degradeReasons.push(alert.reason + " → 觸發 system 防呆降級，不顯示倒數天數");
        inferenceReasons.push(alert.reason + " → 依防呆規則隱藏倒數天數");
      } else if (category === "academic") {
        degraded = true;
        degradeReasons.push("課業公告缺少 dueDate → 不顯示倒數天數");
        inferenceReasons.push("未提供截止日期，隱藏倒數天數");
      } else {
        inferenceReasons.push("未設定截止日期（常態性公告，不顯示倒數）");
      }
    } else {
      inferenceReasons.push("截止日 " + alert.dateText + "：" + alert.reason);
    }

    const requiresParentSign = Boolean(rawNotice.requiresParentSign);
    let parentSignWarning = null;
    if (requiresParentSign) {
      inferenceReasons.push("已標註「需家長簽名」（requiresParentSign=true），顯示簽名提醒標籤");
    } else if (category === "admin" && matchedParentSign.length > 0) {
      parentSignWarning = "內容提及「" + matchedParentSign.join("、") + "」，但未標記需家長簽名，請留意是否需補標。";
      inferenceReasons.push(parentSignWarning);
    }

    const linkResult = sanitizeHttpsLink(rawNotice.link);
    if (linkResult.ignored) {
      degraded = true;
      degradeReasons.push(linkResult.reason);
      inferenceReasons.push(linkResult.reason);
    } else if (linkResult.url) {
      inferenceReasons.push("外部連結通過 https:// 安全驗證");
    }

    return {
      id,
      title,
      category,
      categoryLabel: RULES[category].label,
      pinned,
      dueDate: alert.hasValidDate ? alert.dateText : null,
      rawDueDate: typeof rawNotice.dueDate === "string" ? rawNotice.dueDate : "",
      requiresParentSign,
      parentSignWarning,
      summary,
      link: linkResult.url,
      alert,
      degraded,
      degradeReasons,
      inferenceReasons
    };
  }

  function sortNotices(analyzedList) {
    const alertRank = { critical: 1, warning: 2, normal: 3, none: 4, expired: 5 };
    return analyzedList.slice().sort((a, b) => {
      if (a.alert.isExpired !== b.alert.isExpired) {
        return a.alert.isExpired ? 1 : -1;
      }
      if (a.pinned !== b.pinned) {
        return a.pinned ? -1 : 1;
      }
      const catDiff = (RULES[a.category].priority || 9) - (RULES[b.category].priority || 9);
      if (catDiff !== 0) return catDiff;
      const aRank = alertRank[a.alert.level] || 9;
      const bRank = alertRank[b.alert.level] || 9;
      if (aRank !== bRank) return aRank - bRank;
      if (a.alert.remainingHours !== null && b.alert.remainingHours !== null) {
        return a.alert.remainingHours - b.alert.remainingHours;
      }
      return a.id.localeCompare(b.id);
    });
  }

  /**
   * 驗證 notices.json 文件結構並對每筆公告套用規則與降級處理
   */
  function validateNoticesDocument(rawDoc, nowInput) {
    if (!rawDoc || typeof rawDoc !== "object" || Array.isArray(rawDoc)) {
      return {
        valid: false,
        reason: "notices.json 根節點必須是 JSON 物件",
        meta: null,
        notices: []
      };
    }
    if (rawDoc.schemaVersion !== SCHEMA_VERSION) {
      return {
        valid: false,
        reason: "notices.json 的 schemaVersion 不符（預期 " + SCHEMA_VERSION + "，實際 " + String(rawDoc.schemaVersion) + "）",
        meta: null,
        notices: []
      };
    }
    if (!Number.isInteger(rawDoc.revision) || rawDoc.revision < 0) {
      return {
        valid: false,
        reason: "notices.json 缺少有效的 revision 整數欄位",
        meta: null,
        notices: []
      };
    }
    if (typeof rawDoc.updatedAt !== "string" || !Number.isFinite(Date.parse(rawDoc.updatedAt))) {
      return {
        valid: false,
        reason: "notices.json 缺少有效的 updatedAt 時間格式",
        meta: null,
        notices: []
      };
    }
    if (!Array.isArray(rawDoc.notices)) {
      return {
        valid: false,
        reason: "notices.json 的 notices 欄位必須是陣列",
        meta: null,
        notices: []
      };
    }

    const analyzed = rawDoc.notices.map((item, idx) => classifyAndAnalyzeNotice(item, idx, nowInput));
    const degradedCount = analyzed.filter((n) => n.degraded).length;

    return {
      valid: true,
      reason: null,
      degradedCount,
      meta: {
        schemaVersion: rawDoc.schemaVersion,
        revision: rawDoc.revision,
        updatedAt: rawDoc.updatedAt
      },
      notices: sortNotices(analyzed)
    };
  }

  const api = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: UPDATED_AT,
    rules: RULES,
    boundaryAlerts: BOUNDARY_ALERTS,
    examples: EXAMPLES,
    parseStrictDate,
    sanitizeHttpsLink,
    evaluateDueDate,
    classifyAndAnalyzeNotice,
    sortNotices,
    validateNoticesDocument
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.BulletinRules = api;
})(typeof window !== "undefined" ? window : globalThis);
