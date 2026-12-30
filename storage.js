/**
 * storage.js — 班級佈告欄 Local-First 安全狀態儲存層
 * 規範：獨立管理 localStorage，包含 schemaVersion、revision、updatedAt 驗證與損壞／受限降級處理。
 */
(function (root) {
  "use strict";

  const STORAGE_KEY = "class_bulletin_state_v1";
  const BACKUP_KEY = "class_bulletin_corrupt_backup";
  const SCHEMA_VERSION = 1;
  const MAX_READ_IDS = 200;

  let memoryFallback = null;
  let storageAvailable = null;
  let degradedToMemory = false;

  function nowIso() {
    return new Date().toISOString();
  }

  function isValidIso(value) {
    return typeof value === "string" && value.length >= 10 && Number.isFinite(Date.parse(value));
  }

  function sanitizeId(value) {
    if (typeof value !== "string") return "";
    return value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 64);
  }

  function createDefaultState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      revision: 0,
      updatedAt: nowIso(),
      theme: "light",
      fontScale: "normal",
      readIds: []
    };
  }

  function checkStorageAvailable() {
    if (storageAvailable !== null) return storageAvailable;
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        storageAvailable = false;
        return false;
      }
      const probe = "__bulletin_storage_probe__";
      window.localStorage.setItem(probe, "1");
      window.localStorage.removeItem(probe);
      storageAvailable = true;
    } catch (_err) {
      storageAvailable = false;
    }
    return storageAvailable;
  }

  function validateState(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { valid: false, reason: "本機狀態非物件格式", state: createDefaultState() };
    }
    if (raw.schemaVersion !== SCHEMA_VERSION) {
      return {
        valid: false,
        reason: "schemaVersion 不符（預期 " + SCHEMA_VERSION + "，實際 " + String(raw.schemaVersion) + "）",
        state: createDefaultState()
      };
    }
    if (!Number.isInteger(raw.revision) || raw.revision < 0) {
      return { valid: false, reason: "revision 欄位無效", state: createDefaultState() };
    }
    if (!isValidIso(raw.updatedAt)) {
      return { valid: false, reason: "updatedAt 欄位無效", state: createDefaultState() };
    }
    if (!Array.isArray(raw.readIds)) {
      return { valid: false, reason: "readIds 欄位非陣列", state: createDefaultState() };
    }

    const theme = raw.theme === "dark" ? "dark" : "light";
    const fontScale = raw.fontScale === "large" ? "large" : "normal";
    const seen = new Set();
    const readIds = [];
    for (let i = 0; i < raw.readIds.length && readIds.length < MAX_READ_IDS; i++) {
      const id = sanitizeId(raw.readIds[i]);
      if (id && !seen.has(id)) {
        seen.add(id);
        readIds.push(id);
      }
    }

    return {
      valid: true,
      reason: null,
      state: {
        schemaVersion: SCHEMA_VERSION,
        revision: raw.revision,
        updatedAt: raw.updatedAt,
        theme,
        fontScale,
        readIds
      }
    };
  }

  function backupCorruptRaw(rawString) {
    if (!checkStorageAvailable() || typeof rawString !== "string") return;
    try {
      window.localStorage.setItem(
        BACKUP_KEY,
        JSON.stringify({ backedUpAt: nowIso(), raw: rawString.slice(0, 50000) })
      );
    } catch (_err) {
      // 配額不足時略過備份
    }
  }

  function loadState() {
    if (!checkStorageAvailable() || degradedToMemory) {
      if (!memoryFallback) memoryFallback = createDefaultState();
      return {
        state: JSON.parse(JSON.stringify(memoryFallback)),
        degraded: true,
        warning: "目前無法存取瀏覽器 localStorage，閱讀偏好已降級為記憶體暫存。"
      };
    }

    let rawString = null;
    try {
      rawString = window.localStorage.getItem(STORAGE_KEY);
    } catch (_err) {
      degradedToMemory = true;
      if (!memoryFallback) memoryFallback = createDefaultState();
      return {
        state: JSON.parse(JSON.stringify(memoryFallback)),
        degraded: true,
        warning: "讀取本機閱讀狀態失敗，已降級為記憶體暫存。"
      };
    }

    if (rawString === null || rawString === "") {
      return { state: createDefaultState(), degraded: false, warning: null };
    }

    let parsed = null;
    try {
      parsed = JSON.parse(rawString);
    } catch (_err) {
      backupCorruptRaw(rawString);
      return {
        state: createDefaultState(),
        degraded: true,
        warning: "偵測到本機閱讀狀態格式損壞，已備份原始資料並重置。"
      };
    }

    const checked = validateState(parsed);
    if (!checked.valid) {
      backupCorruptRaw(rawString);
      return {
        state: checked.state,
        degraded: true,
        warning: "本機閱讀狀態版本或欄位不符（" + checked.reason + "），已安全降級重置。"
      };
    }

    return { state: checked.state, degraded: false, warning: null };
  }

  function saveState(nextPartial) {
    const current = loadState().state;
    const merged = {
      schemaVersion: SCHEMA_VERSION,
      revision: current.revision + 1,
      updatedAt: nowIso(),
      theme: nextPartial && nextPartial.theme !== undefined ? nextPartial.theme : current.theme,
      fontScale: nextPartial && nextPartial.fontScale !== undefined ? nextPartial.fontScale : current.fontScale,
      readIds: nextPartial && Array.isArray(nextPartial.readIds) ? nextPartial.readIds : current.readIds
    };
    const checked = validateState(merged);
    if (!checked.valid) {
      return { ok: false, degraded: true, state: current, warning: "狀態驗證失敗：" + checked.reason };
    }

    if (!checkStorageAvailable()) {
      degradedToMemory = true;
      memoryFallback = checked.state;
      return { ok: true, degraded: true, state: JSON.parse(JSON.stringify(checked.state)), warning: null };
    }

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(checked.state));
      degradedToMemory = false;
      memoryFallback = null;
      return { ok: true, degraded: false, state: checked.state, warning: null };
    } catch (_err) {
      degradedToMemory = true;
      memoryFallback = checked.state;
      return {
        ok: true,
        degraded: true,
        state: JSON.parse(JSON.stringify(checked.state)),
        warning: "瀏覽器儲存空間受限，本次設定僅暫存於記憶體。"
      };
    }
  }

  function toggleRead(noticeId) {
    const id = sanitizeId(noticeId);
    const state = loadState().state;
    if (!id) return { ok: false, state, warning: null };
    const exists = state.readIds.includes(id);
    const nextReadIds = exists
      ? state.readIds.filter((item) => item !== id)
      : [id].concat(state.readIds).slice(0, MAX_READ_IDS);
    return saveState({ readIds: nextReadIds });
  }

  function _resetForTest() {
    memoryFallback = null;
    storageAvailable = null;
    degradedToMemory = false;
  }

  const api = {
    STORAGE_KEY,
    BACKUP_KEY,
    SCHEMA_VERSION,
    loadState,
    saveState,
    validateState,
    toggleRead,
    _resetForTest
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.BulletinStorage = api;
})(typeof window !== "undefined" ? window : globalThis);
