export const DEFAULT_SERVER_URL = "http://localhost:5375";
export const LEETCODE_BASE_URL = "https://leetcode.com";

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
