const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline/promises");
const { stdin, stdout } = require("node:process");
const { chromium } = require("playwright");

const { loadRuntimeConfig } = require("./config");

async function main() {
  const runtimeConfig = loadRuntimeConfig();

  const browser = await chromium.launch({
    headless: false,
    slowMo: 50
  });

  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 }
  });

  const page = await context.newPage();
  await page.goto(runtimeConfig.loginUrl, { waitUntil: "domcontentloaded", timeout: 45000 });

  console.log("----------------------------------------------");
  console.log("Manual login setup");
  console.log("1) Login in the opened browser window.");
  console.log("2) Navigate to a page where your session is valid.");
  console.log("3) Return here and press Enter to save session.");
  console.log("----------------------------------------------");

  const rl = readline.createInterface({ input: stdin, output: stdout });
  await rl.question("Press Enter after login is complete... ");
  rl.close();

  fs.mkdirSync(path.dirname(runtimeConfig.storageStatePath), { recursive: true });
  await context.storageState({ path: runtimeConfig.storageStatePath });

  console.log(`[INFO] Session saved to ${runtimeConfig.storageStatePath}`);

  await context.close();
  await browser.close();
}

main().catch((error) => {
  console.error("[FATAL] Auth setup failed:", error.message);
  process.exitCode = 1;
});