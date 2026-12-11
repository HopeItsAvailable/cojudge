export const DEFAULT_SERVER_URL = "http://localhost:5375";
export const LEETCODE_BASE_URL = "https://leetcode.com";
const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

export const LEETCODE_TO_COJUDGE_LANG = {
  python3: "python",
  python: "python",
  java: "java",
  cpp: "cpp",
  csharp: "csharp",
  rust: "rust",
  golang: "go",
  go: "go",
  typescript: "typescript",
  javascript: "javascript",
  php: "php",
};

export const COJUDGE_TO_LEETCODE_LANG = {
  python: "python3",
  python3: "python3",
  java: "java",
  cpp: "cpp",
  csharp: "csharp",
  rust: "rust",
  go: "golang",
  golang: "golang",
  typescript: "typescript",
  javascript: "javascript",
  php: "php",
};

export const GQL_USER_STATUS = `
  query globalData {
    userStatus {
      isSignedIn
      username
      activeSessionId
    }
  }
`;

export const GQL_SOLVED_QUESTIONS = `
  query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
    problemsetQuestionList: questionList(
      categorySlug: $categorySlug
      limit: $limit
      skip: $skip
      filters: $filters
    ) {
      total: totalNum
      questions: data {
        questionFrontendId
        titleSlug
        status
      }
    }
  }
`;

export const GQL_QUESTION_ID = `
  query questionData($titleSlug: String!) {
    question(titleSlug: $titleSlug) {
      questionId
      questionFrontendId
      titleSlug
      title
    }
  }
`;

export const GQL_SUBMISSION_LIST = `
  query submissionList($offset: Int!, $limit: Int!, $questionSlug: String!) {
    questionSubmissionList(
      offset: $offset
      limit: $limit
      questionSlug: $questionSlug
    ) {
      hasNext
      submissions {
        id
        statusDisplay
        lang
        timestamp
      }
    }
  }
`;

export const GQL_SUBMISSION_DETAIL = `
  query submissionDetails($submissionId: Int!) {
    submissionDetails(submissionId: $submissionId) {
      code
      timestamp
      statusCode
      lang {
        name
      }
    }
  }
`;

/**
 * Validate and normalize a local Cojudge server URL.
 * Restricts to localhost / 127.0.0.1 HTTP origins for safety.
 */
export function normalizeServerUrl(rawUrl) {
  const input = String(rawUrl || DEFAULT_SERVER_URL).trim().replace(/\/+$/, "");
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error("Invalid Cojudge server URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Server URL must use http:// or https://.");
  }
  if (parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error("Server URL must point to localhost or 127.0.0.1.");
  }
  return `${parsed.protocol}//${parsed.host}`;
}

export function mapLeetCodeLangToCojudge(lang) {
  const key = String(lang || "").trim().toLowerCase();
  return LEETCODE_TO_COJUDGE_LANG[key] || key || "python";
}

export function mapCojudgeLangToLeetCode(lang) {
  const key = String(lang || "").trim().toLowerCase();
  return COJUDGE_TO_LEETCODE_LANG[key] || key || "python3";
}

/**
 * Extract solved problem slugs from LeetCode's `/api/problems/all/` payload.
 */
export function extractSolvedFromRestProblems(payload) {
  const pairs = Array.isArray(payload?.stat_status_pairs) ? payload.stat_status_pairs : [];
  const slugs = new Set();
  for (const pair of pairs) {
    if (pair?.status === "ac") {
      const slug = String(pair?.stat?.question__title_slug || "").trim().toLowerCase();
      if (slug) slugs.add(slug);
    }
  }
  return [...slugs].sort();
}

/**
 * Extract solved problem slugs from LeetCode's GraphQL `problemsetQuestionList` payload.
 */
export function extractSolvedFromGraphql(payload) {
  const list = payload?.data?.problemsetQuestionList?.questions;
  if (!Array.isArray(list)) return { total: 0, slugs: [] };
  const total = Number(payload?.data?.problemsetQuestionList?.total || list.length);
  const slugs = [];
  for (const q of list) {
    const slug = String(q?.titleSlug || "").trim().toLowerCase();
    if (slug && (!q.status || String(q.status).toLowerCase() === "ac")) {
      slugs.push(slug);
    }
  }
  return { total, slugs };
}

/**
 * Pick the most recent Accepted submission from a `questionSubmissionList` response.
 */
export function pickLatestAcceptedSubmission(payload) {
  const subs = payload?.data?.questionSubmissionList?.submissions;
  if (!Array.isArray(subs)) return null;
  const accepted = subs
    .filter((s) => String(s?.statusDisplay || "").toLowerCase() === "accepted")
    .sort((a, b) => Number(b?.timestamp || 0) - Number(a?.timestamp || 0));
  if (accepted.length === 0) return null;
  const latest = accepted[0];
  return {
    id: Number(latest.id),
    lang: mapLeetCodeLangToCojudge(latest.lang),
    timestamp: Number(latest.timestamp || 0),
  };
}

/**
 * Extract problem slug from a LeetCode problem URL.
 */
export function extractSlugFromProblemUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    if (!parsed.hostname.endsWith("leetcode.com")) return null;
    const match = parsed.pathname.match(/^\/problems\/([a-z0-9-]+)(?:\/|$)/i);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Validate a LeetCode problem slug and build a safe canonical problem URL.
 * Returns null if the slug is empty or contains unsafe characters.
 */
export function buildLeetCodeProblemUrl(slug) {
  const clean = String(slug ?? "").trim().toLowerCase();
  if (!clean || !SAFE_SLUG_RE.test(clean)) return null;
  return `${LEETCODE_BASE_URL}/problems/${encodeURIComponent(clean)}/`;
}

/**
 * Derive a stable candidate identifier (`slug:lang`) for deduplication and clearing.
 */
export function getCandidateKey(item) {
  if (item && typeof item.id === "string" && item.id.trim()) {
    return item.id.trim();
  }
  const slug = String(item?.slug ?? "").trim().toLowerCase();
  const lang = String(item?.lang ?? "").trim().toLowerCase();
  return `${slug}:${lang}`;
}

function parseTimestampMs(ts) {
  if (typeof ts === "number" && Number.isFinite(ts)) return ts;
  if (typeof ts === "string" && ts.trim()) {
    const parsed = Date.parse(ts);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/**
 * Check whether a synced/pushed workspace item has been cleared by the user
 * and has not been modified since it was cleared.
 */
export function isDismissedSyncedItem(item, dismissedSynced) {
  if (!item || !dismissedSynced || typeof dismissedSynced !== "object") return false;
  const key = getCandidateKey(item);
  const dismissedAt = dismissedSynced[key];
  if (!dismissedAt) return false;
  const rawItemTs = item.updatedAt || item.pushedAt || null;
  if (!rawItemTs) return true;
  const itemTs = parseTimestampMs(rawItemTs);
  const dismissedTs = parseTimestampMs(dismissedAt);
  if (itemTs !== null && dismissedTs !== null) {
    return itemTs <= dismissedTs;
  }
  return String(rawItemTs) <= String(dismissedAt);
}

/**
 * Build the popup's push list combining queued (pending), workspace, and pushed items,
 * filtering out already-cleared synced items while always keeping queued and unpushed entries.
 */
export function buildPopupPushList({
  queued = [],
  workspace = [],
  pushedItems = [],
  dismissedSynced = {},
  maxWorkspace = 12,
} = {}) {
  const queuedList = (Array.isArray(queued) ? queued : []).map((item) => ({
    ...item,
    id: getCandidateKey(item),
    listStatus: "queued",
    isQueued: true,
    isPushed: false,
    isSynced: false,
    clearable: false,
  }));
  const queuedIds = new Set(queuedList.map((q) => q.id));

  const pushedById = new Map();
  for (const entry of Array.isArray(pushedItems) ? pushedItems : []) {
    if (!entry || typeof entry !== "object") continue;
    const key = getCandidateKey(entry);
    if (!key || queuedIds.has(key) || pushedById.has(key)) continue;
    pushedById.set(key, entry);
  }

  const allWorkspaceEntries = [];
  const seenWorkspaceIds = new Set();
  for (const item of Array.isArray(workspace) ? workspace : []) {
    if (!item || typeof item !== "object") continue;
    const key = getCandidateKey(item);
    if (!key || queuedIds.has(key) || seenWorkspaceIds.has(key)) continue;
    seenWorkspaceIds.add(key);

    const pushedMeta = pushedById.get(key) || null;
    const isPushed = Boolean(pushedMeta);
    const isSynced = isPushed || Boolean(item.solved);

    if (isSynced && isDismissedSyncedItem(item, dismissedSynced)) {
      continue;
    }

    allWorkspaceEntries.push({
      ...item,
      id: key,
      listStatus: isPushed ? "pushed" : isSynced ? "synced" : "workspace",
      isQueued: false,
      isPushed,
      isSynced,
      clearable: isSynced,
      ...(pushedMeta
        ? {
            pushedAt: pushedMeta.pushedAt || null,
            verdict: pushedMeta.status || null,
          }
        : {}),
    });
  }

  const pushedOnlyEntries = [];
  for (const [key, entry] of pushedById.entries()) {
    if (seenWorkspaceIds.has(key)) continue;
    if (isDismissedSyncedItem(entry, dismissedSynced)) continue;
    pushedOnlyEntries.push({
      ...entry,
      id: key,
      listStatus: "pushed",
      isQueued: false,
      isPushed: true,
      isSynced: true,
      clearable: true,
    });
  }

  const visibleWorkspace = allWorkspaceEntries.slice(0, maxWorkspace);
  const items = [...queuedList, ...visibleWorkspace, ...pushedOnlyEntries];
  const clearableItems = [
    ...allWorkspaceEntries.filter((item) => item.clearable),
    ...pushedOnlyEntries,
  ];

  return {
    items,
    clearableItems,
    clearableCount: clearableItems.length,
  };
}

/**
 * Compute updated extension storage state when the user clicks "Clear Pushed".
 * Clears all pushed history and hides already-synced workspace entries without
 * affecting queued/pending or unpushed workspace items.
 */
export function computeClearPushedState({
  queued = [],
  workspace = [],
  pushedItems = [],
  dismissedSynced = {},
  nowIso = new Date().toISOString(),
} = {}) {
  const { clearableItems } = buildPopupPushList({
    queued,
    workspace,
    pushedItems,
    dismissedSynced,
  });

  const nextDismissedSynced = {
    ...(dismissedSynced && typeof dismissedSynced === "object" ? dismissedSynced : {}),
  };

  for (const item of clearableItems) {
    const key = getCandidateKey(item);
    if (!key) continue;
    // Record watermark for workspace-backed synced items so they stay hidden until modified.
    if (item.updatedAt) {
      nextDismissedSynced[key] = item.updatedAt;
    } else if (item.listStatus === "synced") {
      nextDismissedSynced[key] = nowIso;
    }
  }

  return {
    clearedCount: clearableItems.length,
    pushedItems: [],
    dismissedSynced: nextDismissedSynced,
  };
}

/**
 * Normalize a LeetCode `/submissions/detail/<id>/check/` response into a concise summary.
 */
export function formatSubmissionVerdict(checkData) {
  const state = String(checkData?.state || "UNKNOWN").toUpperCase();
  const statusMsg = String(checkData?.status_msg || state);
  const accepted = statusMsg.toLowerCase() === "accepted" || checkData?.status_code === 10;
  return {
    done: state === "SUCCESS",
    accepted,
    status: statusMsg,
    runtime: checkData?.status_runtime || null,
    memory: checkData?.status_memory || null,
    totalCorrect: checkData?.total_correct ?? null,
    totalTestcases: checkData?.total_testcases ?? null,
    compileError: checkData?.compile_error || null,
    runtimeError: checkData?.runtime_error || null,
  };
}

export function buildPullPayload(solvedSlugs, solutions = [], { overwrite = false } = {}) {
  const cleanSlugs = [...new Set((solvedSlugs || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean))].sort();
  const cleanSolutions = (solutions || [])
    .filter((s) => s && typeof s.slug === "string" && typeof s.code === "string" && s.code.trim())
    .map((s) => ({
      slug: s.slug.trim().toLowerCase(),
      lang: mapLeetCodeLangToCojudge(s.lang),
      code: s.code,
      ...(s.timestamp ? { timestamp: Number(s.timestamp) } : {}),
    }));
  return {
    solvedSlugs: cleanSlugs,
    solutions: cleanSolutions,
    overwrite: Boolean(overwrite),
  };
}
