import fs from "fs";
import { loadProgress } from "../progress.js";
import {
  ensureUserContentSeededSync,
  getContentRoot,
  listProblemSlugsSync,
  resolveCourseFileSync,
  resolveProblemFileSync,
} from "../contentPaths.js";
import {
  fuzzySearchProblems,
  getLeetCodeIdBySlug,
  stripTitleNumber,
} from "../leetcodeMap.js";

function loadCourseSlugs(courseId) {
  const coursePath = resolveCourseFileSync(courseId, "courseinfo.json");
  if (!fs.existsSync(coursePath)) return null;
  try {
    const info = JSON.parse(fs.readFileSync(coursePath, "utf8"));
    const map = info["problems-of-category"] || {};
    const set = new Set();
    for (const slugs of Object.values(map)) {
      if (Array.isArray(slugs)) {
        for (const s of slugs) set.add(String(s));
      }
    }
    return set;
  } catch {
    return null;
  }
}

export async function listProblems(args = [], PORT = 5375) {
  ensureUserContentSeededSync();
  const rawArgs = Array.isArray(args) ? args.slice(1) : [];
  const filterTokens = [];
  for (let i = 0; i < rawArgs.length; i++) {
    const token = rawArgs[i];
    if (!token) continue;
    if (token === "-p" || token === "--port") {
      i += 1;
      continue;
    }
    if (token.startsWith("-")) continue;
    filterTokens.push(token);
  }
  const filterRaw = filterTokens.join(" ").trim();
  const filter = filterRaw.toLowerCase();

  console.log(`Content: ${getContentRoot()}`);

  try {
    let solved = new Set((loadProgress().solvedSlugs || []));
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/api/progress`, {
        signal: AbortSignal.timeout(800),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.solvedSlugs)) {
          solved = new Set(data.solvedSlugs);
        }
      }
    } catch {
      // Offline / local fallback
    }

    const allSlugs = listProblemSlugsSync();
    const problems = allSlugs.map((id) => {
      const bare = id.includes("/") ? id.slice(id.indexOf("/") + 1) : id;
      const metaPath = resolveProblemFileSync(id, "metadata.json");
      let difficulty = "Unknown";
      let title = bare;
      if (fs.existsSync(metaPath)) {
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
          difficulty = meta.difficulty || "Unknown";
          title = stripTitleNumber(meta.title || bare);
        } catch {}
      }
      const lcId = getLeetCodeIdBySlug(id);
      return {
        id,
        slug: bare,
        leetcodeId: lcId,
        title,
        difficulty,
        solved: solved.has(id) || solved.has(bare),
      };
    });

    problems.sort((a, b) => {
      const aId = a.leetcodeId ?? Number.MAX_SAFE_INTEGER;
      const bId = b.leetcodeId ?? Number.MAX_SAFE_INTEGER;
      if (aId !== bId) return aId - bId;
      return a.slug.localeCompare(b.slug);
    });

    let displayed = problems;
    if (filter === "blind75" || filter === "nc150" || filter === "neetcode150") {
      const courseSet = loadCourseSlugs(filter === "blind75" ? "blind75" : "nc150");
      if (courseSet) {
        displayed = problems.filter((p) => courseSet.has(p.id) || courseSet.has(p.slug));
      }
    } else if (filter === "solved" || filter === "done") {
      displayed = problems.filter((p) => p.solved);
    } else if (filter === "unsolved" || filter === "todo") {
      displayed = problems.filter((p) => !p.solved);
    } else if (filter === "easy" || filter === "medium" || filter === "hard") {
      displayed = problems.filter((p) => p.difficulty.toLowerCase() === filter);
    } else if (filter) {
      displayed = fuzzySearchProblems(filterRaw, problems, { limit: 100 });
    }

    const headerLabel = filterRaw
      ? `Problems matching "${filterRaw}" (${displayed.length}):`
      : `Available problems (${displayed.length}):`;
    console.log(headerLabel);

    const maxSlugLen = Math.min(
      52,
      Math.max(16, ...displayed.map((p) => p.id.length)),
    );

    for (const p of displayed) {
      const numCol = p.leetcodeId ? `#${String(p.leetcodeId).padEnd(4)}` : "     ";
      const mark = p.solved ? "\u2705" : "  ";
      const slugCol = p.id.padEnd(maxSlugLen);
      console.log(`  ${numCol} ${mark} ${slugCol}  ${p.difficulty}`);
    }

    const solvedInCatalog = problems.filter((p) => p.solved).length;
    const pct = problems.length > 0 ? Math.round((solvedInCatalog / problems.length) * 100) : 0;
    console.log(`\nProgress: ${solvedInCatalog}/${problems.length} (${pct}%)`);
  } catch (e) {
    console.error("Could not list problems:", e.message);
  }
}
