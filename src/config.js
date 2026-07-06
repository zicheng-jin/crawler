const fs = require("node:fs");
const path = require("node:path");

require("dotenv").config();

const ROOT_DIR = path.resolve(__dirname, "..");

function toBoolean(raw, fallback) {
  if (raw === undefined || raw === null || raw === "") {
    return fallback;
  }

  const normalized = String(raw).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }
  return fallback;
}

function toNumber(raw, fallback) {
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toStringArray(raw) {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((item) => String(item || "").trim())
    .filter((item) => item.length > 0);
}

function readTargetsFile(targetsFilePath) {
  if (!fs.existsSync(targetsFilePath)) {
    throw new Error(`Targets file not found: ${targetsFilePath}`);
  }

  const raw = fs.readFileSync(targetsFilePath, "utf8");
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in ${targetsFilePath}: ${error.message}`);
  }
}

function normalizeTarget(target, index, defaults) {
  const id = String(target.id || `target-${index + 1}`).trim();
  const url = String(target.url || "").trim();

  if (!url) {
    throw new Error(`Target ${id} is missing required field: url`);
  }

  const selectors = target.selectors && typeof target.selectors === "object" ? target.selectors : {};

  return {
    id,
    url,
    quantity: Math.max(1, Math.floor(toNumber(target.quantity, 1))),
    maxPrice: toNumber(target.maxPrice, defaults.defaultMaxPrice),
    priority: toNumber(target.priority, 100),
    preferredCategories: toStringArray(target.preferredCategories),
    checkIntervalMs: Math.max(2000, toNumber(target.checkIntervalMs, defaults.defaultPollIntervalMs)),
    selectors: {
      buyButtons: toStringArray(selectors.buyButtons),
      quantityInput: String(selectors.quantityInput || "").trim(),
      proceedButtons: toStringArray(selectors.proceedButtons)
    }
  };
}

function loadRuntimeConfig() {
  const targetsFilePath = path.resolve(ROOT_DIR, process.env.TARGETS_FILE || "config/targets.json");
  const fileData = readTargetsFile(targetsFilePath);

  const settings = fileData.settings && typeof fileData.settings === "object" ? fileData.settings : {};
  const rawTargets = Array.isArray(fileData.targets) ? fileData.targets : Array.isArray(fileData) ? fileData : [];

  if (rawTargets.length === 0) {
    throw new Error(`No targets found in ${targetsFilePath}`);
  }

  const defaultMaxPrice = toNumber(process.env.DEFAULT_MAX_PRICE, 2000);
  const defaultPollIntervalMs = Math.max(2000, toNumber(process.env.DEFAULT_POLL_INTERVAL_MS, 8000));

  const targets = rawTargets.map((target, index) =>
    normalizeTarget(target, index, {
      defaultMaxPrice,
      defaultPollIntervalMs
    })
  );

  const visibleBrowser = toBoolean(
    process.env.VISIBLE_BROWSER,
    toBoolean(settings.visibleBrowser, true)
  );

  const headless = toBoolean(process.env.HEADLESS, !visibleBrowser);
  const maxConcurrencyRaw = Math.floor(toNumber(process.env.MAX_CONCURRENCY, 0));
  const maxConcurrency = maxConcurrencyRaw <= 0 ? Number.POSITIVE_INFINITY : Math.max(1, maxConcurrencyRaw);

  return {
    rootDir: ROOT_DIR,
    targetsFilePath,
    storageStatePath: path.resolve(ROOT_DIR, process.env.STORAGE_STATE_PATH || "auth/storageState.json"),
    loginUrl: String(process.env.LOGIN_URL || process.env.START_URL || targets[0].url).trim(),
    dryRun: toBoolean(process.env.DRY_RUN, false),
    headless,
    continueAfterSuccess: toBoolean(
      process.env.CONTINUE_AFTER_SUCCESS,
      toBoolean(settings.continueAfterSuccess, true)
    ),
    maxConcurrency,
    targets
  };
}

module.exports = {
  loadRuntimeConfig
};