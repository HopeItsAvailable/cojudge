import { buildLeetCodeProblemUrl, buildPopupPushList } from "./lib/sync-helpers.js";

const lcStatusEl = document.getElementById("lcStatus");
const cjStatusEl = document.getElementById("cjStatus");
const solvedCounterEl = document.getElementById("solvedCounter");
const includeCodeEl = document.getElementById("includeCodeCheckbox");
const overwriteEl = document.getElementById("overwriteCheckbox");
const pullBtn = document.getElementById("pullBtn");
const clearPushedBtn = document.getElementById("clearPushedBtn");
const pushQueuedBtn = document.getElementById("pushQueuedBtn");
const pushListEl = document.getElementById("pushList");
const feedbackBox = document.getElementById("feedbackBox");
const refreshBtn = document.getElementById("refreshBtn");
const serverUrlInput = document.getElementById("serverUrlInput");
const saveServerBtn = document.getElementById("saveServerBtn");

let currentState = {
  serverUrl: "http://localhost:5375",
  leetcodeSignedIn: false,
  cojudgeReachable: false,
  queued: [],
  workspace: [],
  pushedItems: [],
  dismissedSynced: {},
  clearableCount: 0,
};

function createLeetCodeProblemLink(slug, label, className = "candidate-link") {
  const problemUrl = buildLeetCodeProblemUrl(slug);
  if (!problemUrl) {
    return document.createTextNode(label);
  }
  const link = document.createElement("a");
  link.className = className;
  link.href = problemUrl;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.title = `Open ${slug} on LeetCode`;

  if (className === "candidate-link") {
    const textSpan = document.createElement("span");
    textSpan.className = "candidate-link-text";
    textSpan.textContent = label;
    const iconSpan = document.createElement("span");
    iconSpan.className = "external-icon";
    iconSpan.setAttribute("aria-hidden", "true");
    iconSpan.textContent = "↗";
    link.appendChild(textSpan);
    link.appendChild(iconSpan);
  } else {
    link.textContent = label;
  }
  return link;
}

function setFeedback(text, kind = "info") {
  feedbackBox.textContent = text;
  feedbackBox.classList.remove("hidden", "ok", "error");
  if (kind === "ok") feedbackBox.classList.add("ok");
  if (kind === "error") feedbackBox.classList.add("error");
}

function setPushResultsFeedback(results) {
  feedbackBox.textContent = "";
  feedbackBox.classList.remove("hidden", "ok", "error");
  const allAccepted = results.length > 0 && results.every((r) => r.accepted);
  feedbackBox.classList.add(allAccepted ? "ok" : "error");

  for (const r of results) {
    const line = document.createElement("div");
    line.className = "feedback-line";
    const slugLabel = r.slug || "unknown";
    if (!r.ok) {
      line.appendChild(document.createTextNode("✖ "));
      line.appendChild(createLeetCodeProblemLink(r.slug, slugLabel, "feedback-link"));
      line.appendChild(document.createTextNode(`: ${r.error}`));
    } else {
      const metrics = [r.runtime, r.memory].filter(Boolean).join(" · ");
      const icon = r.accepted ? "✅" : "⚠";
      line.appendChild(document.createTextNode(`${icon} `));
      line.appendChild(createLeetCodeProblemLink(r.slug, slugLabel, "feedback-link"));
      line.appendChild(
        document.createTextNode(
          ` (${r.leetcodeLang}): ${r.status}${metrics ? ` (${metrics})` : ""}`,
        ),
      );
    }
    feedbackBox.appendChild(line);
  }
}

function setBusy(busy) {
  pullBtn.disabled = busy || !currentState.leetcodeSignedIn || !currentState.cojudgeReachable;
  clearPushedBtn.disabled = busy || currentState.clearableCount === 0;
  pushQueuedBtn.disabled =
    busy ||
    !currentState.leetcodeSignedIn ||
    !currentState.cojudgeReachable ||
    currentState.queued.length === 0;
  refreshBtn.disabled = busy;
  for (const btn of pushListEl.querySelectorAll("button")) {
    btn.disabled = busy || !currentState.leetcodeSignedIn || !currentState.cojudgeReachable;
  }
}

function getBadgeInfo(listStatus) {
  switch (listStatus) {
    case "queued":
      return { className: "pill queued", label: "Queued" };
    case "pushed":
      return { className: "pill pushed", label: "Pushed" };
    case "synced":
      return { className: "pill synced", label: "Synced" };
    default:
      return { className: "pill local", label: "Workspace" };
  }
}

function renderPushList() {
  pushListEl.textContent = "";

  const { items: combined, clearableCount } = buildPopupPushList({
    queued: currentState.queued,
    workspace: currentState.workspace,
    pushedItems: currentState.pushedItems,
    dismissedSynced: currentState.dismissedSynced,
  });
  currentState.clearableCount = clearableCount;

  if (combined.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-msg";
    empty.textContent = currentState.cojudgeReachable
      ? "No pending solutions to push. Run 'cojudge push <id|slug>' or save a file in ~/dev/leetcode/."
      : "Start Cojudge (localhost:5375) to see pushable solutions.";
    pushListEl.appendChild(empty);
    return;
  }

  for (const item of combined) {
    const row = document.createElement("div");
    row.className = "candidate-row";

    const info = document.createElement("div");
    info.className = "candidate-info";

    const title = document.createElement("div");
    title.className = "candidate-title";
    const idPrefix = item.leetcodeId ? `#${item.leetcodeId} ` : "";
    title.appendChild(createLeetCodeProblemLink(item.slug, `${idPrefix}${item.slug}`));

    const sub = document.createElement("div");
    sub.className = "candidate-sub";

    const badgeInfo = getBadgeInfo(item.listStatus);
    const badge = document.createElement("span");
    badge.className = badgeInfo.className;
    badge.textContent = badgeInfo.label;

    const langSpan = document.createElement("span");
    langSpan.textContent = [item.lang, item.fileName].filter(Boolean).join(" · ");

    sub.appendChild(badge);
    sub.appendChild(langSpan);
    info.appendChild(title);
    info.appendChild(sub);

    row.appendChild(info);

    if (typeof item.code === "string" && item.code.trim()) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn small secondary";
      btn.textContent = "Push";
      btn.disabled = !currentState.leetcodeSignedIn || !currentState.cojudgeReachable;
      btn.addEventListener("click", async () => {
        await runPush([item]);
      });
      row.appendChild(btn);
    }

    pushListEl.appendChild(row);
  }
}

async function refreshStatus() {
  lcStatusEl.textContent = "Checking…";
  lcStatusEl.className = "status-badge pending";
  cjStatusEl.textContent = "Checking…";
  cjStatusEl.className = "status-badge pending";

  const response = await chrome.runtime.sendMessage({ type: "checkStatus" });
  if (!response?.ok) {
    setFeedback(response?.error || "Failed to check sync status.", "error");
    return;
  }

  currentState.serverUrl = response.serverUrl || "http://localhost:5375";
  serverUrlInput.value = currentState.serverUrl;
  currentState.pushedItems = Array.isArray(response.pushedItems) ? response.pushedItems : [];
  currentState.dismissedSynced =
    response.dismissedSynced && typeof response.dismissedSynced === "object"
      ? response.dismissedSynced
      : {};

  if (response.leetcode?.signedIn) {
    currentState.leetcodeSignedIn = true;
    lcStatusEl.textContent = response.leetcode.username || "Signed in";
    lcStatusEl.className = "status-badge ok";
  } else {
    currentState.leetcodeSignedIn = false;
    lcStatusEl.textContent = "Sign in on leetcode.com";
    lcStatusEl.className = "status-badge error";
  }

  if (response.cojudge?.reachable) {
    currentState.cojudgeReachable = true;
    currentState.queued = response.cojudge.queued || [];
    currentState.workspace = response.cojudge.workspace || [];
    cjStatusEl.textContent = "Connected";
    cjStatusEl.className = "status-badge ok";
    solvedCounterEl.textContent = `${response.cojudge.solvedCount ?? 0} solved locally`;
  } else {
    currentState.cojudgeReachable = false;
    currentState.queued = [];
    currentState.workspace = [];
    cjStatusEl.textContent = "Offline";
    cjStatusEl.className = "status-badge error";
    solvedCounterEl.textContent = "";
  }

  renderPushList();
  setBusy(false);
}

async function runPull() {
  setBusy(true);
  setFeedback("Pulling solved problems from LeetCode…");
  try {
    const response = await chrome.runtime.sendMessage({
      type: "pullFromLeetCode",
      serverUrl: currentState.serverUrl,
      includeCode: includeCodeEl.checked,
      overwrite: overwriteEl.checked,
    });
    if (!response?.ok) {
      throw new Error(response?.error || "Pull failed.");
    }
    const s = response.summary;
    const lines = [
      `Pulled ${s.solvedCount} solved checkmarks (+${s.newlySolvedCount} new, ${s.totalSolvedCount} total).`,
    ];
    if (includeCodeEl.checked) {
      lines.push(`Workspace files: ${s.writtenCount} written, ${s.skippedCount} kept local.`);
    }
    if (s.codeErrorsCount > 0) {
      lines.push(`${s.codeErrorsCount} submission(s) could not be fetched.`);
    }
    setFeedback(lines.join("\n"), "ok");
    await refreshStatus();
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : String(err), "error");
    setBusy(false);
  }
}

async function runPush(candidates) {
  setBusy(true);
  const label = candidates.length === 1 ? candidates[0].slug : `${candidates.length} queued solution(s)`;
  setFeedback(`Submitting ${label} to LeetCode…`);
  try {
    const response = await chrome.runtime.sendMessage({
      type: "pushToLeetCode",
      serverUrl: currentState.serverUrl,
      candidates,
    });
    if (!response?.ok) {
      throw new Error(response?.error || "Push failed.");
    }
    setPushResultsFeedback(response.results || []);
    await refreshStatus();
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : String(err), "error");
    setBusy(false);
  }
}

async function runClearPushed() {
  setBusy(true);
  try {
    const response = await chrome.runtime.sendMessage({
      type: "clearPushed",
      serverUrl: currentState.serverUrl,
      queued: currentState.queued,
      workspace: currentState.workspace,
    });
    if (!response?.ok) {
      throw new Error(response?.error || "Failed to clear pushed items.");
    }
    currentState.pushedItems = Array.isArray(response.pushedItems) ? response.pushedItems : [];
    currentState.dismissedSynced =
      response.dismissedSynced && typeof response.dismissedSynced === "object"
        ? response.dismissedSynced
        : {};
    renderPushList();
    setBusy(false);

    const count = Number(response.clearedCount || 0);
    setFeedback(
      count > 0
        ? `Cleared ${count} pushed/synced ${count === 1 ? "item" : "items"} from list.`
        : "No pushed or synced items to clear.",
      "ok",
    );
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : String(err), "error");
    setBusy(false);
  }
}

pullBtn.addEventListener("click", async () => {
  await runPull();
});

clearPushedBtn.addEventListener("click", async () => {
  await runClearPushed();
});

pushQueuedBtn.addEventListener("click", async () => {
  await runPush(currentState.queued);
});

refreshBtn.addEventListener("click", async () => {
  await refreshStatus();
});

saveServerBtn.addEventListener("click", async () => {
  const response = await chrome.runtime.sendMessage({
    type: "saveServerUrl",
    serverUrl: serverUrlInput.value,
  });
  if (!response?.ok) {
    setFeedback(response?.error || "Invalid server URL.", "error");
    return;
  }
  setFeedback(`Saved Cojudge server: ${response.serverUrl}`, "ok");
  await refreshStatus();
});

(async () => {
  try {
    await refreshStatus();
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : String(err), "error");
  }
})();
