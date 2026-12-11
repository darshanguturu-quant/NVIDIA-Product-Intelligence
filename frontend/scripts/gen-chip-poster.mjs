// Captures a transparent poster of the 3D scene for the static fallback (mobile, reduced motion, no WebGL, loading state).
//   1) cd frontend && npm run dev     2) node scripts/gen-chip-poster.mjs [outPng]     3) python scripts/png_to_webp.py (or any converter)
// Needs Microsoft Edge or Chrome (playwright-core drives it; no browser download).
import { chromium } from "playwright-core";
import fs from "node:fs";
const out = process.argv[2] ?? "poster.png";
const exe = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome"].find((p) => fs.existsSync(p));
const b = await chromium.launch({ executablePath: exe, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2, colorScheme: "dark" })).newPage();
await p.goto((process.env.UI_URL ?? "http://localhost:5173") + "/?poster=0.1");
await p.waitForFunction(() => typeof window.__heroSnapshot === "function", null, { timeout: 60000 }); await p.waitForTimeout(6000);
const url = await p.evaluate(() => window.__heroSnapshot());
fs.writeFileSync(out, Buffer.from(url.split(",")[1], "base64"));
console.log("wrote", out); await b.close();
