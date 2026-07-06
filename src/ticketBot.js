const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const { notify } = require("./notifier");

const SOLD_OUT_KEYWORDS = [
  "sold out",
  "no tickets",
  "unavailable",
  "not available",
  "currently unavailable",
  "waitlist"
];

const AVAILABLE_HINT_KEYWORDS = [
  "add to cart",
  "buy now",
  "checkout",
  "select tickets",
  "ticket type",
  "quantity",
  "proceed"
];

const DEFAULT_BUY_BUTTON_SELECTORS = [
  "button:has-text('Add to cart')",
  "button:has-text('Add to Cart')",
  "button:has-text('Buy now')",
  "button:has-text('Buy Now')",
  "button:has-text('Select')",
  "button:has-text('Continue')",
  "a:has-text('Add to cart')",
  "a:has-text('Buy now')"
];

const DEFAULT_PROCEED_BUTTON_SELECTORS = [
  "button:has-text('Checkout')",
  "button:has-text('Proceed')",
  "button:has-text('Continue')",
  "a:has-text('Checkout')",
  "a:has-text('Proceed')"
];

function log(targetId, message) {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}][${targetId}] ${message}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function includesAny(text, keywords) {
  const normalizedText = String(text || "").toLowerCase();
  return keywords.some((keyword) => normalizedText.includes(String(keyword).toLowerCase()));
}

function extractPrices(rawText) {
  const text = String(rawText || "");
  const regex = /(?:USD|US\$|\$)\s?(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi;
  const matches = [];
  let match;

  while ((match = regex.exec(text)) !== null) {
    const numeric = Number(String(match[1]).replace(/,/g, ""));
    if (Number.isFinite(numeric)) {
      matches.push(numeric);
    }
  }

  return matches;
}

function buildSnapshotSignature(snapshot) {
  return [
    snapshot.soldOut ? "sold" : "not-sold",
    snapshot.hasAvailabilityHint ? "hint" : "no-hint",
    snapshot.cheapestPrice === null ? "no-price" : String(snapshot.cheapestPrice),
    snapshot.withinBudget ? "budget-ok" : "budget-high"
  ].join("|");
}

async function readPageSnapshot(page, target) {
  await page.goto(target.url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(1200);

  const bodyText = await page
    .locator("body")
    .innerText({ timeout: 10000 })
    .catch(() => "");

  const prices = extractPrices(bodyText);
  const cheapestPrice = prices.length > 0 ? Math.min(...prices) : null;

  const soldOut = includesAny(bodyText, SOLD_OUT_KEYWORDS);
  const hasAvailabilityHint = includesAny(bodyText, AVAILABLE_HINT_KEYWORDS);
  const withinBudget = cheapestPrice === null ? true : cheapestPrice <= target.maxPrice;

  return {
    url: page.url(),
    soldOut,
    hasAvailabilityHint,
    withinBudget,
    prices,
    cheapestPrice
  };
}

async function clickFirstVisible(page, selectors) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    const count = await locator.count();

    if (count < 1) {
      continue;
    }

    const visible = await locator.isVisible().catch(() => false);
    if (!visible) {
      continue;
    }

    await locator.click({ timeout: 3000 });
    return selector;
  }

  return null;
}

async function clickByRoleIfVisible(page, role, nameRegex) {
  const locator = page.getByRole(role, { name: nameRegex }).first();
  const count = await locator.count();

  if (count < 1) {
    return false;
  }

  const visible = await locator.isVisible().catch(() => false);
  if (!visible) {
    return false;
  }

  await locator.click({ timeout: 3000 });
  return true;
}

async function setQuantityIfPossible(page, target) {
  if (target.quantity <= 1) {
    return false;
  }

  const configuredSelector = target.selectors.quantityInput;

  if (configuredSelector) {
    const locator = page.locator(configuredSelector).first();
    const count = await locator.count();
    if (count > 0) {
      const tagName = await locator.evaluate((node) => node.tagName.toLowerCase()).catch(() => "");

      if (tagName === "select") {
        await locator.selectOption(String(target.quantity));
      } else {
        await locator.fill(String(target.quantity));
      }
      return true;
    }
  }

  const fallbackSelectors = [
    "select[name*='quantity' i]",
    "select[id*='quantity' i]",
    "input[name*='quantity' i]",
    "input[id*='quantity' i]"
  ];

  for (const selector of fallbackSelectors) {
    const locator = page.locator(selector).first();
    const count = await locator.count();
    if (count < 1) {
      continue;
    }

    const visible = await locator.isVisible().catch(() => false);
    if (!visible) {
      continue;
    }

    const tagName = await locator.evaluate((node) => node.tagName.toLowerCase()).catch(() => "");

    if (tagName === "select") {
      await locator.selectOption(String(target.quantity)).catch(() => null);
    } else {
      await locator.fill(String(target.quantity)).catch(() => null);
    }
    return true;
  }

  return false;
}

async function attemptCheckoutFlow(page, target, runtimeConfig) {
  if (runtimeConfig.dryRun) {
    log(target.id, "Dry-run enabled: skipping click actions.");
    notify({
      title: `Dry run: ${target.id}`,
      message: "Availability looks promising. No clicks were made."
    });
    return { success: false, dryRun: true };
  }

  await setQuantityIfPossible(page, target).catch(() => null);

  const buySelectors = [...target.selectors.buyButtons, ...DEFAULT_BUY_BUTTON_SELECTORS];
  let clickedBuy = await clickFirstVisible(page, buySelectors);

  if (!clickedBuy) {
    const clickedButtonRole = await clickByRoleIfVisible(
      page,
      "button",
      /add to cart|buy now|select|continue/i
    );
    const clickedLinkRole =
      !clickedButtonRole &&
      (await clickByRoleIfVisible(page, "link", /add to cart|buy now|select|continue/i));

    if (clickedButtonRole || clickedLinkRole) {
      clickedBuy = "role-based click";
    }
  }

  if (!clickedBuy) {
    throw new Error("Could not find a visible buy/select control.");
  }

  await page.waitForTimeout(2500);

  const proceedSelectors = [...target.selectors.proceedButtons, ...DEFAULT_PROCEED_BUTTON_SELECTORS];
  await clickFirstVisible(page, proceedSelectors).catch(() => null);

  await page.waitForTimeout(2000);

  const currentUrl = page.url().toLowerCase();
  const bodyText = await page
    .locator("body")
    .innerText({ timeout: 5000 })
    .catch(() => "");

  const reachedCheckout =
    /checkout|payment|billing|cart/.test(currentUrl) || /checkout|payment|billing|order summary/i.test(bodyText);

  const screenshotName = `${target.id}-${Date.now()}.png`;
  const screenshotPath = path.resolve(runtimeConfig.rootDir, "artifacts", screenshotName);
  await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => null);

  notify({
    title: reachedCheckout ? `Checkout reached: ${target.id}` : `Action triggered: ${target.id}`,
    message: reachedCheckout
      ? "Manual handoff point reached. Complete payment yourself."
      : "Bot clicked buy/proceed controls; check browser for current page state."
  });

  return {
    success: reachedCheckout,
    screenshotPath
  };
}

async function runTargetLoop(page, target, runtimeConfig, stopSignal) {
  const state = {
    lastSignature: "",
    lastActionTs: 0,
    lastErrorTs: 0
  };

  log(target.id, `Loop started with ${target.checkIntervalMs} ms polling interval.`);

  while (!stopSignal.stopRequested) {
    try {
      const snapshot = await readPageSnapshot(page, target);
      const signature = buildSnapshotSignature(snapshot);

      if (signature !== state.lastSignature) {
        state.lastSignature = signature;
        const pricePart = snapshot.cheapestPrice === null ? "price unknown" : `min price $${snapshot.cheapestPrice}`;
        log(
          target.id,
          `State changed: soldOut=${snapshot.soldOut}, hint=${snapshot.hasAvailabilityHint}, budget=${snapshot.withinBudget}, ${pricePart}`
        );

        notify({
          title: `State update: ${target.id}`,
          message: `soldOut=${snapshot.soldOut}, hint=${snapshot.hasAvailabilityHint}, ${pricePart}`
        });
      }

      const candidateFound = snapshot.hasAvailabilityHint && !snapshot.soldOut && snapshot.withinBudget;

      if (candidateFound) {
        const now = Date.now();
        const actionCooldownMs = Math.max(15000, target.checkIntervalMs);

        if (now - state.lastActionTs >= actionCooldownMs) {
          state.lastActionTs = now;
          log(target.id, "Candidate detected. Attempting action flow.");

          const result = await attemptCheckoutFlow(page, target, runtimeConfig);
          if (result && result.screenshotPath) {
            log(target.id, `Screenshot saved to ${result.screenshotPath}`);
          }

          if (result.success && !runtimeConfig.continueAfterSuccess) {
            log(target.id, "Success reached and continueAfterSuccess is false. Exiting target loop.");
            return;
          }
        }
      }
    } catch (error) {
      const now = Date.now();
      if (now - state.lastErrorTs > 60000) {
        state.lastErrorTs = now;
        const message = String(error && error.message ? error.message : error);
        log(target.id, `Error: ${message}`);

        notify({
          title: `Error: ${target.id}`,
          message
        });
      }
    }

    await sleep(target.checkIntervalMs);
  }

  log(target.id, "Loop stopped by shutdown signal.");
}

async function startTicketBot(runtimeConfig) {
  fs.mkdirSync(path.resolve(runtimeConfig.rootDir, "artifacts"), { recursive: true });

  const contextOptions = {
    viewport: { width: 1366, height: 900 }
  };

  if (fs.existsSync(runtimeConfig.storageStatePath)) {
    contextOptions.storageState = runtimeConfig.storageStatePath;
    console.log(`[INFO] Using storage state: ${runtimeConfig.storageStatePath}`);
  } else {
    console.log(
      `[WARN] Storage state not found at ${runtimeConfig.storageStatePath}. You may need to run \"npm run auth\" first.`
    );
  }

  const browser = await chromium.launch({
    headless: runtimeConfig.headless,
    slowMo: runtimeConfig.headless ? 0 : 100
  });

  const context = await browser.newContext(contextOptions);
  const stopSignal = { stopRequested: false };

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    stopSignal.stopRequested = true;
    console.log("[INFO] Shutdown signal received. Closing browser...");
    await context.close().catch(() => null);
    await browser.close().catch(() => null);
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  const sortedTargets = [...runtimeConfig.targets].sort((a, b) => a.priority - b.priority);
  const concurrencyLimit =
    runtimeConfig.maxConcurrency === Number.POSITIVE_INFINITY
      ? sortedTargets.length
      : Math.max(1, runtimeConfig.maxConcurrency);
  const activeTargets = sortedTargets.slice(0, concurrencyLimit);
  const queuedTargets = sortedTargets.slice(activeTargets.length);

  if (queuedTargets.length > 0) {
    console.log(
      `[WARN] ${queuedTargets.length} targets are queued because MAX_CONCURRENCY=${runtimeConfig.maxConcurrency}. Increase MAX_CONCURRENCY to monitor all in parallel.`
    );
  }

  const pages = await Promise.all(activeTargets.map(() => context.newPage()));
  notify({
    title: "Ticket bot started",
    message: `Monitoring ${activeTargets.length} target(s). Press Ctrl+C to stop.`
  });

  const loops = activeTargets.map((target, index) => runTargetLoop(pages[index], target, runtimeConfig, stopSignal));
  await Promise.allSettled(loops);

  await shutdown();
}

module.exports = {
  startTicketBot
};