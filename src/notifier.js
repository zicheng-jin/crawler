let desktopNotifier;

try {
  desktopNotifier = require("node-notifier");
} catch (error) {
  desktopNotifier = null;
}

function notify({ title, message }) {
  const safeTitle = String(title || "Ticket Bot");
  const safeMessage = String(message || "");

  console.log(`[NOTIFY] ${safeTitle}: ${safeMessage}`);

  if (!desktopNotifier) {
    return;
  }

  desktopNotifier.notify({
    title: safeTitle,
    message: safeMessage,
    wait: false,
    timeout: 5
  });
}

module.exports = {
  notify
};