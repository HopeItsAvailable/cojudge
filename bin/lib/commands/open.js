import fs from "fs";
import path from "path";
import { getParam, getPIDs, getLangFromExt, openBrowser } from "../utils.js";
import { startServer } from "../server.js";
import { resolveProblemFileSync } from "../contentPaths.js";
import {
  extractTargetFromArgs,
  findExistingSolutionFile,
  getWorkspaceDir,
  getWorkspaceSolutionFileName,
  isServerReachable,
  normalizeLangName,
  openInVsCode,
  resolveProblemTarget,
} from "../problemResolver.js";

export async function handleOpen(argsToUse, PORT) {
  const { mode, query, fileArg } = extractTargetFromArgs(argsToUse, 1);

  if (!query || query === "-h" || query === "--help") {
    console.log(`
cojudge open - Open a problem in VS Code and synced Cojudge UI/visualizer

Usage:
  cojudge <lc-id|slug> [file] [--lang <lang>] [--no-vscode]
  cojudge open <lc-id|slug> [file] [--lang <lang>] [--no-vscode]
  cojudge --id <number> [--lang <lang>]
  cojudge --name <query> [--lang <lang>]

Examples:
  cojudge 424
  cojudge --id 424 --lang python
  cojudge --name "repeating char"
  cojudge open two-sum ~/dev/leetcode/1_two-sum.py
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

  if (!resolved || !resolved.installed) {
    console.error(`Error: ${resolved?.error || `Problem '${query}' not found.`}`);
    process.exitCode = 1;
    return;
  }

  const slug = resolved.id;
  const lcPrefix = resolved.leetcodeId ? `#${resolved.leetcodeId} ` : "";
  if (resolved.matchedBy === "fuzzy") {
    console.log(`Matched ${lcPrefix}${resolved.title} (${slug})`);
  }

  const requestedLang = getParam(argsToUse, "--lang");
  const noVscode = argsToUse.includes("--no-vscode");
  const noBrowser = argsToUse.includes("--no-browser");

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
    const existing = findExistingSolutionFile(slug, resolved.leetcodeId, lang);
    if (existing) {
      targetFilePath = existing.filePath;
      lang = existing.lang;
    } else {
      lang = lang || "python";
      const metaPath = resolveProblemFileSync(slug, "metadata.json");
      let starterCode = "";
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
        starterCode = meta.starterCode?.[lang] ?? "";
      } catch {}

      const workspaceDir = getWorkspaceDir();
      fs.mkdirSync(workspaceDir, { recursive: true });
      const fileName = getWorkspaceSolutionFileName(slug, lang, resolved.leetcodeId);
      targetFilePath = path.join(workspaceDir, fileName);
      if (!fs.existsSync(targetFilePath)) {
        fs.writeFileSync(targetFilePath, starterCode, "utf8");
        console.log(`Initialized ${targetFilePath}`);
      }
    }
  }

  if (!noVscode) {
    openInVsCode(targetFilePath);
    console.log(`Opened in VS Code: ${targetFilePath}`);
  }

  const workspaceDir = path.resolve(getWorkspaceDir());
  const isInsideWorkspace =
    path.dirname(path.resolve(targetFilePath)) === workspaceDir;

  let browserPath = `/problems/${slug}`;
  if (isInsideWorkspace) {
    browserPath += `?workspaceFile=${encodeURIComponent(path.basename(targetFilePath))}`;
  } else {
    const content = fs.readFileSync(targetFilePath, "utf8");
    const tabLang = getLangFromExt(path.extname(targetFilePath));
    browserPath += `?tabs=${encodeURIComponent(
      JSON.stringify([{ name: path.basename(targetFilePath), lang: tabLang, content }]),
    )}`;
  }

  if (noBrowser) {
    console.log(`Cojudge URL: http://localhost:${PORT}${browserPath}`);
    return;
  }

  const reachable = (await isServerReachable(PORT)) || getPIDs(PORT).length > 0;
  if (reachable) {
    openBrowser(PORT, browserPath);
    setTimeout(() => process.exit(0), 500);
  } else {
    startServer(PORT, () => openBrowser(PORT, browserPath));
  }
}
