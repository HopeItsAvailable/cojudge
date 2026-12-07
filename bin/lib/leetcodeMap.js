import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, "..", "..");

let cachedMaps = null;

function resolveMapFilePath() {
  const override = (process.env.COJUDGE_LEETCODE_MAP_FILE || "").trim();
  if (override) return path.resolve(override);
  const candidates = [
    path.join(REPO_ROOT, "data", "leetcode-id-map.json"),
    path.join(process.cwd(), "data", "leetcode-id-map.json"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function loadMaps() {
  const filePath = resolveMapFilePath();
  if (cachedMaps && cachedMaps.filePath === filePath) return cachedMaps;

  const idToSlug = new Map();
  const slugToId = new Map();
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [idStr, slugVal] of Object.entries(raw)) {
        const num = Number.parseInt(String(idStr).trim(), 10);
        const slug = String(slugVal || "").trim();
        if (Number.isInteger(num) && num > 0 && slug) {
          idToSlug.set(String(num), slug);
          if (!slugToId.has(slug)) slugToId.set(slug, num);
        }
      }
    }
  } catch {
    // Missing or unreadable map falls back to empty maps cleanly.
  }
  cachedMaps = { filePath, idToSlug, slugToId };
  return cachedMaps;
}

export function __resetLeetCodeMapCacheForTests() {
  cachedMaps = null;
}

/** Normalize `#424`, `0424`, `424`, or `424` -> `"424"`, or null if not a positive int. */
export function parseLeetCodeId(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) && value > 0 ? String(value) : null;
  }
  const cleaned = String(value ?? "").trim().replace(/^#/, "");
  if (!/^\d+$/.test(cleaned)) return null;
  const num = Number.parseInt(cleaned, 10);
  return Number.isInteger(num) && num > 0 ? String(num) : null;
}

/** Look up a LeetCode slug from its numeric frontend question ID. */
export function getSlugByLeetCodeId(id) {
  const key = parseLeetCodeId(id);
  if (!key) return null;
  return loadMaps().idToSlug.get(key) ?? null;
}

/** Look up a numeric LeetCode frontend question ID from a slug (or `<plugin>/<slug>`). */
export function getLeetCodeIdBySlug(slug) {
  if (typeof slug !== "string" || !slug.trim()) return null;
  const trimmed = slug.trim();
  const { slugToId } = loadMaps();
  if (slugToId.has(trimmed)) return slugToId.get(trimmed);
  const slash = trimmed.indexOf("/");
  if (slash !== -1) {
    const bare = trimmed.slice(slash + 1);
    if (slugToId.has(bare)) return slugToId.get(bare);
  }
  return null;
}

/** Return the total count of entries in the bundled offline map. */
export function getLeetCodeMapSize() {
  return loadMaps().idToSlug.size;
}

/**
 * Strip leading problem-number prefix from a title (e.g. "51. Longest Repeating..." -> "Longest Repeating...").
 */
export function stripTitleNumber(title) {
  return String(title || "").replace(/^\s*\d+\.\s*/, "").trim();
}

function normalizeSearchText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function subsequenceScore(query, target) {
  let qi = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  let firstIdx = -1;
  for (let ti = 0; ti < target.length && qi < query.length; ti++) {
    if (target[ti] === query[qi]) {
      if (firstIdx === -1) firstIdx = ti;
      qi++;
      consecutive++;
      if (consecutive > maxConsecutive) maxConsecutive = consecutive;
    } else {
      consecutive = 0;
    }
  }
  if (qi < query.length) return 0;
  const density = query.length / Math.max(target.length, 1);
  const startBonus = firstIdx === 0 ? 15 : Math.max(0, 10 - firstIdx);
  return 20 + maxConsecutive * 4 + density * 20 + startBonus;
}

/**
 * Score how well `query` matches a problem `{ id, slug, title, leetcodeId }`.
 * Returns 0 for no match, higher is better.
 */
export function scoreProblemMatch(query, problem) {
  const rawQuery = String(query || "").trim();
  if (!rawQuery) return 0;

  const qLower = rawQuery.toLowerCase();
  const qNorm = normalizeSearchText(rawQuery);
  const slug = String(problem.slug || problem.id || "").toLowerCase();
  const bareSlug = slug.includes("/") ? slug.slice(slug.indexOf("/") + 1) : slug;
  const cleanTitle = stripTitleNumber(problem.title || bareSlug).toLowerCase();
  const slugNorm = normalizeSearchText(bareSlug);
  const titleNorm = normalizeSearchText(cleanTitle);

  const lcId = problem.leetcodeId ?? getLeetCodeIdBySlug(bareSlug);
  const qNum = parseLeetCodeId(rawQuery);
  if (qNum && lcId && String(lcId) === qNum) return 1000;

  if (qLower === slug || qLower === bareSlug) return 950;
  if (qNorm && (qNorm === titleNorm || qNorm === slugNorm)) return 900;

  let best = 0;
  if (bareSlug.startsWith(qLower) || titleNorm.startsWith(qNorm)) {
    best = Math.max(best, 750 - Math.min(200, Math.abs(titleNorm.length - qNorm.length)));
  }
  if (bareSlug.includes(qLower) || titleNorm.includes(qNorm)) {
    const idx = titleNorm.indexOf(qNorm);
    const posPenalty = idx >= 0 ? Math.min(80, idx * 2) : 40;
    best = Math.max(best, 600 - posPenalty - Math.min(100, Math.abs(titleNorm.length - qNorm.length)));
  }

  const queryTokens = qNorm.split(/\s+/).filter(Boolean);
  if (queryTokens.length > 0) {
    const targetTokens = new Set([...titleNorm.split(/\s+/), ...slugNorm.split(/\s+/)].filter(Boolean));
    let exactTokenHits = 0;
    let prefixTokenHits = 0;
    let substringTokenHits = 0;
    for (const qt of queryTokens) {
      if (targetTokens.has(qt)) {
        exactTokenHits++;
      } else if ([...targetTokens].some((tt) => tt.startsWith(qt))) {
        prefixTokenHits++;
      } else if (titleNorm.includes(qt) || slugNorm.includes(qt)) {
        substringTokenHits++;
      }
    }
    const matchedAll = exactTokenHits + prefixTokenHits + substringTokenHits === queryTokens.length;
    if (matchedAll) {
      const tokenScore =
        420 +
        exactTokenHits * 45 +
        prefixTokenHits * 30 +
        substringTokenHits * 15 -
        Math.min(80, Math.abs(titleNorm.length - qNorm.length));
      best = Math.max(best, tokenScore);
    }
  }

  const compactQ = qNorm.replace(/\s+/g, "");
  if (compactQ.length >= 2) {
    const compactTitle = titleNorm.replace(/\s+/g, "");
    const compactSlug = slugNorm.replace(/\s+/g, "");
    const subScore = Math.max(
      subsequenceScore(compactQ, compactTitle),
      subsequenceScore(compactQ, compactSlug),
    );
    if (subScore > 0) best = Math.max(best, subScore);
  }

  return best;
}

/**
 * Fuzzy-search a catalog of problems `{ id, slug?, title?, difficulty?, leetcodeId? }`.
 * Returns matches sorted descending by score.
 */
export function fuzzySearchProblems(query, problems, { limit = 10 } = {}) {
  const scored = [];
  for (const problem of problems) {
    const score = scoreProblemMatch(query, problem);
    if (score > 0) {
      scored.push({ ...problem, score });
    }
  }
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(a.slug || a.id || "").localeCompare(String(b.slug || b.id || ""));
  });
  return typeof limit === "number" && limit > 0 ? scored.slice(0, limit) : scored;
}
