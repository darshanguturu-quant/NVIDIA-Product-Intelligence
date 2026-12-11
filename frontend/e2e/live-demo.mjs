// Drives the React UI through the five demo questions against the RUNNING backend + real Groq and records the results.
//   1) backend:  cd backend && uvicorn app.main:app --port 8000     (with GROQ_API_KEY in backend/.env)
//   2) frontend: cd frontend && npm run dev                          (http://localhost:5173)
//   3) cd frontend && npm run e2e:live
// Needs Microsoft Edge or Google Chrome installed (playwright-core uses it; no browser download).
// Refuses to record unless Groq is configured, the model is confirmed available and it is not a mock.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const UI = process.env.UI_URL ?? "http://localhost:5173";
const OUT = process.env.OUT ?? path.resolve("..", "docs", "live_demo_ui");
const ALLOW_MOCK = process.env.ALLOW_MOCK === "1";
const DELAY_MS = Number(process.env.DELAY_MS ?? 35000);
const QUESTIONS = [
  ["Product lookup", "Which NVIDIA Jetson module offers the highest AI performance?"],
  ["Product comparison", "Compare Jetson Orin NX 16GB and AGX Orin 64GB"],
  ["Technical filtering", "Which products operate below -20°C?"],
  ["Product recommendation", "Recommend an industrial edge AI system supporting four GMSL2 camera inputs"],
  ["Unanswerable query", "What is the price of Jetson AGX Orin 64GB?"],
];
const CANDIDATES = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
const exe = CANDIDATES.find((p) => fs.existsSync(p));
if (!exe) { console.error("No Edge/Chrome found."); process.exit(2); }

const browser = await chromium.launch({ executablePath: exe, headless: true });
const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
const status = await (await page.request.get(`${UI}/api/assistant/status`)).json();
const mock = /MOCK/i.test(status.model);
if (!status.configured || status.model_available !== true || (mock && !ALLOW_MOCK)) {
  console.error("REFUSING to record live UI results:", status.message, status);
  await browser.close(); process.exit(2);
}
fs.mkdirSync(OUT, { recursive: true });
const results = { run_at: new Date().toISOString(), ui: UI, model: status.model, mock, queries: [] };
for (const [category, q] of QUESTIONS) {
  await page.goto(UI + "/assistant");
  await page.evaluate(() => localStorage.removeItem("nvm.conversations.v1"));
  await page.reload();
  await page.waitForSelector('[aria-label="Message"]');
  const t0 = Date.now();
  await page.fill('[aria-label="Message"]', q);
  await page.keyboard.press("Enter");
  const outcome = await Promise.race([
    page.waitForSelector('[data-testid="assistant-message"]', { timeout: 120000 }).then(() => "answer"),
    page.waitForSelector('[data-testid="chat-error"]', { timeout: 120000 }).then(() => "error"),
  ]).catch(() => "timeout");
  const seconds = +((Date.now() - t0) / 1000).toFixed(2);
  const rec = { category, question: q, outcome, seconds };
  if (outcome === "answer") {
    const m = page.getByTestId("assistant-message").first();
    // the verified answer is revealed progressively; wait for the footer badge (shown when the reveal finishes)
    await m.locator("text=/Verified against catalog|Built directly from catalog values|Catalog lookup/").first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(700);
    rec.reveal_seconds = +((Date.now() - t0) / 1000 - seconds).toFixed(2);
    rec.text = await m.innerText();
    rec.citation_markers = await m.locator("[data-cite]").count();
    rec.sources = await m.locator('section[aria-label="Sources"] li').allInnerTexts();
    rec.source_links = await m.locator('section[aria-label="Sources"] a').evaluateAll((a) => a.map((x) => x.getAttribute("href")));
    rec.limitations = await m.locator('section[aria-label="Limitations"] li').allInnerTexts();
    rec.grounding_badge = (await m.locator("text=/Verified against catalog|Built directly from catalog values|Catalog lookup/").first().innerText().catch(() => null));
  } else if (outcome === "error") {
    rec.text = await page.getByTestId("chat-error").innerText();
  }
  await page.screenshot({ path: `${OUT}-${results.queries.length + 1}.png` });
  results.queries.push(rec);
  console.log(`${outcome.padEnd(8)} ${String(seconds).padStart(6)}s  ${category}`);
  await page.waitForTimeout(DELAY_MS); // stay friendly to free-tier rate limits (a real 429 was observed at 8 s gaps)
}
await browser.close();
fs.writeFileSync(`${OUT}.json`, JSON.stringify({ ...results }, null, 1));
console.log("wrote", `${OUT}.json`);
