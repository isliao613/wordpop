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
r.check("11 關,每組至少 3 個不重複的字", LEVELS.length === 11 && badSets.length === 0, badSets.join(" "));
// 每一章的選項真的只差在那個位置
const commonPrefix = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i; };
const commonSuffix = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++; return i; };
const pairOk = {
  first: (a, b) => { const k = commonSuffix(a, b); return a.length - k <= 1 && b.length - k <= 1; },
  end: (a, b) => { const k = commonPrefix(a, b); return a.length - k <= 1 && b.length - k <= 1; },
  mid: (a, b) => a.length === b.length && a[0] === b[0] && a.at(-1) === b.at(-1),
};
const wrongPos = [];
for (const l of LEVELS) {
  if (!pairOk[l.ch]) continue;
  for (const set of l.sets) {
    const ws = set.map((x) => x.w);
    for (const a of ws) for (const b of ws) if (a !== b && !pairOk[l.ch](a, b)) wrongPos.push(`${l.key}:${a}/${b}`);
  }
}
r.check("字首、字中、字尾每一組都只差在那個位置", wrongPos.length === 0, wrongPos.slice(0, 6).join(" "));
const chOrder = LEVELS.map((l) => l.ch).join(",");
r.check("章節順序:字首 5 關、字中 2 關、字尾 2 關、進階 2 關",
  chOrder === "first,first,first,first,first,mid,mid,end,end,adv,adv");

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
r.check("關卡列表分成字首、字中、字尾、進階四章", /🅰️ 字首[\s\S]*短 a 家族[\s\S]*🅱️ 字中[\s\S]*五個短母音換一換[\s\S]*🔚 字尾[\s\S]*字尾換一換[\s\S]*⭐ 進階[\s\S]*魔法 e/.test(txt));

const stray = [], badQ = [], noisyPic = [], introBad = [], tagMissing = [], slotBad = [];
const CH_TAG = { first: "字首・聽第一個音", mid: "字中・聽中間的音", end: "字尾・聽最後一個音", adv: "進階・看清楚每個字母" };
const CH_SAY = { first: "這一關練字首", mid: "這一關練字中", end: "這一關練字尾", adv: "這一關是進階練習" };
let sawPic = 0, sawListen = 0, wrongShown = false, levelsDone = 0;
for (let li = 0; li < LEVELS.length; li++) {
  const level = LEVELS[li];
  const words = new Set(level.sets.flat().map((x) => x.w));
  const withPic = new Map(level.sets.flat().filter((x) => x.e).map((x) => [x.w, x.e]));
  await page.evaluate(() => { window.__spoken = []; });
  await page.evaluate((label) => {
    [...document.querySelectorAll("#root button")].find((b) => b.innerText.includes(label)).click();
  }, level.label);
  // 每一關開始前的說明:章名色塊 + 位置格子 + 唸出這一關練什麼
  await page.waitForTimeout(400);
  txt = await body();
  const tag = CH_TAG[level.ch];
  const introSaid = (await spoken()).join("");
  if (!txt.includes(tag) || !txt.includes("開始 ▶") || !introSaid.includes(CH_SAY[level.ch])) introBad.push(level.key);
  await clickByText(page, /^開始 ▶$/);
  await page.evaluate(() => { window.__spoken = []; });
  for (let qn = 0; qn < 8; qn++) {
    await page.waitForTimeout(700);
    txt = await body();
    if (!txt.includes(tag)) tagMissing.push(`${level.key}#${qn + 1}`);
    // 聽字選拼法:位置格子裡的「?」要剛好在那一章的位置
    if (txt.includes("聽聽看,是哪一個字") && level.ch !== "adv") {
      const slots = await page.evaluate(() => [...document.querySelectorAll("#root span")]
        .filter((e) => /^(\?|[a-z])$/.test(e.innerText.trim()) && e.style.borderRadius === "12px")
        .map((e) => e.innerText.trim()).join(""));
      const qpos = slots.indexOf("?");
      const okPos = level.ch === "first" ? qpos === 0 : level.ch === "end" ? qpos === slots.length - 1 : qpos > 0 && qpos < slots.length - 1;
      if (!okPos || (slots.match(/\?/g) || []).length !== 1) slotBad.push(`${level.key}#${qn + 1}:${slots}`);
    }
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
r.check("11 關都玩得完", levelsDone === 11, `完成 ${levelsDone}`);
r.check("每一關開始前都有說明(章名色塊、開始鍵,並唸出這一關練什麼)", introBad.length === 0, introBad.join(" "));
r.check("每一題都看得到這一章的色塊(字首/字中/字尾)", tagMissing.length === 0, tagMissing.slice(0, 4).join(" "));
r.check("位置格子的「?」在對的位置(字首在第一格、字中在中間、字尾在最後一格)", slotBad.length === 0, slotBad.slice(0, 4).join(" "));
r.check("兩種題型都有出", sawPic > 5 && sawListen > 5, `看字選圖 ${sawPic}、聽字選拼法 ${sawListen}`);
r.check("每題 3 個不同的選項,都是這一關的字;看字選圖的圖都對", badQ.length === 0, badQ.slice(0, 4).join(" | "));
r.check("看字選圖出題時不出聲", noisyPic.length === 0, noisyPic.join(" "));
r.check("只唸這一關的整個字,沒有單獨的字母或字母音", stray.length === 0, stray.slice(0, 5).join(" "));
r.check("答錯會說「是 ○○ 喔」", wrongShown);
txt = await body();
r.check("關卡列表記得拿到的星星", (txt.match(/⭐|👑/g) || []).length >= 12);

await page.evaluate(() => localStorage.setItem("wordpop-lang", "en"));
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(400);
await clickByText(page, /^🔤 Phonics Practice$/);
await page.waitForTimeout(400);
txt = await body();
r.check("英文介面翻好了", txt.includes("Beginning") && txt.includes("Middle") && txt.includes("End") && txt.includes("Magic e") && !/[一-鿿]/.test(txt.split("Phonics")[0] + txt.split("hear whole words")[1] || ""));

r.check("沒有 JS 錯誤", errs.length === 0, errs.slice(0, 2).join(" | "));
await browser.close();
r.finish();
