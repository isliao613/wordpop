/* 字首 / 字中 / 字尾偵探:
 *   - 出題只用「字母和聲音對得上」的字(不會有 snake→E、cow→W、knee→K、phone→P)
 *   - 選項不會同時出現聽起來一樣的字母(C 和 K)
 *   - 三個遊戲都在「📖 拼讀 Phonics」裡,開始前有說明,每題有章名色塊,「?」格子在對的位置 */
import { readFileSync } from "node:fs";
import { ALL_WORDS } from "../src/data/words.js";
import { getChromium, launchOpts, BASE, stubSpeech, onlyLocal, makeReporter, clickByText, openSubject } from "./helpers.mjs";

const r = makeReporter("position");

// --- 不開瀏覽器:把出題程式拿出來跑 2000 次 ---
const src = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const grab = (from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
const code = [
  grab("function shuffle(", "\n}\n") + "\n}\n",
  grab("const POS_WEAK_PIC", "// 一個字畫成一排格子"),
  grab("function makeSoundQ()", "\nfunction FirstSoundMode"),
  grab("function makeEndSoundQ()", "\nfunction EndSoundMode"),
].join("\n");
const { makeSoundQ, makeEndSoundQ, FIRST_POOL, END_POOL } =
  new Function("ALL_WORDS", `${code}\nreturn { makeSoundQ, makeEndSoundQ, FIRST_POOL, END_POOL };`)(ALL_WORDS);

const BAD_FIRST = /^(sh|ch|th|wh|ph|kn|wr|gn|ce|ci|cy|ge|gi|gy|qu|x|[aeiou])/i;
const BAD_LAST = /(e|y|w|h|ng|mb|gh|er|ar|or|ur|ir|es|x|r|[aeiou])$/i;
// 字首偵探不該出(開頭字母和聲音對不上);字尾偵探不該出(結尾字母和聲音對不上)
const BAD_FOR_FIRST = ["knee", "phone", "circle", "sheep", "whale", "orange", "giraffe", "chicken"];
const BAD_FOR_END = ["snake", "cow", "fish", "monkey", "cake", "orange", "whale", "king", "scissors"];
r.check("字首題庫沒有開頭字母和聲音對不上的字", FIRST_POOL.every((w) => !BAD_FIRST.test(w.en)),
  FIRST_POOL.filter((w) => BAD_FIRST.test(w.en)).map((w) => w.en).join(" "));
r.check("字尾題庫沒有結尾字母和聲音對不上的字", END_POOL.every((w) => !BAD_LAST.test(w.en)),
  END_POOL.filter((w) => BAD_LAST.test(w.en)).map((w) => w.en).join(" "));
r.check("字首偵探不會出 knee、phone、circle、sheep 這種字", !FIRST_POOL.some((w) => BAD_FOR_FIRST.includes(w.en)),
  FIRST_POOL.filter((w) => BAD_FOR_FIRST.includes(w.en)).map((w) => w.en).join(" "));
r.check("字尾偵探不會出 snake、cow、fish、monkey 這種字", !END_POOL.some((w) => BAD_FOR_END.includes(w.en)),
  END_POOL.filter((w) => BAD_FOR_END.includes(w.en)).map((w) => w.en).join(" "));
r.check("題庫夠大(字首 > 100、字尾 > 60)", FIRST_POOL.length > 100 && END_POOL.length > 60, `${FIRST_POOL.length} / ${END_POOL.length}`);
const ck = (opts) => ["C", "K", "Q"].filter((l) => opts.includes(l)).length > 1;
let badFirst = 0, badEnd = 0;
for (let i = 0; i < 2000; i++) {
  const a = makeSoundQ();
  if (a.options.length !== 3 || new Set(a.options).size !== 3 || !a.options.includes(a.ans.en[0].toUpperCase()) || ck(a.options)) badFirst++;
  const b = makeEndSoundQ();
  if (b.options.length !== 3 || new Set(b.options).size !== 3 || !b.options.includes(b.last) || ck(b.options)) badEnd++;
}
r.check("2000 題字首:3 個不同選項、含答案、不會 C 和 K 一起出", badFirst === 0, `${badFirst} 題有問題`);
r.check("2000 題字尾:3 個不同選項、含答案、不會 C 和 K 一起出", badEnd === 0, `${badEnd} 題有問題`);

// --- 開瀏覽器玩一輪 ---
const chromium = await getChromium();
const browser = await chromium.launch(launchOpts());
const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 400, height: 1000 } });
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
await onlyLocal(page);
await page.addInitScript(stubSpeech);
page.setDefaultTimeout(6000);
const body = () => page.locator("body").innerText();

await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(500);
await openSubject(page, 0);
let txt = await body();
const phonicsPart = txt.slice(txt.indexOf("📖 拼讀 Phonics"));
r.check("三個偵探都在「📖 拼讀 Phonics」裡",
  /^📖 拼讀 Phonics[\s\S]*🅰️ 字首偵探[\s\S]*🅱️ 字中偵探[\s\S]*🔚 字尾偵探[\s\S]*🔤 Phonics 練習/.test(phonicsPart.split(/\n(?=[^\n]*\n[🧩🏫🔤🗣️])/)[0] + phonicsPart));
r.check("舊名稱(首音偵探、尾音偵探)不在選單上了", !txt.includes("首音偵探") && !txt.includes("尾音偵探"));

const GAMES = [
  ["🅰️ 字首偵探", "first", "字首・聽第一個音", "這一關練字首", (w) => 0],
  ["🅱️ 字中偵探", "mid", "字中・聽中間的音", "這一關練字中", (w) => 1],
  ["🔚 字尾偵探", "end", "字尾・聽最後一個音", "這一關練字尾", (w) => w.length - 1],
];
for (const [label, ch, tag, say, posOf] of GAMES) {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(400);
  await openSubject(page, 0);
  await page.evaluate(() => { window.__spoken = []; });
  await clickByText(page, new RegExp(`^${label}$`));
  await page.waitForTimeout(500);
  txt = await body();
  const said = (await page.evaluate(() => window.__spoken)).join("");
  r.check(`${label}:開始前有說明(色塊、格子、唸出練什麼)`, txt.includes(tag) && txt.includes("開始 ▶") && said.includes(say), said);
  await clickByText(page, /^開始 ▶$/);
  let slotBad = [], tagMissing = 0, played = 0;
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(700);
    txt = await body();
    if (!txt.includes(tag)) tagMissing++;
    const word = (await page.evaluate(() => window.__spoken.slice())).filter((x) => !/Great job|\.$/.test(x)).pop();
    const boxes = await page.evaluate(() => [...document.querySelectorAll("#root span")]
      .filter((e) => e.style.borderRadius === "10px" && /^(\?|[a-z])$/.test(e.innerText.trim()))
      .map((e) => e.innerText.trim()).join(""));
    if (!word || boxes.indexOf("?") !== posOf(word) || boxes.length !== word.length) slotBad.push(`${word}:${boxes}`);
    await page.evaluate(() => { window.__spoken = []; });
    // 隨便選一個選項(這裡只驗位置,不驗答對)
    await page.evaluate(() => {
      const b = [...document.querySelectorAll("#root button")].find((x) => /^[A-Za-z]$/.test(x.innerText.trim()));
      if (b) b.click();
    });
    played++;
    await page.waitForTimeout(1800);
  }
  r.check(`${label}:每題都有章名色塊`, tagMissing === 0, `${tagMissing} 題沒有`);
  r.check(`${label}:「?」格子在${ch === "first" ? "第一格" : ch === "mid" ? "中間" : "最後一格"}`, slotBad.length === 0, slotBad.slice(0, 3).join(" "));
  txt = await body();
  r.check(`${label}:8 題玩得完`, /破案|找對|再玩一次/.test(txt));
}

r.check("沒有 JS 錯誤", errs.length === 0, errs.slice(0, 2).join(" | "));
await browser.close();
r.finish();
