// @ts-nocheck
import {
  DEFAULT_SERVER_URL,
  GQL_QUESTION_ID,
  GQL_SOLVED_QUESTIONS,
  GQL_SUBMISSION_DETAIL,
  GQL_SUBMISSION_LIST,
  GQL_USER_STATUS,
  LEETCODE_BASE_URL,
  buildPullPayload,
  computeClearPushedState,
  extractSolvedFromGraphql,
  extractSolvedFromRestProblems,
  formatSubmissionVerdict,
  getCandidateKey,
  mapCojudgeLangToLeetCode,
  mapLeetCodeLangToCojudge,
  normalizeServerUrl,
  pickLatestAcceptedSubmission,
} from "./lib/sync-helpers.js";

const STORAGE_KEYS = {
  SERVER_URL: "cojudgeServerUrl",
  LAST_SYNC: "lastSyncSummary",
  PUSHED_ITEMS: "pushedItems",
  DISMISSED_SYNCED: "dismissedSyncedItems",
};

const MAX_PUSHED_HISTORY = 100;

const LEETCODE_HEADER_RULE_ID = 1;
let headerRulePromise = null;

async function ensureLeetCodeHeaderRules() {
  if (!chrome?.declarativeNetRequest?.updateSessionRules) return;
  if (!headerRulePromise) {
    headerRulePromise = chrome.declarativeNetRequest
      .updateSessionRules({
        removeRuleIds: [LEETCODE_HEADER_RULE_ID],
        addRules: [
          {
            id: LEETCODE_HEADER_RULE_ID,
            priority: 1,
            action: {
              type: "modifyHeaders",
              requestHeaders: [
                { header: "Origin", operation: "set", value: LEETCODE_BASE_URL },
                { header: "Referer", operation: "set", value: `${LEETCODE_BASE_URL}/` },
              ],
            },
            condition: {
              urlFilter: "||leetcode.com/",
              tabIds: [-1],
              resourceTypes: ["xmlhttprequest", "other"],
            },
          },
        ],
      })
      .catch((err) => {
        headerRulePromise = null;
        throw err;
      });
  }
  await headerRulePromise;
}

if (chrome?.runtime?.onInstalled?.addListener) {
  chrome.runtime.onInstalled.addListener(() => {
    void ensureLeetCodeHeaderRules().catch(() => {});
  });
}

if (chrome?.runtime?.onStartup?.addListener) {
  chrome.runtime.onStartup.addListener(() => {
    void ensureLeetCodeHeaderRules().catch(() => {});
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getSavedServerUrl() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.SERVER_URL);
  try {
    return normalizeServerUrl(stored[STORAGE_KEYS.SERVER_URL] || DEFAULT_SERVER_URL);
  } catch {
    return DEFAULT_SERVER_URL;
  }
}

async function getStoredPushedItems() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.PUSHED_ITEMS);
  return Array.isArray(stored?.[STORAGE_KEYS.PUSHED_ITEMS]) ? stored[STORAGE_KEYS.PUSHED_ITEMS] : [];
}

async function getStoredDismissedSynced() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.DISMISSED_SYNCED);
  const raw = stored?.[STORAGE_KEYS.DISMISSED_SYNCED];
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

async function getCsrfToken() {
  try {
    const cookie = await chrome.cookies.get({
      url: LEETCODE_BASE_URL,
      name: "csrftoken",
    });
    return cookie?.value || "";
  } catch {
    return "";
  }
}

async function leetcodeGraphql(query, variables = {}) {
  await ensureLeetCodeHeaderRules();
  const csrfToken = await getCsrfToken();
  const headers = {
    "Content-Type": "application/json",
  };
  if (csrfToken) {
    headers["x-csrftoken"] = csrfToken;
  }

  const res = await fetch(`${LEETCODE_BASE_URL}/graphql`, {
    method: "POST",
    credentials: "include",
    headers,
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    throw new Error(`LeetCode GraphQL error (HTTP ${res.status})`);
  }
  const data = await res.json();
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    throw new Error(data.errors[0]?.message || "LeetCode GraphQL request failed.");
  }
  return data;
}

async function getLeetCodeUserStatus() {
  try {
    const res = await leetcodeGraphql(GQL_USER_STATUS);
    const status = res?.data?.userStatus;
    return {
      signedIn: Boolean(status?.isSignedIn),
      username: status?.username || null,
    };
  } catch (err) {
    return {
      signedIn: false,
      username: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function fetchAllSolvedSlugs() {
  await ensureLeetCodeHeaderRules();
  // Fast single-request path via LeetCode's authenticated problems endpoint
  try {
    const res = await fetch(`${LEETCODE_BASE_URL}/api/problems/all/`, {
      method: "GET",
      credentials: "include",
    });
    if (res.ok) {
      const payload = await res.json();
      const slugs = extractSolvedFromRestProblems(payload);
      if (slugs.length > 0 || Array.isArray(payload?.stat_status_pairs)) {
        return slugs;
      }
    }
  } catch {
    // Fall back to paginated GraphQL below
  }

  const solved = new Set();
  const limit = 100;
  let skip = 0;
  let total = Infinity;
  let guard = 0;

  while (skip < total && guard < 50) {
    guard++;
    const payload = await leetcodeGraphql(GQL_SOLVED_QUESTIONS, {
      categorySlug: "",
      limit,
      skip,
      filters: { status: "AC" },
    });
    const page = extractSolvedFromGraphql(payload);
    total = page.total;
    for (const slug of page.slugs) solved.add(slug);
    if (page.slugs.length < limit) break;
    skip += limit;
  }

  return [...solved].sort();
}

async function fetchLatestAcceptedCode(slug) {
  const listRes = await leetcodeGraphql(GQL_SUBMISSION_LIST, {
    offset: 0,
    limit: 20,
    questionSlug: slug,
  });
  const latest = pickLatestAcceptedSubmission(listRes);
  if (!latest || !Number.isFinite(latest.id)) return null;

  const detailRes = await leetcodeGraphql(GQL_SUBMISSION_DETAIL, {
    submissionId: latest.id,
  });
  const detail = detailRes?.data?.submissionDetails;
  if (!detail?.code) return null;

  return {
    slug,
    lang: mapLeetCodeLangToCojudge(detail.lang?.name || latest.lang),
    code: detail.code,
    timestamp: Number(detail.timestamp || latest.timestamp || 0),
  };
}

async function checkCojudgeServer(serverUrl) {
  try {
    const [progressRes, candidatesRes] = await Promise.all([
      fetch(`${serverUrl}/api/progress`, { cache: "no-store" }),
      fetch(`${serverUrl}/api/leetcode-sync/push-candidates`, { cache: "no-store" }),
    ]);
    if (!progressRes.ok) {
      return { reachable: false, error: `Server returned HTTP ${progressRes.status}` };
    }
    const progress = await progressRes.json();
    const candidates = candidatesRes.ok ? await candidatesRes.json() : { queued: [], workspace: [] };
    return {
      reachable: true,
      solvedCount: Array.isArray(progress?.solvedSlugs) ? progress.solvedSlugs.length : 0,
      queued: Array.isArray(candidates?.queued) ? candidates.queued : [],
      workspace: Array.isArray(candidates?.workspace) ? candidates.workspace : [],
      workspaceDir: candidates?.workspaceDir || "",
    };
  } catch (err) {
    return {
      reachable: false,
      error: err instanceof Error ? err.message : "Could not connect to Cojudge server.",
    };
  }
}

async function handleCheckStatus(message) {
  const serverUrl = message?.serverUrl
    ? normalizeServerUrl(message.serverUrl)
    : await getSavedServerUrl();
  const [leetcode, cojudge, storedLastSync, pushedItems, dismissedSynced] = await Promise.all([
    getLeetCodeUserStatus(),
    checkCojudgeServer(serverUrl),
    chrome.storage.local.get(STORAGE_KEYS.LAST_SYNC),
    getStoredPushedItems(),
    getStoredDismissedSynced(),
  ]);
  return {
    ok: true,
    serverUrl,
    leetcode,
    cojudge,
    lastSync: storedLastSync[STORAGE_KEYS.LAST_SYNC] || null,
    pushedItems,
    dismissedSynced,
  };
}

async function handlePull(message) {
  const serverUrl = normalizeServerUrl(message?.serverUrl || (await getSavedServerUrl()));
  const includeCode = message?.includeCode !== false;
  const overwrite = message?.overwrite === true;
  const maxCodePull = Number.isInteger(message?.maxCodePull) && message.maxCodePull > 0
    ? message.maxCodePull
    : 25;

  const user = await getLeetCodeUserStatus();
  if (!user.signedIn) {
    throw new Error("Not signed in to leetcode.com. Open leetcode.com and sign in first.");
  }

  const solvedSlugs = await fetchAllSolvedSlugs();
  const solutions = [];
  const codeErrors = [];

  if (includeCode && solvedSlugs.length > 0) {
    let existingSlugs = new Set();
    if (!overwrite) {
      const serverCheck = await checkCojudgeServer(serverUrl);
      if (serverCheck.reachable && Array.isArray(serverCheck.workspace)) {
        existingSlugs = new Set(serverCheck.workspace.map((w) => w.slug));
      }
    }

    const slugsToFetch = overwrite
      ? solvedSlugs.slice(0, maxCodePull)
      : solvedSlugs.filter((s) => !existingSlugs.has(s)).slice(0, maxCodePull);

    for (const slug of slugsToFetch) {
      try {
        const sol = await fetchLatestAcceptedCode(slug);
        if (sol) solutions.push(sol);
      } catch (err) {
        codeErrors.push({ slug, error: err instanceof Error ? err.message : String(err) });
      }
      await sleep(150);
    }
  }

  const payload = buildPullPayload(solvedSlugs, solutions, { overwrite });
  const pullRes = await fetch(`${serverUrl}/api/leetcode-sync/pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const pullData = await pullRes.json().catch(() => ({}));
  if (!pullRes.ok || !pullData.ok) {
    throw new Error(pullData?.error || `Cojudge pull endpoint failed (HTTP ${pullRes.status})`);
  }

  const summary = {
    type: "pull",
    at: new Date().toISOString(),
    username: user.username,
    solvedCount: solvedSlugs.length,
    newlySolvedCount: pullData.newlySolvedCount ?? 0,
    totalSolvedCount: pullData.totalSolvedCount ?? solvedSlugs.length,
    writtenCount: Array.isArray(pullData.written) ? pullData.written.length : 0,
    skippedCount: Array.isArray(pullData.skipped) ? pullData.skipped.length : 0,
    codeErrorsCount: codeErrors.length,
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.LAST_SYNC]: summary });

  return { ok: true, summary, pullData, codeErrors };
}

async function submitSingleCandidate(candidate, serverUrl) {
  const slug = String(candidate?.slug || "").trim().toLowerCase();
  const code = String(candidate?.code || "");
  if (!slug || !code.trim()) {
    throw new Error(`Invalid push candidate for '${slug || "unknown"}'.`);
  }

  const qRes = await leetcodeGraphql(GQL_QUESTION_ID, { titleSlug: slug });
  const questionId = qRes?.data?.question?.questionId;
  if (!questionId) {
    throw new Error(`Could not resolve LeetCode questionId for '${slug}'.`);
  }

  await ensureLeetCodeHeaderRules();
  const csrfToken = await getCsrfToken();
  const leetcodeLang = mapCojudgeLangToLeetCode(candidate.leetcodeLang || candidate.lang);
  const submitRes = await fetch(`${LEETCODE_BASE_URL}/problems/${slug}/submit/`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(csrfToken ? { "x-csrftoken": csrfToken } : {}),
    },
    body: JSON.stringify({
      lang: leetcodeLang,
      question_id: String(questionId),
      typed_code: code,
    }),
  });

  const submitData = await submitRes.json().catch(() => ({}));
  if (!submitRes.ok || !submitData?.submission_id) {
    throw new Error(submitData?.error || `LeetCode submit failed (HTTP ${submitRes.status})`);
  }

  const submissionId = submitData.submission_id;
  let verdict = {
    done: false,
    accepted: false,
    status: "Pending",
    runtime: null,
    memory: null,
  };

  for (let attempt = 0; attempt < 25; attempt++) {
    await sleep(1000);
    const checkRes = await fetch(
      `${LEETCODE_BASE_URL}/submissions/detail/${submissionId}/check/`,
      {
        method: "GET",
        credentials: "include",
      },
    );
    if (!checkRes.ok) continue;
    const checkData = await checkRes.json().catch(() => ({}));
    verdict = formatSubmissionVerdict(checkData);
    if (verdict.done) break;
  }

  if (verdict.done) {
    try {
      await fetch(`${serverUrl}/api/leetcode-sync/push-queue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "complete",
          id: candidate.id,
          slug,
          lang: candidate.lang,
          submissionId,
          verdict: verdict.status,
        }),
      });
    } catch {
      // Non-fatal if server queue update fails after remote submission
    }
  }

  return {
    slug,
    lang: candidate.lang,
    leetcodeLang,
    submissionId,
    ...verdict,
  };
}

async function handlePush(message) {
  const serverUrl = normalizeServerUrl(message?.serverUrl || (await getSavedServerUrl()));
  const user = await getLeetCodeUserStatus();
  if (!user.signedIn) {
    throw new Error("Not signed in to leetcode.com. Open leetcode.com and sign in first.");
  }

  let items = Array.isArray(message?.candidates) ? message.candidates : [];
  if (items.length === 0) {
    const serverCheck = await checkCojudgeServer(serverUrl);
    if (!serverCheck.reachable) {
      throw new Error(serverCheck.error || "Cojudge local server is not reachable.");
    }
    items = serverCheck.queued || [];
  }

  if (items.length === 0) {
    throw new Error("No queued solutions to push. Run 'cojudge push <id|slug>' or select a workspace solution.");
  }

  const results = [];
  const newlyAccepted = [];
  for (const item of items) {
    try {
      const result = await submitSingleCandidate(item, serverUrl);
      results.push({ ok: true, ...result });
      if (result.done && result.accepted) {
        newlyAccepted.push({
          id: getCandidateKey({ id: item?.id, slug: result.slug, lang: result.lang }),
          slug: result.slug,
          leetcodeId: item?.leetcodeId ?? null,
          lang: result.lang || item?.lang || "",
          leetcodeLang: result.leetcodeLang || item?.leetcodeLang || "",
          fileName: item?.fileName || "",
          status: result.status,
          runtime: result.runtime || null,
          memory: result.memory || null,
          pushedAt: new Date().toISOString(),
          updatedAt: item?.updatedAt || null,
        });
      }
    } catch (err) {
      results.push({
        ok: false,
        slug: item?.slug || "unknown",
        lang: item?.lang || "",
        status: "Error",
        error: err instanceof Error ? err.message : String(err),
      });
    }
    if (items.length > 1) await sleep(1200);
  }

  if (newlyAccepted.length > 0) {
    const [existingPushed, existingDismissed] = await Promise.all([
      getStoredPushedItems(),
      getStoredDismissedSynced(),
    ]);
    const acceptedIds = new Set(newlyAccepted.map((entry) => entry.id));
    const nextPushed = [
      ...newlyAccepted,
      ...existingPushed.filter((entry) => !acceptedIds.has(getCandidateKey(entry))),
    ].slice(0, MAX_PUSHED_HISTORY);
    const nextDismissed = { ...existingDismissed };
    for (const id of acceptedIds) {
      delete nextDismissed[id];
    }
    await chrome.storage.local.set({
      [STORAGE_KEYS.PUSHED_ITEMS]: nextPushed,
      [STORAGE_KEYS.DISMISSED_SYNCED]: nextDismissed,
    });
  }

  const acceptedCount = results.filter((r) => r.accepted).length;
  const summary = {
    type: "push",
    at: new Date().toISOString(),
    username: user.username,
    pushedCount: results.length,
    acceptedCount,
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.LAST_SYNC]: summary });

  return { ok: true, summary, results };
}

async function handleClearPushed(message) {
  const [pushedItems, dismissedSynced] = await Promise.all([
    getStoredPushedItems(),
    getStoredDismissedSynced(),
  ]);

  let queued = Array.isArray(message?.queued) ? message.queued : null;
  let workspace = Array.isArray(message?.workspace) ? message.workspace : null;
  if (queued === null || workspace === null) {
    const serverUrl = message?.serverUrl
      ? normalizeServerUrl(message.serverUrl)
      : await getSavedServerUrl();
    const serverCheck = await checkCojudgeServer(serverUrl);
    if (queued === null) queued = serverCheck.reachable ? serverCheck.queued || [] : [];
    if (workspace === null) workspace = serverCheck.reachable ? serverCheck.workspace || [] : [];
  }

  const next = computeClearPushedState({
    queued,
    workspace,
    pushedItems,
    dismissedSynced,
  });

  await chrome.storage.local.set({
    [STORAGE_KEYS.PUSHED_ITEMS]: next.pushedItems,
    [STORAGE_KEYS.DISMISSED_SYNCED]: next.dismissedSynced,
  });

  return {
    ok: true,
    clearedCount: next.clearedCount,
    pushedItems: next.pushedItems,
    dismissedSynced: next.dismissedSynced,
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      switch (message?.type) {
        case "checkStatus":
          sendResponse(await handleCheckStatus(message));
          return;
        case "saveServerUrl": {
          const normalized = normalizeServerUrl(message.serverUrl);
          await chrome.storage.local.set({ [STORAGE_KEYS.SERVER_URL]: normalized });
          sendResponse({ ok: true, serverUrl: normalized });
          return;
        }
        case "pullFromLeetCode":
          sendResponse(await handlePull(message));
          return;
        case "pushToLeetCode":
          sendResponse(await handlePush(message));
          return;
        case "clearPushed":
          sendResponse(await handleClearPushed(message));
          return;
        default:
          sendResponse({ ok: false, error: `Unknown message type: ${String(message?.type)}` });
      }
    } catch (err) {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  })();
  return true;
});
