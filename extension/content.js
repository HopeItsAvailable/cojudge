// Lightweight content script for LeetCode problem pages.
// Reports the active problem slug when queried by the extension popup.

function getCurrentProblemSlug() {
  const match = window.location.pathname.match(/^\/problems\/([a-z0-9-]+)(?:\/|$)/i);
  return match ? match[1].toLowerCase() : null;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "getCurrentProblem") {
    sendResponse({
      slug: getCurrentProblemSlug(),
      url: window.location.href,
    });
    return false;
  }
  return false;
});
