import path from "path";
import fs from "fs";
import os from "os";
import { rootDir } from "./utils.js";
import { resolveProblemDirSync } from "./contentPaths.js";
import { getSlugByLeetCodeId, parseLeetCodeId } from "./leetcodeMap.js";

const SLUG_RE = /^[a-z0-9][a-z0-9/-]*$/;

export function getStateDir() {
  const override =
    (process.env.COJUDGE_STATE_DIR || "").trim() ||
    (process.env.COJUDGE_STATE || "").trim();
  if (override) return path.resolve(override);
  return path.join(os.homedir(), ".cojudge");
}

export function getProgressFile() {
  const explicit = (process.env.COJUDGE_PROGRESS_FILE || "").trim();
  if (explicit) return path.resolve(explicit);

  const stateDirOverride =
    (process.env.COJUDGE_STATE_DIR || "").trim() ||
    (process.env.COJUDGE_STATE || "").trim();
  if (stateDirOverride) {
    return path.join(path.resolve(stateDirOverride), "progress.json");
  }

  const homeProgressFile = path.join(os.homedir(), ".cojudge", "progress.json");
  const localProgressFile = path.join(rootDir, ".cojudge_progress.json");

  if (fs.existsSync(localProgressFile) && !fs.existsSync(homeProgressFile)) {
    return localProgressFile;
  }

  const homeConfigDir = path.join(os.homedir(), ".cojudge");
  if (!fs.existsSync(homeConfigDir)) {
    try {
      fs.mkdirSync(homeConfigDir, { recursive: true });
    } catch {
      return localProgressFile;
    }
  }

  return homeProgressFile;
}

export function normalizeSlugToken(raw) {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(/^[-*•]\s*/, "")
    .replace(/^\[[xX\s]\]\s*/, "")
    .replace(/^#/, "")
    .trim();
  if (!cleaned) return null;

  const lcId = parseLeetCodeId(cleaned);
  if (lcId) {
    const mapped = getSlugByLeetCodeId(lcId);
    if (mapped) return mapped;
  }

  const lower = cleaned.toLowerCase();
  if (SLUG_RE.test(lower) && !lower.includes("..") && !lower.startsWith("/") && !lower.endsWith("/")) {
    return lower;
  }
  return null;
}

export function normalizeCheckboxes(raw) {
  const result = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  for (const [key, value] of Object.entries(raw)) {
    if (value === true || value === "true") {
      const slug = normalizeSlugToken(key) || String(key).trim();
      if (slug) result[slug] = true;
    }
  }
  return result;
}

export function normalizeProgress(raw) {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const explicitFalse = new Set();
  const solvedSet = new Set();

  if (obj["user-checkboxes"] && typeof obj["user-checkboxes"] === "object" && !Array.isArray(obj["user-checkboxes"])) {
    for (const [key, value] of Object.entries(obj["user-checkboxes"])) {
      const slug = String(key || "").trim();
      if (!slug) continue;
      if (value === true || value === "true") {
        solvedSet.add(slug);
      } else if (value === false || value === "false") {
        explicitFalse.add(slug);
      }
    }
  }

  if (Array.isArray(obj.solvedSlugs)) {
    for (const item of obj.solvedSlugs) {
      const slug = String(item || "").trim();
      if (slug && !explicitFalse.has(slug)) {
        solvedSet.add(slug);
      }
    }
  }

  const solvedSlugs = [...solvedSet].sort();
  const userCheckboxes = {};
  for (const slug of solvedSlugs) {
    userCheckboxes[slug] = true;
  }

  const updatedAt = typeof obj.updatedAt === "string" && obj.updatedAt ? obj.updatedAt : null;

  return {
    solvedSlugs,
    "user-checkboxes": userCheckboxes,
    updatedAt,
  };
}

export function loadProgress() {
  const progressFile = getProgressFile();
  if (fs.existsSync(progressFile)) {
    try {
      const raw = JSON.parse(fs.readFileSync(progressFile, "utf8"));
      return normalizeProgress(raw);
    } catch {
      return normalizeProgress({});
    }
  }
  return normalizeProgress({});
}

export function saveProgress(progress) {
  const progressFile = getProgressFile();
  const dir = path.dirname(progressFile);
  fs.mkdirSync(dir, { recursive: true });

  const normalized = normalizeProgress({
    ...progress,
    updatedAt: new Date().toISOString(),
  });
  const payload = JSON.stringify(normalized, null, 2) + "\n";

  const tmpFile = `${progressFile}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpFile, payload, "utf8");
    fs.renameSync(tmpFile, progressFile);
  } catch {
    try {
      fs.rmSync(tmpFile, { force: true });
    } catch {}
    fs.writeFileSync(progressFile, payload, "utf8");
  }
  return normalized;
}

/**
 * Parse multi-format progress import payloads:
 * - `{ "user-checkboxes": { slug: true, ... } }` (including full Cojudge backups)
 * - `{ "solvedSlugs": [...] }` or `{ "solved": [...] }`
 * - JSON array of slugs/IDs: `["two-sum", "424"]`
 * - Plain newline-separated (or comma-separated) list of slugs/IDs
 */
export function parseProgressImport(input) {
  let parsed = input;
  let wasRawString = false;

  if (typeof input === "string") {
    wasRawString = true;
    const trimmed = input.trim();
    if (!trimmed) {
      throw new Error("Import payload is empty.");
    }
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        parsed = JSON.parse(trimmed);
      } catch (err) {
        // Fall through to plain text list only if it doesn't look like broken JSON object
        if (trimmed.startsWith("{")) {
          throw new Error(`Invalid JSON: ${err.message}`);
        }
        parsed = trimmed;
      }
    }
  }

  if (Array.isArray(parsed)) {
    const slugs = [];
    for (const entry of parsed) {
      const slug = normalizeSlugToken(entry);
      if (slug) slugs.push(slug);
    }
    const unique = [...new Set(slugs)].sort();
    const checkboxes = Object.fromEntries(unique.map((s) => [s, true]));
    return { format: "slug-array", solvedSlugs: unique, checkboxes, explicitUnchecked: [] };
  }

  if (parsed && typeof parsed === "object") {
    const hasCheckboxes =
      "user-checkboxes" in parsed &&
      parsed["user-checkboxes"] &&
      typeof parsed["user-checkboxes"] === "object" &&
      !Array.isArray(parsed["user-checkboxes"]);
    const hasSolvedSlugs = Array.isArray(parsed.solvedSlugs);
    const hasSolvedAlias = Array.isArray(parsed.solved);

    if (!hasCheckboxes && !hasSolvedSlugs && !hasSolvedAlias) {
      throw new Error(
        'Unsupported progress format: expected "user-checkboxes", "solvedSlugs", or a list of slugs.',
      );
    }

    const solvedSet = new Set();
    const explicitUnchecked = new Set();

    if (hasCheckboxes) {
      for (const [rawKey, rawVal] of Object.entries(parsed["user-checkboxes"])) {
        const slug = normalizeSlugToken(rawKey) || String(rawKey).trim();
        if (!slug) continue;
        if (rawVal === true || rawVal === "true") {
          solvedSet.add(slug);
          explicitUnchecked.delete(slug);
        } else if (rawVal === false || rawVal === "false") {
          explicitUnchecked.add(slug);
          solvedSet.delete(slug);
        }
      }
    }

    const listSource = hasSolvedSlugs ? parsed.solvedSlugs : hasSolvedAlias ? parsed.solved : [];
    for (const entry of listSource) {
      const slug = normalizeSlugToken(entry);
      if (slug && !explicitUnchecked.has(slug)) {
        solvedSet.add(slug);
      }
    }

    const unique = [...solvedSet].sort();
    const checkboxes = Object.fromEntries(unique.map((s) => [s, true]));
    return {
      format: hasCheckboxes ? "user-checkboxes" : "solvedSlugs",
      solvedSlugs: unique,
      checkboxes,
      explicitUnchecked: [...explicitUnchecked].sort(),
    };
  }

  if (typeof parsed === "string") {
    const lines = parsed.split(/\r?\n/);
    const slugs = [];
    for (const line of lines) {
      const withoutComment = line.replace(/\s+#(?!\d+(?:\s*(?:$|,|#))).*$/, "").trim();
      if (!withoutComment || /^#(?!\d+(?:\s*(?:$|,)))/.test(withoutComment)) continue;
      const parts = withoutComment.split(",").map((p) => p.trim()).filter(Boolean);
      for (const part of parts) {
        const slug = normalizeSlugToken(part);
        if (slug) slugs.push(slug);
      }
    }
    if (slugs.length === 0) {
      throw new Error(
        wasRawString
          ? "No valid problem slugs found in import text."
          : "Unsupported progress import payload.",
      );
    }
    const unique = [...new Set(slugs)].sort();
    const checkboxes = Object.fromEntries(unique.map((s) => [s, true]));
    return { format: "slug-list", solvedSlugs: unique, checkboxes, explicitUnchecked: [] };
  }

  throw new Error("Unsupported progress import payload.");
}

export function setProblemSolved(slug, solvedValue) {
  const normalized = String(slug || "").trim();
  if (!normalized) throw new Error("Problem slug is required.");

  const current = loadProgress();
  const checkboxes = { ...current["user-checkboxes"] };
  if (solvedValue) {
    checkboxes[normalized] = true;
  } else {
    delete checkboxes[normalized];
  }
  return saveProgress({ "user-checkboxes": checkboxes });
}

export function updateProgress(payload = {}) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Progress update body must be an object.");
  }

  if (typeof payload.slug === "string" && payload.slug.trim()) {
    const solved = payload.solved !== false;
    return setProblemSolved(payload.slug.trim(), solved);
  }

  const replace = payload.replace === true;
  const parsed = parseProgressImport(payload);
  const current = loadProgress();
  const nextCheckboxes = replace ? {} : { ...current["user-checkboxes"] };

  for (const slug of parsed.explicitUnchecked) {
    delete nextCheckboxes[slug];
  }
  for (const slug of parsed.solvedSlugs) {
    nextCheckboxes[slug] = true;
  }

  return saveProgress({ "user-checkboxes": nextCheckboxes });
}

export function importProgress(input, { replace = false } = {}) {
  const parsed = parseProgressImport(input);
  const current = loadProgress();
  const nextCheckboxes = replace ? {} : { ...current["user-checkboxes"] };

  for (const slug of parsed.explicitUnchecked) {
    delete nextCheckboxes[slug];
  }
  for (const slug of parsed.solvedSlugs) {
    nextCheckboxes[slug] = true;
  }

  const progress = saveProgress({ "user-checkboxes": nextCheckboxes });
  return {
    format: parsed.format,
    importedSlugs: parsed.solvedSlugs,
    importedCount: parsed.solvedSlugs.length,
    progress,
  };
}

export function markProblem(slug, solvedValue, { allowUnknown = false } = {}) {
  if (!allowUnknown) {
    const problemsPath = resolveProblemDirSync(slug);
    if (!fs.existsSync(problemsPath)) {
      console.error(`Error: Problem slug '${slug}' not found.`);
      return null;
    }
  }

  const updated = setProblemSolved(slug, Boolean(solvedValue));
  if (solvedValue) {
    console.log(`Marked '${slug}' as solved.`);
  } else {
    console.log(`Unmarked '${slug}' as solved.`);
  }
  return updated;
}
