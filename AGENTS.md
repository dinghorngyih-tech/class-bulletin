# AGENTS.md — 班級佈告欄雲端代理協作與 Git 安全規則

## 1. Git 分支保護與安全邊界（強制）
- **禁止直接修改、提交（commit）、合併（merge）或推送（push）到 `main` 分支。**
- 開始任何修改前，必須先確認位於最新 `main` 分支，並建立且切換至新功能分支（例如 `feat/bulletin-knowledge-system`、`feat/<名稱>`、`fix/<名稱>`、`chore/<名稱>`）。
- 嚴禁執行 `git push --force`、`git reset --hard` 等具破壞性的 Git 指令（除非使用者明確要求）。

## 2. 靜態網頁架構與安全檢查清單（提交前必做）
- **純前端與 Local-First 原則**：採用純前端 HTML / CSS / JS，適合直接透過 GitHub Pages 部署；維持最小外部依賴，不引入不必要的外部套件或後端服務。
- **資料與狀態儲存規範**：
  - `notices.json`、`rules-data.js` 與本機狀態儲存 `storage.js` 皆須包含 `schemaVersion`、`updatedAt`（狀態檔與資料檔另含 `revision`）。
  - 讀取 `notices.json` 必須包在 `try-catch` 中，JSON 語法錯誤或載入失敗時顯示友善提示，絕不白畫面。
  - 實作嚴格欄位與日期驗證（例如 `2026-02-30` 必須識別為無效日期並安全降級，不出現 `NaN` 天）；單筆異常僅降級該筆資料，不影響其他正常公告顯示。
  - 外部連結欄位 `link` 僅接受 `https://` 開頭的合法網址。
- **前端安全防護**：
  - 嚴禁使用未跳脫的 `innerHTML`、`outerHTML`、`document.write`、`eval()`（一律使用 `textContent` 與 `createElement` 等安全 DOM API）。
  - 確認未包含任何機密資訊（API Key、Token、密碼、`.env`、憑證檔或個人隱私資料）。
- **品質與手機友善閱讀檢查**：
  - 確認網頁可正常開啟運作、無語法錯誤與 Console Error，手機版（320px–390px）無水平溢位。
  - 確認未修改或刪除與本次任務無關的檔案。

## 3. 回報格式與「OK／可以」放行暗號規則
- 完成開發與安全檢查後，**必須先停下來等待使用者審查**，並依序輸出以下 3 項內容：
  1. **目前分支與修改摘要**（確認目前分支非 `main`，列出新增／修改的檔案與功能重點）
  2. **安全檢查結果**（確認無未跳脫 `innerHTML`、`try-catch`、異常日期防呆、`https://` 連結檢查與 `storage.js` 驗證皆已實作）
  3. **完整 Diff**（附上 `git diff` 與新檔案內容供審查）
- **只有在收到使用者明確回覆放行暗號「`OK`」或「`可以`」後，才能執行 `git add`、`git commit -m "<簡短中文摘要>"` 與 `git push -u origin <當前分支>`，推送後回報結果並停止。**
- 未經使用者明確核准前，禁止執行 `git push` 或建立 PR。
