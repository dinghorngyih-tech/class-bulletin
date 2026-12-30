/**
 * app.js — 班級佈告欄互動層
 * 安全原則：禁止使用 innerHTML / outerHTML / document.write / eval，
 * 一律使用 createElement + textContent 建構 DOM，fetch notices.json 包於 try-catch。
 */
(function () {
  "use strict";

  const rulesEngine = window.BulletinRules;
  const storage = window.BulletinStorage;

  let currentState = null;
  let liveMeta = null;
  let liveNotices = [];
  let activeFilter = "all";
  let currentMode = "live"; // "live" | "examples"

  // 安全 DOM 建構函式（封鎖 HTML 字串注入與字串型 on* 事件屬性）
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs && typeof attrs === "object") {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === null || value === undefined || value === false) continue;
        const lowerKey = key.toLowerCase();
        if (lowerKey === "innerhtml" || lowerKey === "outerhtml") continue;
        if (key === "className") {
          node.className = String(value);
        } else if (key === "text") {
          node.textContent = String(value);
        } else if (key.startsWith("on")) {
          if (typeof value === "function") {
            node.addEventListener(key.slice(2).toLowerCase(), value);
          }
        } else if (key === "dataset" && typeof value === "object") {
          for (const [dk, dv] of Object.entries(value)) {
            node.dataset[dk] = String(dv);
          }
        } else {
          node.setAttribute(key, value === true ? "" : String(value));
        }
      }
    }
    if (Array.isArray(children)) {
      for (const child of children) {
        if (child === null || child === undefined || child === false) continue;
        node.appendChild(
          typeof child === "string" || typeof child === "number"
            ? document.createTextNode(String(child))
            : child
        );
      }
    } else if (typeof children === "string" || typeof children === "number") {
      node.textContent = String(children);
    }
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function showBanner(message, tone, actionBtn) {
    const banner = document.getElementById("statusBanner");
    clearNode(banner);
    if (!message) {
      banner.className = "banner hidden";
      return;
    }
    const safeTone = tone === "error" || tone === "info" ? tone : "warn";
    banner.className = "banner banner-" + safeTone;
    banner.appendChild(el("span", { className: "banner-text", text: message }));

    const actions = el("div", { className: "banner-actions" }, [
      actionBtn || null,
      el("button", {
        type: "button",
        className: "btn btn-small btn-ghost",
        "aria-label": "關閉提示",
        text: "關閉",
        onClick: () => showBanner(null)
      })
    ]);
    banner.appendChild(actions);
  }

  function formatDisplayDateTime(isoText) {
    if (typeof isoText !== "string" || !isoText) return "未知";
    const ms = Date.parse(isoText);
    if (!Number.isFinite(ms)) return "未知";
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, "0");
    return (
      d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
      " " + pad(d.getHours()) + ":" + pad(d.getMinutes())
    );
  }

  function renderSummary(notices) {
    const strip = document.getElementById("summaryStrip");
    clearNode(strip);

    const active = notices.filter((n) => !n.alert.isExpired);
    const urgentCount = active.filter((n) => n.category === "urgent" || n.pinned).length;
    const soonCount = active.filter((n) => n.alert.id === "dueToday" || n.alert.id === "dueSoon").length;
    const parentSignCount = active.filter((n) => n.requiresParentSign).length;

    const stats = [
      { label: "進行中公告", value: active.length, cls: "" },
      { label: "置頂／緊急", value: urgentCount, cls: "stat-urgent" },
      { label: "3 天內截止", value: soonCount, cls: "stat-warn" },
      { label: "需家長簽名", value: parentSignCount, cls: "stat-sign" }
    ];

    for (const s of stats) {
      strip.appendChild(el("div", { className: "stat-box " + s.cls }, [
        el("div", { className: "stat-label", text: s.label }),
        el("div", { className: "stat-value", text: String(s.value) })
      ]));
    }
  }

  function renderRulesPanel() {
    const container = document.getElementById("rulesContent");
    const rulesMeta = document.getElementById("rulesMetaText");
    clearNode(container);

    rulesMeta.textContent =
      "規則庫 v" + rulesEngine.schemaVersion + "・更新 " + formatDisplayDateTime(rulesEngine.updatedAt);

    const ruleOrder = ["urgent", "academic", "admin", "system"];
    const rulesGrid = el("div", { className: "rules-grid" }, ruleOrder.map((key) => {
      const r = rulesEngine.rules[key];
      const kwText = Array.isArray(r.keywords) && r.keywords.length > 0
        ? "觸發關鍵字：" + r.keywords.join("、")
        : "自動防呆保護：缺分類歸入 admin，異常日期不顯示倒數";
      return el("div", { className: "rule-box" }, [
        el("h3", { text: r.label + "（" + r.id + "）" }),
        el("p", { text: r.description }),
        el("div", { className: "rule-keywords", text: kwText })
      ]);
    }));

    const boundaryTitle = el("h3", { text: "截止日期提醒邊界條件（boundaryAlerts）" });
    const boundaryGrid = el("div", { className: "boundary-list" }, rulesEngine.boundaryAlerts.map((b) =>
      el("div", { className: "boundary-item" }, [
        el("strong", { text: b.label + "｜" + b.rangeText }),
        el("span", { text: b.actionText })
      ])
    ));

    container.appendChild(rulesGrid);
    container.appendChild(boundaryTitle);
    container.appendChild(boundaryGrid);
  }

  function buildNoticeCard(notice, options) {
    const isRead = !options.isExample && currentState.readIds.includes(notice.id);
    const cardClasses = [
      "notice-card",
      "cat-" + notice.category,
      notice.alert.isExpired ? "is-expired" : "",
      isRead ? "is-read" : ""
    ].filter(Boolean).join(" ");

    const badges = [
      notice.pinned ? el("span", { className: "tag tag-pin", text: "置頂" }) : null,
      el("span", { className: "tag tag-" + notice.category, text: notice.categoryLabel }),
      notice.alert.hasValidDate
        ? el("span", {
            className: "tag tag-alert-" + notice.alert.level,
            text: notice.alert.detailText
          })
        : null,
      notice.requiresParentSign
        ? el("span", { className: "tag tag-sign", text: "需家長簽名" })
        : null,
      notice.degraded
        ? el("span", { className: "tag tag-degraded", text: "已安全降級" })
        : null
    ];

    const dueMetaText = notice.dueDate
      ? "截止日：" + notice.dueDate
      : "截止日：未設定／不顯示倒數";

    const actionNodes = [];
    if (notice.link) {
      actionNodes.push(el("a", {
        href: notice.link,
        target: "_blank",
        rel: "noopener noreferrer",
        className: "notice-link",
        text: "開啟參考連結（HTTPS）"
      }));
    }
    if (!options.isExample) {
      actionNodes.push(el("button", {
        type: "button",
        className: "btn btn-small " + (isRead ? "btn-accent" : "btn-ghost"),
        "aria-pressed": isRead ? "true" : "false",
        text: isRead ? "✓ 已閱讀" : "標記已讀",
        onClick: () => {
          const res = storage.toggleRead(notice.id);
          currentState = res.state;
          if (res.warning) showBanner(res.warning, "warn");
          renderLiveView();
        }
      }));
    }

    const inferenceDetails = el("details", { className: "inference-details", open: options.expandInference ? true : false }, [
      el("summary", { text: "查看系統推論依據（" + notice.inferenceReasons.length + " 條）" }),
      el("ul", { className: "inference-list" }, notice.inferenceReasons.map((reason) =>
        el("li", { text: reason })
      ))
    ]);

    return el("article", { className: cardClasses }, [
      el("div", { className: "notice-badges" }, badges),
      el("h3", { className: "notice-title", text: notice.title }),
      el("p", { className: "notice-summary", text: notice.summary }),
      notice.parentSignWarning
        ? el("div", { className: "notice-warn-box", text: "簽名提醒：" + notice.parentSignWarning })
        : null,
      notice.degraded && notice.degradeReasons.length > 0
        ? el("div", { className: "notice-warn-box", text: "防呆降級說明：" + notice.degradeReasons.join("；") })
        : null,
      inferenceDetails,
      el("div", { className: "notice-footer" }, [
        el("span", { text: dueMetaText }),
        el("div", { className: "notice-actions" }, actionNodes)
      ])
    ]);
  }

  function matchesFilter(notice) {
    if (activeFilter === "all") return true;
    if (activeFilter === "parentSign") return notice.requiresParentSign;
    return notice.category === activeFilter;
  }

  function renderLiveView() {
    const activeList = document.getElementById("activeNoticeList");
    const expiredSection = document.getElementById("expiredSection");
    const expiredTitle = document.getElementById("expiredSummaryTitle");
    const expiredList = document.getElementById("expiredNoticeList");
    clearNode(activeList);
    clearNode(expiredList);

    renderSummary(liveNotices);

    const filtered = liveNotices.filter(matchesFilter);
    const activeNotices = filtered.filter((n) => !n.alert.isExpired);
    const expiredNotices = filtered.filter((n) => n.alert.isExpired);

    if (activeNotices.length === 0) {
      activeList.appendChild(el("div", {
        className: "card empty-box",
        text: liveNotices.length === 0
          ? "目前沒有可顯示的公告，請檢查 notices.json 或切換至「查看實務範例」。"
          : "此篩選條件下目前沒有進行中的公告。"
      }));
    } else {
      for (const n of activeNotices) {
        activeList.appendChild(buildNoticeCard(n, { isExample: false, expandInference: false }));
      }
    }

    if (expiredNotices.length > 0) {
      expiredSection.classList.remove("hidden");
      expiredTitle.textContent = "已截止歷史公告（" + expiredNotices.length + " 則）";
      for (const n of expiredNotices) {
        expiredList.appendChild(buildNoticeCard(n, { isExample: false, expandInference: false }));
      }
    } else {
      expiredSection.classList.add("hidden");
      expiredSection.open = false;
    }
  }

  function renderExamplesView() {
    const list = document.getElementById("examplesList");
    clearNode(list);

    const now = new Date();
    rulesEngine.examples.forEach((ex, idx) => {
      const analyzed = rulesEngine.classifyAndAnalyzeNotice(ex.notice, idx, now);
      const rawJsonText = JSON.stringify(ex.notice, null, 2);

      const wrapper = el("section", { className: "card example-wrap" }, [
        el("div", { className: "example-head" }, [
          el("span", {
            className: "tag " + (ex.caseType === "boundary" ? "tag-urgent" : ex.caseType === "fallback" ? "tag-degraded" : "tag-academic"),
            text: ex.caseBadge
          }),
          el("h3", { text: ex.caseTitle })
        ]),
        el("p", { className: "example-note", text: "預期行為：" + ex.expectedNote }),
        el("details", { className: "inference-details" }, [
          el("summary", { text: "檢視原始 JSON 資料欄位" }),
          el("pre", { className: "raw-json-box", text: rawJsonText })
        ]),
        buildNoticeCard(analyzed, { isExample: true, expandInference: true })
      ]);
      list.appendChild(wrapper);
    });
  }

  function switchMode(mode) {
    currentMode = mode === "examples" ? "examples" : "live";
    const isLive = currentMode === "live";

    const liveBtn = document.getElementById("liveViewBtn");
    const examplesBtn = document.getElementById("examplesViewBtn");
    liveBtn.classList.toggle("active", isLive);
    liveBtn.setAttribute("aria-selected", isLive ? "true" : "false");
    examplesBtn.classList.toggle("active", !isLive);
    examplesBtn.setAttribute("aria-selected", isLive ? "false" : "true");

    document.getElementById("filterBar").classList.toggle("hidden", !isLive);
    document.getElementById("liveSection").classList.toggle("hidden", !isLive);
    document.getElementById("examplesSection").classList.toggle("hidden", isLive);

    if (!isLive) {
      renderExamplesView();
    }
  }

  async function loadNoticesFile() {
    const docMeta = document.getElementById("docMetaText");
    docMeta.textContent = "正在載入 notices.json…";

    try {
      const response = await window.fetch("notices.json", { cache: "no-store" });
      if (!response.ok) {
        throw new Error("伺服器回應 HTTP " + response.status);
      }
      const rawText = await response.text();
      let parsed = null;
      try {
        parsed = JSON.parse(rawText);
      } catch (_jsonErr) {
        throw new Error("notices.json 語法格式錯誤，請檢查括號、逗號與雙引號。");
      }

      const validated = rulesEngine.validateNoticesDocument(parsed, new Date());
      if (!validated.valid) {
        throw new Error(validated.reason);
      }

      liveMeta = validated.meta;
      liveNotices = validated.notices;
      docMeta.textContent =
        "公告檔 v" + liveMeta.schemaVersion + "・rev " + liveMeta.revision +
        "・更新 " + formatDisplayDateTime(liveMeta.updatedAt);

      if (validated.degradedCount > 0) {
        showBanner(
          "已載入 " + liveNotices.length + " 則公告，其中 " + validated.degradedCount + " 則因欄位異常已套用安全降級，不影響其他公告顯示。",
          "info"
        );
      } else {
        showBanner(null);
      }
      renderLiveView();
    } catch (err) {
      liveMeta = null;
      liveNotices = [];
      docMeta.textContent = "notices.json 載入失敗（已安全防護）";
      renderLiveView();
      const errMsg = err && err.message ? err.message : "無法讀取 notices.json";
      showBanner(
        "讀取 notices.json 失敗：" + errMsg + "。畫面已安全保護，不會白畫面，您可先查看內建實務範例。",
        "error",
        el("button", {
          type: "button",
          className: "btn btn-small btn-accent",
          text: "查看實務範例",
          onClick: () => switchMode("examples")
        })
      );
    }
  }

  function applyTheme(theme) {
    const isDark = theme === "dark";
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    const btn = document.getElementById("themeToggleBtn");
    btn.textContent = isDark ? "宣紙淺色" : "墨夜模式";
    btn.setAttribute("aria-pressed", isDark ? "true" : "false");
  }

  function applyFontScale(scale) {
    const isLarge = scale === "large";
    document.documentElement.setAttribute("data-font", isLarge ? "large" : "normal");
    const btn = document.getElementById("fontToggleBtn");
    btn.textContent = isLarge ? "標準字級" : "大字閱讀";
    btn.setAttribute("aria-pressed", isLarge ? "true" : "false");
  }

  function bindEvents() {
    document.getElementById("liveViewBtn").addEventListener("click", () => switchMode("live"));
    document.getElementById("examplesViewBtn").addEventListener("click", () => switchMode("examples"));
    document.getElementById("reloadBtn").addEventListener("click", () => {
      switchMode("live");
      loadNoticesFile();
    });

    const filterBtns = document.querySelectorAll("#filterBar .filter-chip");
    for (const btn of filterBtns) {
      btn.addEventListener("click", () => {
        activeFilter = btn.dataset.filter || "all";
        for (const other of filterBtns) {
          const isCurrent = other === btn;
          other.classList.toggle("active", isCurrent);
          other.setAttribute("aria-pressed", isCurrent ? "true" : "false");
        }
        renderLiveView();
      });
    }

    document.getElementById("themeToggleBtn").addEventListener("click", () => {
      const next = currentState.theme === "dark" ? "light" : "dark";
      const res = storage.saveState({ theme: next });
      currentState = res.state;
      applyTheme(currentState.theme);
      if (res.warning) showBanner(res.warning, "warn");
    });

    document.getElementById("fontToggleBtn").addEventListener("click", () => {
      const next = currentState.fontScale === "large" ? "normal" : "large";
      const res = storage.saveState({ fontScale: next });
      currentState = res.state;
      applyFontScale(currentState.fontScale);
      if (res.warning) showBanner(res.warning, "warn");
    });
  }

  function init() {
    const loaded = storage.loadState();
    currentState = loaded.state;
    applyTheme(currentState.theme);
    applyFontScale(currentState.fontScale);
    if (loaded.warning) {
      showBanner(loaded.warning, "warn");
    }
    renderRulesPanel();
    bindEvents();
    loadNoticesFile();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
