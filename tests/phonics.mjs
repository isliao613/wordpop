/* Phonics 練習:每一關都玩得完;只唸整個字(從不單獨唸字母或字母音);
 * 看字選圖不出聲;每題三個選項都不一樣、看字選圖的選項都有圖;答錯會告訴她正確的字;星星會記住。 */
import { readFileSync } from "node:fs";
import { getChromium, launchOpts, BASE, stubSpeech, onlyLocal, makeReporter, clickByText } from "./helpers.mjs";

const r = makeReporter("phonics");

// --- 題庫檢查(不開瀏覽器):每組至少 3 個字、同一組不重複 ---
const src = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const dataSrc = src.slice(src.indexOf("const w_ = "), src.indexOf("// 出一關的題目"));
const LEVELS = new Function(`${dataSrc}\nreturn PHONICS_PRACTICE;`)();
const badSets = LEVELS.flatMap((l) => l.sets.filter((s) => s.length < 3 || new Set(s.map((x) => x.w)).size !== s.length)
  .map((s) => `${l.key}:${s.map((x) => x.w).join("/")}`));
r.check("8 關,每組至少 3 個不重複的字", LEVELS.length === 8 && badSets.length === 0, badSets.join(" "));

const chromium = await getChromium();
const browser = await chromium.launch(launchOpts());
const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 400, height: 1000 } });
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
await onlyLocal(page);
await page.addInitScript(stubSpeech);
page.setDefaultTimeout(6000);

const body = () => page.locator("body").innerText();
const spoken = () => page.evaluate(() => window.__spoken.slice());
const options = () => page.evaluate(() => [...document.querySelectorAll("#root button[aria-label]")]
  .map((b) => ({ w: b.getAttribute("aria-label"), t: b.innerText.trim() })));
const clickOpt = (w) => page.evaluate((x) => document.querySelector(`#root button[aria-label="${x}"]`).click(), w);

await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(500);
await clickByText(page, /^🔤 Phonics 練習$/);
await page.waitForTimeout(500);
let txt = await body();
r.check("關卡列表有 8 關", ["短母音 a", "短母音 i", "短母音 o", "短母音 u", "短母音 e", "五個短母音大混合", "sh・ch・th", "魔法 e"].every((x) => txt.includes(x)));

const stray = [], badQ = [], noisyPic = [];
let sawPic = 0, sawListen = 0, wrongShown = false, levelsDone = 0;
for (let li = 0; li < LEVELS.length; li++) {
  const level = LEVELS[li];
  const words = new Set(level.sets.flat().map((x) => x.w));
  const withPic = new Map(level.sets.flat().filter((x) => x.e).map((x) => [x.w, x.e]));
  await page.evaluate(() => { window.__spoken = []; });
  await page.evaluate((label) => {
    [...document.querySelectorAll("#root button")].find((b) => b.innerText.includes(label)).click();
  }, level.label);
  for (let qn = 0; qn < 8; qn++) {
    await page.waitForTimeout(700);
    txt = await body();
    const opts = await options();
    if (opts.length !== 3 || new Set(opts.map((o) => o.w)).size !== 3 || !opts.every((o) => words.has(o.w)))
      badQ.push(`${level.key}#${qn + 1}:${opts.map((o) => o.w).join("/")}`);
    let answer;
    if (txt.includes("自己讀讀看")) {
      sawPic++;
      if ((await spoken()).length) noisyPic.push(`${level.key}#${qn + 1}`);
      answer = opts.find((o) => txt.includes(`\n${o.w}\n`))?.w;
      if (!opts.every((o) => withPic.get(o.w) === o.t)) badQ.push(`${level.key}#${qn + 1} 圖不對`);
    } else {
      sawListen++;
      answer = (await spoken()).filter((x) => x !== "Great job!").pop();
    }
    // 第 1 關第 1 題故意答錯,看會不會告訴她正確答案
    const pickW = li === 0 && qn === 0 ? opts.find((o) => o.w !== answer).w : answer;
    await clickOpt(pickW);
    await page.waitForTimeout(400);
    if (li === 0 && qn === 0) wrongShown = (await body()).includes(`是 ${answer} 喔`);
    const s = await spoken();
    s.forEach((x) => { if (x !== "Great job!" && !words.has(x)) stray.push(`${level.key}:${x}`); });
    await page.evaluate(() => { window.__spoken = []; });
    await clickByText(page, /^(下一題|看結果) →$/);
  }
  await page.waitForTimeout(500);
  txt = await body();
  if (txt.includes("答對")) levelsDone++;
  await clickByText(page, /^回關卡$/);
  await page.waitForTimeout(300);
}
r.check("8 關都玩得完", levelsDone === 8, `完成 ${levelsDone}`);
r.check("兩種題型都有出", sawPic > 5 && sawListen > 5, `看字選圖 ${sawPic}、聽字選拼法 ${sawListen}`);
r.check("每題 3 個不同的選項,都是這一關的字;看字選圖的圖都對", badQ.length === 0, badQ.slice(0, 4).join(" | "));
r.check("看字選圖出題時不出聲", noisyPic.length === 0, noisyPic.join(" "));
r.check("只唸這一關的整個字,沒有單獨的字母或字母音", stray.length === 0, stray.slice(0, 5).join(" "));
r.check("答錯會說「是 ○○ 喔」", wrongShown);
txt = await body();
r.check("關卡列表記得拿到的星星", (txt.match(/⭐|👑/g) || []).length >= 8);

await page.evaluate(() => localStorage.setItem("wordpop-lang", "en"));
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(400);
await clickByText(page, /^🔤 Phonics Practice$/);
await page.waitForTimeout(400);
txt = await body();
r.check("英文介面翻好了", txt.includes("Short a") && txt.includes("Magic e") && !/[一-鿿]/.test(txt.split("Phonics")[0] + txt.split("hear whole words")[1] || ""));

r.check("沒有 JS 錯誤", errs.length === 0, errs.slice(0, 2).join(" | "));
await browser.close();
r.finish();
