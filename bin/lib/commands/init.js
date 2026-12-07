import fs from "fs";
import path from "path";
import { getParam } from "../utils.js";
import {
  ensureUserContentSeededSync,
  resolveProblemDirSync,
  resolveProblemFileSync,
} from "../contentPaths.js";
import {
  extractTargetFromArgs,
  getWorkspaceDir,
  getWorkspaceSolutionFileName,
  normalizeLangName,
  resolveProblemTarget,
} from "../problemResolver.js";

export function handleInit(argsToUse) {
  ensureUserContentSeededSync();
  const { mode, query } = extractTargetFromArgs(argsToUse, 1);

  if (!query || query === "-h" || query === "--help") {
    console.error(
      "Usage: cojudge init <lc-id|slug|--id <num>|--name <query>> [--lang <language>] [--output <filename>] [--workspace]",
    );
    process.exit(1);
  }

  let resolved;
  try {
    resolved = resolveProblemTarget(query, { mode });
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exitCode = 1;
    return;
  }

  if (!resolved || !resolved.installed) {
    console.error(`Error: ${resolved?.error || `Problem '${query}' not found.`}`);
    process.exit(1);
  }

  const slug = resolved.id;
  const problemsPath = resolveProblemDirSync(slug);
  if (!fs.existsSync(problemsPath)) {
    console.error(`Error: Problem slug '${slug}' not found.`);
    process.exit(1);
  }

  const metadataPath = resolveProblemFileSync(slug, "metadata.json");
  let metadata;
  try {
    metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));
  } catch {
    console.error(`Error: Could not read metadata for problem '${slug}'.`);
    process.exit(1);
  }

  const rawLang = getParam(argsToUse, "--lang");
  const availableLangs = Object.keys(metadata.starterCode || {});

  if (!rawLang) {
    console.log(`Please specify a language using --lang <language>`);
    console.log(`Available languages for '${slug}': ${availableLangs.join(", ")}`);
    process.exit(1);
  }

  const lang = normalizeLangName(rawLang);
  const starterCode = metadata.starterCode && metadata.starterCode[lang];
  if (starterCode === undefined) {
    console.error(
      `Error: Language '${rawLang}' not available for '${slug}'. Available: ${availableLangs.join(", ")}`,
    );
    process.exit(1);
  }

  const extMap = {
    java: ".java",
    python: ".py",
    cpp: ".cpp",
    rust: ".rs",
    csharp: ".cs",
    go: ".go",
    typescript: ".ts",
    php: ".php",
  };

  const extension = extMap[lang] || ".txt";
  let defaultFilename = `solution${extension}`;
  if (["java", "cpp", "csharp", "go", "typescript"].includes(lang)) {
    defaultFilename = `Solution${extension}`;
  }

  const useWorkspace = argsToUse.includes("--workspace");
  let outputFilename = getParam(argsToUse, "--output") || getParam(argsToUse, "-o");
  if (!outputFilename) {
    if (useWorkspace) {
      const workspaceDir = getWorkspaceDir();
      fs.mkdirSync(workspaceDir, { recursive: true });
      outputFilename = path.join(
        workspaceDir,
        getWorkspaceSolutionFileName(slug, lang, resolved.leetcodeId),
      );
    } else {
      outputFilename = defaultFilename;
    }
  }

  if (fs.existsSync(outputFilename)) {
    console.error(`Error: File '${outputFilename}' already exists. Refusing to overwrite.`);
    process.exit(1);
  }

  try {
    fs.mkdirSync(path.dirname(path.resolve(outputFilename)), { recursive: true });
    fs.writeFileSync(outputFilename, starterCode, "utf8");
    const idLabel = resolved.leetcodeId ? `#${resolved.leetcodeId} ` : "";
    console.log(`Initialized ${idLabel}'${slug}' in ${outputFilename}`);
  } catch (e) {
    console.error(`Error: Could not write to file '${outputFilename}': ${e.message}`);
    process.exit(1);
  }
}
