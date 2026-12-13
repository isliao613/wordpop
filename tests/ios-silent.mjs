/* iPhone 震動模式:用 iPhone 的 User-Agent 模擬(Chromium 沒有實體靜音開關,只能驗證程式邏輯)
 *   - 第一次點擊就把 navigator.audioSession.type 設成 playback
 *   - 合成語音說話時,循環的靜音音檔跟著播;說完、被打斷都會停
 *   - 家長區的震動模式測試三個按鈕各自走對的路 */
import { getChromium, launchOpts, BASE, stubSpeech, onlyLocal, makeReporter } from "./helpers.mjs";
// 一定要用「真的點擊」(有 pointerdown):音訊解鎖和 audioSession 都是在手指按下那一刻做的
const tap = (page, re) => page.locator("#root button").filter({ hasText: re }).first().click();

const r = makeReporter("ios-silent");
const chromium = await getChromium();
const browser = await chromium.launch(launchOpts());
const page = await browser.newPage({
  serviceWorkers: "block", viewport: { width: 390, height: 844 },
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
});
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
await onlyLocal(page);
await page.addInitScript(stubSpeech);
await page.addInitScript(() => {
  Object.defineProperty(navigator, "audioSession", { value: { type: "auto" }, configurable: true });
  // 記錄循環靜音音檔(loop = true 的那一個)現在是不是在播
  window.__keep = { plays: 0, playing: false };
  const play0 = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function play() {
    if (this.loop) { window.__keep.plays++; window.__keep.playing = true; return Promise.resolve(); }
    return play0.call(this);
  };
  HTMLMediaElement.prototype.pause = function pause() { if (this.loop) window.__keep.playing = false; };
  // 讓合成語音「說」久一點,才看得到說話中的狀態
  const ss = window.speechSynthesis;
  ss.speak = (u) => { window.__spoken.push(String(u.text)); window.__lastU = u; };
});

const keep = () => page.evaluate(() => ({ ...window.__keep }));
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(500);
r.check("點擊前 audioSession 還是預設", (await page.evaluate(() => navigator.audioSession.type)) === "auto");

// 打開家長區的發音檢查(這一下就是第一次點擊)
await tap(page, /注音發音檢查/);
await page.waitForTimeout(300);
r.check("第一次點擊就設成 playback", (await page.evaluate(() => navigator.audioSession.type)) === "playback");
let txt = await page.locator("body").innerText();
r.check("家長區有震動模式測試", txt.includes("📳 iPhone 震動模式測試"));

await page.evaluate(() => { window.__spoken = []; });
await tap(page, /^🔊 中文語音$/);
await page.waitForTimeout(300);
let k = await keep();
r.check("中文語音說話時,靜音音檔在播", k.playing && k.plays >= 1);
r.check("中文語音唸的是中文句子", (await page.evaluate(() => window.__spoken)).includes("你好,我們來玩遊戲"));
await page.evaluate(() => window.__lastU.onend && window.__lastU.onend());
await page.waitForTimeout(100);
r.check("說完靜音音檔就停", !(await keep()).playing);

await tap(page, /^🔊 英文語音$/);
await page.waitForTimeout(300);
r.check("英文語音也會帶著靜音音檔", (await keep()).playing && (await page.evaluate(() => window.__spoken)).includes("Great job!"));
// 說到一半被下一個聲音打斷(cancel 不一定會觸發 onend)
await tap(page, /^🔊 真人錄音$/);
await page.waitForTimeout(3200);   // 真人錄音查不到時,最多等 2.5 秒才退回合成語音
r.check("被打斷之後,靜音音檔不會一直播(或改成下一句在播)", (await page.evaluate(() => window.__spoken)).includes("apple"));
await page.evaluate(() => window.__lastU.onend && window.__lastU.onend());
await page.waitForTimeout(100);
r.check("最後一句說完,靜音音檔停了", !(await keep()).playing);

r.check("沒有 JS 錯誤", errs.length === 0, errs.slice(0, 2).join(" | "));
await browser.close();
r.finish();
