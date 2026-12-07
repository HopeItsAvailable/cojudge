const lcStatusEl = document.getElementById("lcStatus");
const cjStatusEl = document.getElementById("cjStatus");
const solvedCounterEl = document.getElementById("solvedCounter");
const includeCodeEl = document.getElementById("includeCodeCheckbox");
const overwriteEl = document.getElementById("overwriteCheckbox");
const pullBtn = document.getElementById("pullBtn");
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
};

function setFeedback(text, kind = "info") {
  feedbackBox.textContent = text;
  feedbackBox.classList.remove("hidden", "ok", "error");
  if (kind === "ok") feedbackBox.classList.add("ok");
  if (kind === "error") feedbackBox.classList.add("error");
}

function setBusy(busy) {
  pullBtn.disabled = busy || !currentState.leetcodeSignedIn || !currentState.cojudgeReachable;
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

function renderPushList() {
  pushListEl.textContent = "";

  const queuedIds = new Set(currentState.queued.map((q) => q.id));
  const combined = [
    ...currentState.queued.map((item) => ({ ...item, isQueued: true })),
    ...currentState.workspace
      .filter((item) => !queuedIds.has(item.id))
      .slice(0, 12)
      .map((item) => ({ ...item, isQueued: false })),
  ];

  if (combined.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-msg";
    empty.textContent = currentState.cojudgeReachable
      ? "No local solutions found yet. Run 'cojudge push <id|slug>' or save a file in ~/dev/leetcode/."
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
    title.textContent = `${idPrefix}${item.slug}`;

    const sub = document.createElement("div");
    sub.className = "candidate-sub";

    const badge = document.createElement("span");
    badge.className = `pill ${item.isQueued ? "queued" : "local"}`;
    badge.textContent = item.isQueued ? "Queued" : "Workspace";

    const langSpan = document.createElement("span");
    langSpan.textContent = `${item.lang} · ${item.fileName || ""}`;

    sub.appendChild(badge);
    sub.appendChild(langSpan);
    info.appendChild(title);
    info.appendChild(sub);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn small secondary";
    btn.textContent = "Push";
    btn.disabled = !currentState.leetcodeSignedIn || !currentState.cojudgeReachable;
    btn.addEventListener("click", async () => {
      await runPush([item]);
    });

    row.appendChild(info);
    row.appendChild(btn);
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
    const lines = (response.results || []).map((r) => {
      if (!r.ok) return `✖ ${r.slug}: ${r.error}`;
      const metrics = [r.runtime, r.memory].filter(Boolean).join(" · ");
      const icon = r.accepted ? "✅" : "⚠";
      return `${icon} ${r.slug} (${r.leetcodeLang}): ${r.status}${metrics ? ` (${metrics})` : ""}`;
    });
    const allAccepted = (response.results || []).every((r) => r.accepted);
    setFeedback(lines.join("\n"), allAccepted ? "ok" : "error");
    await refreshStatus();
  } catch (err) {
    setFeedback(err instanceof Error ? err.message : String(err), "error");
    setBusy(false);
  }
}

pullBtn.addEventListener("click", async () => {
  await runPull();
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
