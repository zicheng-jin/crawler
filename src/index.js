const { loadRuntimeConfig } = require("./config");
const { startTicketBot } = require("./ticketBot");

async function main() {
  const runtimeConfig = loadRuntimeConfig();

  console.log("==============================================");
  console.log("FIFA Ticket Bot (Manual Payment Handoff)");
  console.log("==============================================");
  console.log(`Targets file: ${runtimeConfig.targetsFilePath}`);
  console.log(`Targets loaded: ${runtimeConfig.targets.length}`);
  console.log(`Visible browser: ${runtimeConfig.headless ? "no" : "yes"}`);
  console.log(`Dry run: ${runtimeConfig.dryRun ? "yes" : "no"}`);
  console.log(`Continue after success: ${runtimeConfig.continueAfterSuccess ? "yes" : "no"}`);
  console.log("Press Ctrl+C to stop.\n");

  await startTicketBot(runtimeConfig);
}

main().catch((error) => {
  console.error("[FATAL]", error.message);
  process.exitCode = 1;
});