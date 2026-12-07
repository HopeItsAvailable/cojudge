import fs from "fs";
import path from "path";
import { getLangFromExt, getParam } from "../utils.js";
import { getStateDir } from "../progress.js";
import { getLeetCodeIdBySlug } from "../leetcodeMap.js";
import {
  extractTargetFromArgs,
  findExistingSolutionFile,
  isServerReachable,
  normalizeLangName,
  resolveProblemTarget,
} from "../problemResolver.js";

const TO_LEETCODE_LANG = {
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

function queueLocally(item) {
  const queueFile = path.join(getStateDir(), "push-queue.json");
  fs.mkdirSync(path.dirname(queueFile), { recursive: true });
  let existing = [];
  if (fs.existsSync(queueFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(queueFile, "utf8"));
      existing = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : [];
    } catch {}
  }
  const next = [item, ...existing.filter((x) => x.id !== item.id)];
  fs.writeFileSync(
    queueFile,
    JSON.stringify({ items: next, updatedAt: new Date().toISOString() }, null, 2) + "\n",
    "utf8",
  );
  return next;
}

export async function handlePush(argsToUse, PORT) {
  const { mode, query, fileArg } = extractTargetFromArgs(argsToUse, 1);

  if (!query || query === "-h" || query === "--help") {
    console.log(`
cojudge push - Queue a local solution for on-demand LeetCode submission via the browser extension

Usage:
  cojudge push <lc-id|slug> [file] [--lang <lang>]
  cojudge push --id <number> [file]
  cojudge push --name <query> [file]

Examples:
  cojudge push 424
  cojudge push two-sum ~/dev/leetcode/1_two-sum.py
  cojudge push --name "repeating char"
`);
    return;
  }

  let resolved;
  try {
    resolved = resolveProblemTarget(query, { mode });
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
    return;
  }

  if (!resolved || !resolved.found) {
    console.error(`Error: ${resolved?.error || `Problem '${query}' not found.`}`);
    process.exitCode = 1;
    return;
  }

  const slug = resolved.slug || resolved.id;
  const leetcodeId = resolved.leetcodeId ?? getLeetCodeIdBySlug(slug);
  const requestedLang = getParam(argsToUse, "--lang");

  let targetFilePath = fileArg ? path.resolve(fileArg) : null;
  let lang = requestedLang ? normalizeLangName(requestedLang) : null;

  if (targetFilePath) {
    if (!fs.existsSync(targetFilePath)) {
      console.error(`Error: File '${fileArg}' does not exist.`);
      process.exitCode = 1;
      return;
    }
    lang = lang || getLangFromExt(path.extname(targetFilePath));
  } else {
    const existing = findExistingSolutionFile(slug, leetcodeId, lang);
    if (!existing) {
      console.error(
        `Error: No local solution file found for '${slug}'. Pass a file path or save it in your workspace first.`,
      );
      process.exitCode = 1;
      return;
    }
    targetFilePath = existing.filePath;
    lang = lang || existing.lang;
  }

  const code = fs.readFileSync(targetFilePath, "utf8");
  if (!code.trim()) {
    console.error(`Error: File '${targetFilePath}' is empty.`);
    process.exitCode = 1;
    return;
  }

  const fileName = path.basename(targetFilePath);
  const normLang = normalizeLangName(lang);
  const payload = {
    slug,
    leetcodeId,
    lang: normLang,
    fileName,
    filePath: targetFilePath,
    code,
  };

  const reachable = await isServerReachable(PORT);
  if (reachable) {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/leetcode-sync/push-queue`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error(`Error: ${data.error || res.statusText}`);
      process.exitCode = 1;
      return;
    }
  } else {
    queueLocally({
      id: `${slug}:${normLang}`,
      slug,
      leetcodeId,
      lang: normLang,
      leetcodeLang: TO_LEETCODE_LANG[normLang] || normLang,
      fileName,
      filePath: targetFilePath,
      code,
      queuedAt: new Date().toISOString(),
      status: "queued",
    });
  }

  const idLabel = leetcodeId ? `#${leetcodeId} ` : "";
  console.log(`Queued ${idLabel}${slug} (${normLang}) from ${targetFilePath}`);
  console.log(`Click "Push" in the Cojudge LeetCode Sync extension to submit it on LeetCode.`);
}
