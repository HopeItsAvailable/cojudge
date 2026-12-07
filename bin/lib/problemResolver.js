import fs from "fs";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import {
  ensureUserContentSeededSync,
  listProblemSlugsSync,
  resolveProblemArgSync,
  resolveProblemDirSync,
  resolveProblemFileSync,
} from "./contentPaths.js";
import {
  fuzzySearchProblems,
  getLeetCodeIdBySlug,
  getSlugByLeetCodeId,
  parseLeetCodeId,
  stripTitleNumber,
} from "./leetcodeMap.js";

export const EXT_BY_LANG = {
  python: ".py",
  java: ".java",
  cpp: ".cpp",
  rust: ".rs",
  csharp: ".cs",
  go: ".go",
  typescript: ".ts",
  javascript: ".js",
  php: ".php",
};

export const LANG_BY_EXT = {
  ".py": "python",
  ".java": "java",
  ".cpp": "cpp",
  ".cc": "cpp",
  ".cxx": "cpp",
  ".rs": "rust",
  ".cs": "csharp",
  ".go": "go",
  ".ts": "typescript",
  ".js": "javascript",
  ".php": "php",
};

export const COJUDGE_TO_LEETCODE_LANG = {
  python: "python3",
  java: "java",
  cpp: "cpp",
  rust: "rust",
  csharp: "csharp",
  go: "golang",
  typescript: "typescript",
  javascript: "javascript",
  php: "php",
};

export function normalizeLangName(lang) {
  const cleaned = String(lang ?? "").trim().toLowerCase();
  switch (cleaned) {
    case "py":
    case "python":
    case "python3":
      return "python";
    case "java":
      return "java";
    case "c++":
    case "cpp":
    case "cc":
      return "cpp";
    case "rs":
    case "rust":
      return "rust";
    case "cs":
    case "c#":
    case "csharp":
      return "csharp";
    case "go":
    case "golang":
      return "go";
    case "ts":
    case "typescript":
      return "typescript";
    case "js":
    case "javascript":
      return "javascript";
    case "php":
      return "php";
    default:
      return cleaned || "python";
  }
}

export function toLeetCodeLang(lang) {
  const normalized = normalizeLangName(lang);
  return COJUDGE_TO_LEETCODE_LANG[normalized] ?? normalized;
}

export function getWorkspaceDir() {
  const override =
    (process.env.COJUDGE_WORKSPACE_DIR || "").trim() ||
    (process.env.COJUDGE_WORKSPACE || "").trim();
  if (override) return path.resolve(override);
  return path.join(os.homedir(), "dev", "leetcode");
}

export function getWorkspaceSolutionFileName(slug, lang, leetcodeId = null) {
  const bare = slug.includes("/") ? slug.slice(slug.indexOf("/") + 1) : slug;
  const id = leetcodeId ?? getLeetCodeIdBySlug(bare);
  const normLang = normalizeLangName(lang);
  const ext = EXT_BY_LANG[normLang] || ".py";
  return id ? `${id}_${bare}${ext}` : `${bare}${ext}`;
}

export function loadInstalledCatalog() {
  ensureUserContentSeededSync();
  const slugs = listProblemSlugsSync();
  return slugs.map((id) => {
    const bare = id.includes("/") ? id.slice(id.indexOf("/") + 1) : id;
    const metaPath = resolveProblemFileSync(id, "metadata.json");
    let title = bare;
    let difficulty = "Unknown";
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
        title = stripTitleNumber(meta.title || bare);
        difficulty = meta.difficulty || "Unknown";
      } catch {}
    }
    return {
      id,
      slug: bare,
      leetcodeId: getLeetCodeIdBySlug(id),
      title,
      difficulty,
    };
  });
}

function resolveInstalledFromSlug(slug, catalog) {
  try {
    const resolved = resolveProblemArgSync(slug);
    if (fs.existsSync(resolveProblemDirSync(resolved))) {
      const entry = catalog.find((c) => c.id === resolved);
      if (entry) return entry;
      const bare = resolved.includes("/") ? resolved.slice(resolved.indexOf("/") + 1) : resolved;
      return {
        id: resolved,
        slug: bare,
        leetcodeId: getLeetCodeIdBySlug(resolved),
        title: bare,
        difficulty: "Unknown",
      };
    }
  } catch (err) {
    throw err;
  }
  return null;
}

/**
 * Resolve a problem identifier:
 * - mode "id": numeric LeetCode ID (e.g. 424 or #424)
 * - mode "name": fuzzy title/slug search
 * - mode "auto": LeetCode ID -> exact slug -> fuzzy search
 */
export function resolveProblemTarget(query, { mode = "auto", catalog = null } = {}) {
  const trimmed = String(query ?? "").trim();
  if (!trimmed) return null;

  const list = catalog || loadInstalledCatalog();
  const parsedId = parseLeetCodeId(trimmed);

  if (parsedId && mode !== "name") {
    const mappedSlug = getSlugByLeetCodeId(parsedId);
    if (!mappedSlug) {
      return {
        found: false,
        installed: false,
        leetcodeId: Number(parsedId),
        error: `Unknown LeetCode problem ID #${parsedId}.`,
      };
    }
    const installed = resolveInstalledFromSlug(mappedSlug, list);
    if (!installed) {
      return {
        found: true,
        installed: false,
        id: mappedSlug,
        slug: mappedSlug,
        leetcodeId: Number(parsedId),
        title: mappedSlug,
        difficulty: "Unknown",
        matchedBy: "id",
        error: `LeetCode #${parsedId} (${mappedSlug}) is not installed locally. Install a pack like 'cojudge plugin install leetcode-1000'.`,
      };
    }
    return {
      found: true,
      installed: true,
      ...installed,
      matchedBy: "id",
      candidates: [installed],
    };
  }

  if (mode !== "name") {
    const exact = resolveInstalledFromSlug(trimmed.toLowerCase(), list);
    if (exact) {
      return {
        found: true,
        installed: true,
        ...exact,
        matchedBy: "slug",
        candidates: [exact],
      };
    }
  }

  const matches = fuzzySearchProblems(trimmed, list, { limit: 8 });
  if (matches.length === 0) {
    return {
      found: false,
      installed: false,
      candidates: [],
      error: `No installed problem matches '${trimmed}'.`,
    };
  }

  return {
    found: true,
    installed: true,
    ...matches[0],
    matchedBy: "fuzzy",
    candidates: matches,
  };
}

/**
 * Parse problem selector flags (`--id <num>`, `--name <query>`) or positional
 * argument from a command's argument list (starting at `startIdx`).
 */
export function extractTargetFromArgs(args, startIdx = 1) {
  const rest = [];
  let mode = "auto";
  let query = null;

  for (let i = startIdx; i < args.length; i++) {
    const token = args[i];
    if (token === "--id" && i + 1 < args.length) {
      mode = "id";
      query = args[++i];
      continue;
    }
    if (token === "--name" && i + 1 < args.length) {
      mode = "name";
      // Consume non-flag words belonging to --name if user omitted quotes
      const parts = [args[++i]];
      while (i + 1 < args.length && !args[i + 1].startsWith("-") && !fs.existsSync(args[i + 1])) {
        parts.push(args[++i]);
      }
      query = parts.join(" ");
      continue;
    }
    rest.push(token);
  }

  const positional = [];
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (
      ["--lang", "--output", "-o", "-p", "--port", "--debug-lines", "--input", "--stdin-file"].includes(token)
    ) {
      i++;
      continue;
    }
    if (token.startsWith("-")) continue;
    positional.push(token);
  }

  if (!query && positional.length > 0) {
    query = positional.shift();
  }

  const fileArg = positional.length > 0 ? positional[0] : null;
  return { mode, query, fileArg, positional };
}

/**
 * Find an existing local solution file for a problem slug in cwd or workspace dir.
 * @param {string} slug
 * @param {number | null} [leetcodeId]
 * @param {string | null} [preferredLang]
 */
export function findExistingSolutionFile(slug, leetcodeId = null, preferredLang = null) {
  const bare = slug.includes("/") ? slug.slice(slug.indexOf("/") + 1) : slug;
  const id = leetcodeId ?? getLeetCodeIdBySlug(bare);
  const normLang = preferredLang ? normalizeLangName(preferredLang) : null;
  const dirsToSearch = [process.cwd(), getWorkspaceDir()];
  const seenDirs = new Set();
  const candidates = [];

  for (const dir of dirsToSearch) {
    const absDir = path.resolve(dir);
    if (seenDirs.has(absDir) || !fs.existsSync(absDir)) continue;
    seenDirs.add(absDir);
    let entries;
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      const lang = LANG_BY_EXT[ext];
      if (!lang) continue;
      if (normLang && lang !== normLang) continue;
      const stem = entry.name.slice(0, -ext.length).toLowerCase();
      const matchesBare = stem === bare.toLowerCase();
      const matchesId = id ? stem === `${id}_${bare.toLowerCase()}` || stem === `${id}-${bare.toLowerCase()}` : false;
      if (!matchesBare && !matchesId) continue;
      const fullPath = path.join(absDir, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        candidates.push({ filePath: fullPath, fileName: entry.name, lang, mtimeMs: stat.mtimeMs });
      } catch {}
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates[0];
}

export async function isServerReachable(PORT) {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/progress`, {
      signal: AbortSignal.timeout(1500),
    });
    await res.body?.cancel();
    return res.status < 500;
  } catch {
    return false;
  }
}

export async function syncSolvedToServer(PORT, slug, solved) {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/progress`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, solved }),
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function openInVsCode(filePath) {
  try {
    const child = spawn("code", [filePath], {
      stdio: "ignore",
      detached: true,
      shell: process.platform === "win32",
    });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}
