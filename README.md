# LitSearch AI · 研究文獻探索

以 201 篇研究文獻為基礎的文獻探索網站：期刊封面列表、免費 PDF 下載與閱讀、英文翻譯、比較、筆記、個人帳號、每週推薦。純靜態網頁，可放在 GitHub Pages。

## 一、放上 GitHub（公開網站）

1. 到 https://github.com/new 建立新的 repository（例如 `litsearch`），**不要**勾選 README。
2. 在這個資料夾開 PowerShell，依序執行（把 `你的帳號` 換掉）：
   ```
   git config user.name "你的名字"
   git config user.email "你在 GitHub 用的 email"
   git add -A
   git commit -m "LitSearch AI 第一版"
   git remote add origin https://github.com/你的帳號/litsearch.git
   git push -u origin main
   ```
   第一次 push 會跳出 GitHub 登入視窗。
3. 到 repository 的 **Settings → Pages**，Source 選 **GitHub Actions**。
4. 到 **Actions** 分頁等「發布網站與每週更新」跑完（約 1 分鐘），網址是 `https://你的帳號.github.io/litsearch/`。

## 二、每週推薦（自動連網更新）

- `tools/weekly-update.js` 會到 OpenAlex 找最近 60 天新發表、和本站主題（專利知識圖譜、人機協作創意、生成式 AI、AI Agent…）相關的期刊論文，挑 20 篇並翻譯中文標題，寫進 `weekly.js`。
- GitHub Actions 每週一 09:00（台灣時間）自動執行並重新發布；想馬上更新，到 Actions →「發布網站與每週更新」→ **Run workflow**。
- 本機手動更新：`node tools/weekly-update.js`
- 首頁「本週推薦」與排行榜「每週推薦」會顯示這些論文；收藏後會永久留在你的書庫，不會因為下週換榜而消失。

## 三、設定登入（Google 與 Email，免費）

還沒設定前，網站是「訪客模式」：可以選頭像和名稱，書庫只存在那台電腦。設定後才能註冊／登入、雲端同步。

1. 到 https://console.firebase.google.com 用 Google 帳號登入 →「新增專案」（Google Analytics 可以關掉）。
2. 左側 **Build → Authentication** → 開始使用 → Sign-in method，啟用 **電子郵件/密碼** 和 **Google**。
3. 同一頁的 **Settings → Authorized domains**，加入 `你的帳號.github.io`（`localhost` 預設已有）。
4. 左側 **Build → Firestore Database** → 建立資料庫（地區選 asia-east1 台灣）→ 進入 **Rules** 分頁，把 `firestore.rules` 的內容整段貼上並發布（確保每個人只能讀寫自己的書庫）。
5. 專案設定（齒輪）→ 一般 → 你的應用程式 → 點 `</>` 新增網頁應用程式 → 複製 `firebaseConfig` 那段，貼進 `firebase-config.js` 取代 `null`。
6. commit 並 push，網站就會出現「登入」「建立帳號」。

說明：`firebase-config.js` 裡的設定本來就會出現在網頁上，不是密碼，放進 GitHub 沒問題；安全靠第 4 步的規則。密碼由 Google Firebase 保管，網站本身看不到。

## 四、在自己電腦上開

```
python tools/serve.py
```
再開 http://localhost:8766 。本機版多一個功能：arXiv、MDPI 等部分免費 PDF 可一鍵存到書庫（GitHub Pages 版會改成新分頁下載再拖進來）。

## 研究工作台（v57）

- 首頁可搜尋題名、作者與 DOI，繼續閱讀或開啟最近的專案。已儲存的搜尋條件和新增計數留在本機，沒有另寄通知。
- `references.js` 提供 Crossref 與出版來源的書目快照。網站保留原始資料與舊網址，依標準化的 DOI 整理清單。匯出 BibTeX、RIS、APA 前可略過有疑問的項目。CSV 保留各筆核對狀態。
- 從搜尋結果或比較頁建立新的個人專案，選用規則擷取摘要原句。整理表可搭配會議稿複製或下載 Markdown，請先核對引用。
- 新增文獻可從純文字、RIS 或 BibTeX 讀取 DOI，每次預覽最多 30 筆。只有未在站內找到的 DOI 會送交 Crossref 查詢。

## 功能

- **今日／排行榜／分類／搜尋**：期刊封面、中文標題為主；「題名相符」只表示與參考書目的英文題名一致，作者、日期、摘要與全文仍需人工核對。
- **免費全文 PDF**：107 篇免費全文，85 篇有 PDF。Nature、Springer、Wiley 等有人機驗證，需在新分頁下載後拖進網站；付費論文從學校圖書館下載後也可拖進來。
- **書庫內閱讀**：原文頁面、中英對照、只看中文；點段落翻譯、自動翻譯、選取文字翻譯；記住讀到第幾頁。
- **匯入 PDF**：把電腦裡下載好的論文拖進書庫或專案，自動用 DOI 向 OpenAlex／CrossRef 補齊書目；找不到 DOI 的標「書目待確認」，可按「編輯書目」修正。
- **專案**：像 Zotero 一樣用專案與資料夾整理參考文獻；一鍵複製（貼到 Word 保留斜體）或下載 APA 第 7 版參考文獻 Word 檔，也能匯出 RIS、BibTeX 與文中引用。
- 研究興趣：在「我的帳號」選研究方向或自訂關鍵字（中文會自動翻成英文），影響「為你推薦」並每次上網找最近 45 天的新論文
- 閱讀外觀與護眼：主題顏色（白、米白、復古、護眼、淡藍、夜間）、字體、字級、行距；重點可加紅色底線與旁邊備註
- 外部探索可輸入中文，系統先翻成英文再查 OpenAlex（機器翻譯，請人工確認關鍵字）
- 引用句子：閱讀時框選句子按「引用」，產生 APA 直接引用（含頁碼）與中文意譯格式，一鍵複製，並自動把文獻加進專案參考文獻
- 小組共用專案：用邀請連結讓組員加入，共享文獻、資料夾、引用句子與 PDF（Firestore 分段存放，每份 ≤15 MB）；需在 Firebase 發布新版 firestore.rules
- 隱私權與授權：設定頁說明資料保存、外部服務、著作權與分享 PDF 注意事項、第三方授權；可關閉 Google 翻譯、依興趣找論文、自動分享 PDF
- 比較可用 PDF 全文：依章節抓研究目的、方法、樣本、發現、限制、未來研究與關鍵字，可翻成中文
- 中英對照／只看中文模式自動放入論文圖表截圖（依 Figure／Table 圖說定位）
- 專案寫作工具：文獻整理表（欄位自訂，可從重點／引用句子／閱讀器框選放入，匯出 Excel）
- 閱讀器進度條（讀到百分之幾）
- **PDF 劃重點**：在「中英對照／只看中文」選取英文句子，選黃、綠、粉紅螢光筆；重點會連同翻譯收進該篇的「我的閱讀」，可一鍵加進筆記，匯出 Markdown 筆記與 CSV 時一起帶出。登入後會同步。
- **為你推薦**：依你收藏、評分、筆記、閱讀狀態算出興趣，推薦還沒收藏的相近文獻並說明原因；可按「不感興趣」。計算在瀏覽器內完成。
- **安裝成 App**：可加入電腦或手機主畫面（全螢幕、有圖示）；沒有網路時，書庫、筆記、已存的 PDF 仍可使用。iPhone 用 Safari「分享 → 加入主畫面」。
- **翻譯**：預設 Google 翻譯（文字會送到 Google）；可改「瀏覽器內建」（Chrome 138 以上，不外傳）。
- **加入比較**：最多 4 篇並排比較。
- **個人帳號**：13 個固定角色頭像（含小老虎）、名稱；登入後收藏、筆記、閱讀狀態雲端同步。PDF 檔只存在各自的電腦。
- 筆記、評分、標籤；匯出 BibTeX／RIS／APA／CSV／Markdown；備份與還原；外部探索（OpenAlex、DOI 匯入）。
- 快速鍵：`Ctrl+K` 快速搜尋、`/` 跳到搜尋、`Esc` 關閉閱讀器。

## 注意

- 中文摘要沿用原資料庫（原系統以 AI 翻譯）；每週推薦的中文標題與 PDF 翻譯是機器翻譯；「重點速讀」是規則擷取。引用前請對照原文。
- 本機開和 GitHub 網址開是不同網站，訪客書庫不共用；登入同一個帳號就會同步。

## 檔案

| 檔案 | 內容 |
|---|---|
| `index.html`、`styles.css`、`app.js` | 網站本體 |
| `data.js` | 201 篇文獻資料 |
| `weekly.js` | 每週推薦（自動產生） |
| `firebase-config.js`、`firestore.rules` | 登入設定與資料庫規則 |
| `manifest.webmanifest`、`sw.js`、`icons/` | 安裝成 App 與離線功能 |
| `vendor/` | PDF 顯示元件 pdf.js 3.11（Apache-2.0） |
| `.github/workflows/pages.yml` | 自動發布與每週更新 |
| `tools/serve.py` | 本機伺服器（含 PDF 代抓） |
| `tools/weekly-update.js` | 更新每週推薦 |
| `tools/build-data.js`、`tools/find-pdfs.js` | 重建 `data.js`、更新免費 PDF 連結 |
