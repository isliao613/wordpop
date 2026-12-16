# 測試

用 Playwright 把真的瀏覽器開起來,操作真的畫面。刻意不依賴 npm 套件,
Playwright 從系統路徑載入,所以 `npm ci` 不會因此變慢。

## 跑法

```bash
npm run build
npx vite preview --port 4173 &     # 一定要跑「建置後」的版本,Service Worker 只在正式版註冊
npm test                            # 全部
node tests/smoke.mjs                # 單獨跑一支
```

覆寫預設路徑(換機器時):

```bash
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs \
CHROMIUM_PATH=/path/to/chromium \
WORDPOP_URL=http://localhost:4173/wordpop/ npm test
```

## 有哪些

| 檔案 | 測什麼 |
| --- | --- |
| `smoke.mjs` | 中英 × 三個科目分頁的每一個入口都進去點,只要有 JS 錯誤就失敗。改完 `App.jsx` 必跑 |
| `backup.mjs` | 備份 → 清光資料 → 還原,星星/進度/注音錄音都要一模一樣回來 |
| `offline.mjs` | Service Worker 裝得起來、斷網照樣能玩、部署新版一次重整就換新 |
| `school.mjs` | 學校單字表:選一整直行/一整橫排/自己挑字、照順序出題、範圍會記住、跟讀版也能選範圍 |
| `schoolsay.mjs` | 學校單字跟讀:換字自動先唸、開始收音時示範音被取消、近音字算對、唸成另一個學校單字不算、家長可以按算對 |
| `flash.mjs` | 字卡:出現時不先唸、點卡片才唸、按鈕/滑動/鍵盤都能分會了和再練、只重練不熟的、學校單字會打勾、範圍會記住 |
| `phonics.mjs` | Phonics 練習:題庫每組至少 3 個字、字首/字中/字尾每一組真的只差在那個位置、每關開始前有說明、每題都有章名色塊、位置格子的「?」在對的位置、8 關都玩得完、只唸這一關的整個字、看字選圖不出聲、答錯會給正確答案、星星會記住 |
| `position.mjs` | 字首/字中/字尾偵探:題庫只有字母和聲音對得上的字、2000 題抽查選項(含答案、不會 C/K 一起出)、三個遊戲都在拼讀 Phonics 裡、開場說明、章名色塊、「?」格子位置 |
| `ios-silent.mjs` | iPhone 震動模式(用 iPhone 的 User-Agent 模擬,只能驗證程式邏輯):第一次點擊就把 audioSession 設成 playback、合成語音說話時靜音音檔跟著播、說完或被打斷會停 |
| `bopomofo.mjs` | 有家長錄音時要播錄音,而且沒有任何地方偷用合成語音唸單一注音符號 |

除了 `offline.mjs`,每個測試開頁面都要加 `serviceWorkers: "block"`:Service Worker 自己發出的請求不經過 Playwright 的網路攔截,網路通的時候它會去抓真人發音檔,測試就看不到交給語音引擎的字。

`offline.mjs` 會暫時改 `src/App.jsx` 的版號、重建、再改回來,用來模擬部署新版。
不想讓它動到檔案就設 `WORDPOP_SKIP_UPDATE_TEST=1`。
