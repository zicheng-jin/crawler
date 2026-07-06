# FIFA Ticket Crawler (Playwright, JavaScript)

CLI-based monitoring and action bot for FIFA Hospitality pages, with manual payment handoff.

## What this v1 does

- Runs from command line.
- Monitors multiple match targets from `config/targets.json`.
- Uses visible browser mode by default.
- Sends Windows desktop notifications (via `node-notifier`).
- Attempts buy/proceed clicks when a target looks available and is within your max price.
- Stops short of final payment (manual handoff remains with you).

## Safety notes

- This project does not include CAPTCHA bypass or anti-bot evasion.
- Use responsibly and in line with website terms.

## Prerequisites

1. Install Node.js 20+ (includes npm).
2. In this project root, run:

```bash
npm install
npx playwright install chromium
```

## Quick start

1. Copy env template:

```bash
copy .env.example .env
```

2. Configure targets in `config/targets.json`.

3. Save logged-in session (recommended):

```bash
npm run auth
```

4. Start bot:

```bash
npm start
```

## Target configuration

`config/targets.json` supports:

- `id`: unique target name
- `url`: match/event URL
- `quantity`: ticket quantity
- `maxPrice`: max allowed detected price
- `priority`: lower number = higher priority
- `preferredCategories`: optional list for future rule expansion
- `checkIntervalMs`: polling interval per target
- `selectors.buyButtons`: optional CSS selectors for add-to-cart/buy buttons
- `selectors.quantityInput`: optional CSS selector for quantity input/select
- `selectors.proceedButtons`: optional CSS selectors for proceed/checkout button

## Common commands

```bash
npm run check
npm run auth
npm start
```

`MAX_CONCURRENCY=0` means monitor all targets in parallel.

## Next enhancements (easy to add)

- Rule engine for category fallback and strict ranking.
- Telegram/Discord notifications.
- Improved selectors for exact FIFA page structure after you share page HTML details.