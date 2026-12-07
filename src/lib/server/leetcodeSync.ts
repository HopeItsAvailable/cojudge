import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getLeetCodeIdBySlug, getSlugByLeetCodeId, parseLeetCodeId } from '$lib/server/leetcodeMap';
import { getStateDir, importProgress, loadProgress, setProblemSolved } from '$lib/server/progress';

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

export const LANG_TO_EXT: Record<string, string> = {
	python: '.py',
	java: '.java',
	cpp: '.cpp',
	rust: '.rs',
	csharp: '.cs',
	go: '.go',
	typescript: '.ts',
	javascript: '.js',
	php: '.php'
};

export const EXT_TO_LANG: Record<string, string> = {
	'.py': 'python',
	'.java': 'java',
	'.cpp': 'cpp',
	'.cc': 'cpp',
	'.cxx': 'cpp',
	'.rs': 'rust',
	'.cs': 'csharp',
	'.go': 'go',
	'.ts': 'typescript',
	'.js': 'javascript',
	'.php': 'php'
};

export const COJUDGE_TO_LEETCODE_LANG: Record<string, string> = {
	python: 'python3',
	java: 'java',
	cpp: 'cpp',
	rust: 'rust',
	csharp: 'csharp',
	go: 'golang',
	typescript: 'typescript',
	javascript: 'javascript',
	php: 'php'
};

export function normalizeLanguage(rawLang: unknown): string {
	const cleaned = String(rawLang ?? '').trim().toLowerCase();
	switch (cleaned) {
		case 'py':
		case 'python':
		case 'python3':
			return 'python';
		case 'java':
			return 'java';
		case 'c++':
		case 'cpp':
		case 'cc':
			return 'cpp';
		case 'rs':
		case 'rust':
			return 'rust';
		case 'cs':
		case 'c#':
		case 'csharp':
			return 'csharp';
		case 'go':
		case 'golang':
			return 'go';
		case 'ts':
		case 'typescript':
			return 'typescript';
		case 'js':
		case 'javascript':
			return 'javascript';
		case 'php':
			return 'php';
		default:
			return cleaned || 'python';
	}
}

export function langToExt(lang: string): string {
	const normalized = normalizeLanguage(lang);
	return LANG_TO_EXT[normalized] ?? '.txt';
}

export function extToLang(ext: string): string {
	return EXT_TO_LANG[String(ext || '').toLowerCase()] ?? 'plaintext';
}

export function toLeetCodeLang(lang: string): string {
	const normalized = normalizeLanguage(lang);
	return COJUDGE_TO_LEETCODE_LANG[normalized] ?? normalized;
}

export function getWorkspaceDir(): string {
	const override =
		(process.env.COJUDGE_WORKSPACE_DIR || '').trim() ||
		(process.env.COJUDGE_WORKSPACE || '').trim();
	if (override) return path.resolve(override);
	return path.join(os.homedir(), 'dev', 'leetcode');
}

export function getPushQueueFile(): string {
	const override = (process.env.COJUDGE_PUSH_QUEUE_FILE || '').trim();
	if (override) return path.resolve(override);
	return path.join(getStateDir(), 'push-queue.json');
}

export function sanitizeSlug(raw: unknown): string | null {
	const cleaned = String(raw ?? '').trim().toLowerCase();
	if (!cleaned) return null;
	const lcId = parseLeetCodeId(cleaned);
	if (lcId) {
		const mapped = getSlugByLeetCodeId(lcId);
		if (mapped && SAFE_SLUG_RE.test(mapped)) return mapped;
	}
	const bare = cleaned.includes('/') ? cleaned.slice(cleaned.lastIndexOf('/') + 1) : cleaned;
	if (!SAFE_SLUG_RE.test(bare)) return null;
	return bare;
}

export function buildSolutionFilename(
	slug: string,
	lang: string,
	leetcodeId?: number | null
): string {
	const safeSlug = sanitizeSlug(slug);
	if (!safeSlug) throw new Error(`Invalid problem slug: ${slug}`);
	const id = leetcodeId ?? getLeetCodeIdBySlug(safeSlug);
	const ext = langToExt(lang);
	return id ? `${id}_${safeSlug}${ext}` : `${safeSlug}${ext}`;
}

export function parseSolutionFilename(fileName: string): {
	slug: string;
	leetcodeId: number | null;
	lang: string;
	ext: string;
} | null {
	const base = path.basename(fileName);
	const ext = path.extname(base).toLowerCase();
	const lang = EXT_TO_LANG[ext];
	if (!lang) return null;

	const stem = base.slice(0, -ext.length);
	const numbered = stem.match(/^(\d+)[_-]([a-z0-9-]+)$/i);
	if (numbered) {
		const leetcodeId = Number.parseInt(numbered[1], 10);
		const slug = numbered[2].toLowerCase();
		if (SAFE_SLUG_RE.test(slug)) {
			return { slug, leetcodeId, lang, ext };
		}
	}

	const slug = stem.toLowerCase();
	if (SAFE_SLUG_RE.test(slug)) {
		return { slug, leetcodeId: getLeetCodeIdBySlug(slug), lang, ext };
	}

	return null;
}

function resolveSafeWorkspacePath(fileName: string): string {
	const workspaceDir = getWorkspaceDir();
	const base = path.basename(fileName);
	if (!base || base !== fileName || base === '.' || base === '..' || base.includes('\0')) {
		throw new Error(`Invalid workspace filename: ${fileName}`);
	}
	const resolved = path.resolve(workspaceDir, base);
	const rel = path.relative(workspaceDir, resolved);
	if (rel.startsWith('..') || path.isAbsolute(rel)) {
		throw new Error(`Workspace path escapes workspace root: ${fileName}`);
	}
	return resolved;
}

export interface PulledSolutionInput {
	slug: string;
	lang: string;
	code: string;
	timestamp?: number | string;
	leetcodeId?: number;
}

export interface PullSyncPayload {
	solvedSlugs?: string[];
	solutions?: PulledSolutionInput[];
	overwrite?: boolean;
}

function normalizeTimestampMs(raw: unknown): number | null {
	if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
		// LeetCode submission timestamps are Unix seconds; convert to ms when < 1e12.
		return raw < 1e12 ? raw * 1000 : raw;
	}
	if (typeof raw === 'string' && raw.trim()) {
		const num = Number(raw.trim());
		if (Number.isFinite(num) && num > 0) {
			return num < 1e12 ? num * 1000 : num;
		}
		const parsed = Date.parse(raw);
		if (Number.isFinite(parsed) && parsed > 0) return parsed;
	}
	return null;
}

export function handlePullSync(payload: PullSyncPayload) {
	if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
		throw new Error('Pull payload must be a JSON object.');
	}

	const rawSlugs = Array.isArray(payload.solvedSlugs) ? payload.solvedSlugs : [];
	const rawSolutions = Array.isArray(payload.solutions) ? payload.solutions : [];
	const overwrite = payload.overwrite === true;

	const slugSet = new Set<string>();
	for (const raw of rawSlugs) {
		const s = sanitizeSlug(raw);
		if (s) slugSet.add(s);
	}
	for (const sol of rawSolutions) {
		if (sol && typeof sol === 'object') {
			const s = sanitizeSlug(sol.slug);
			if (s) slugSet.add(s);
		}
	}

	const before = loadProgress();
	const beforeSet = new Set(before.solvedSlugs);
	const progressResult =
		slugSet.size > 0
			? importProgress({ solvedSlugs: [...slugSet] }, { replace: false }).progress
			: before;

	let newlySolvedCount = 0;
	for (const slug of slugSet) {
		if (!beforeSet.has(slug)) newlySolvedCount++;
	}

	const workspaceDir = getWorkspaceDir();
	const written: Array<{ slug: string; lang: string; fileName: string; filePath: string }> = [];
	const skipped: Array<{ slug: string; lang: string; fileName: string; filePath: string; reason: string }> = [];
	const unchanged: Array<{ slug: string; lang: string; fileName: string; filePath: string }> = [];

	if (rawSolutions.length > 0) {
		fs.mkdirSync(workspaceDir, { recursive: true });
	}

	for (const sol of rawSolutions) {
		if (!sol || typeof sol !== 'object') continue;
		const slug = sanitizeSlug(sol.slug);
		const code = typeof sol.code === 'string' ? sol.code : '';
		if (!slug || !code.trim()) continue;

		const lang = normalizeLanguage(sol.lang);
		const lcId =
			typeof sol.leetcodeId === 'number' && Number.isInteger(sol.leetcodeId) && sol.leetcodeId > 0
				? sol.leetcodeId
				: getLeetCodeIdBySlug(slug);
		const fileName = buildSolutionFilename(slug, lang, lcId);
		const filePath = resolveSafeWorkspacePath(fileName);
		const remoteTsMs = normalizeTimestampMs(sol.timestamp);

		if (fs.existsSync(filePath)) {
			const existingContent = fs.readFileSync(filePath, 'utf8');
			if (existingContent === code) {
				unchanged.push({ slug, lang, fileName, filePath });
				continue;
			}
			if (!overwrite) {
				const stat = fs.statSync(filePath);
				// Protect local edits: skip if local file is newer or remote timestamp is unknown.
				if (remoteTsMs === null || stat.mtimeMs >= remoteTsMs) {
					skipped.push({
						slug,
						lang,
						fileName,
						filePath,
						reason: remoteTsMs === null ? 'local-file-exists' : 'local-newer'
					});
					continue;
				}
			}
		}

		fs.writeFileSync(filePath, code, 'utf8');
		if (remoteTsMs !== null) {
			try {
				const ts = new Date(remoteTsMs);
				fs.utimesSync(filePath, ts, ts);
			} catch {
				// Ignore utimes failure on restricted filesystems.
			}
		}
		written.push({ slug, lang, fileName, filePath });
	}

	return {
		ok: true,
		mergedSolvedCount: slugSet.size,
		newlySolvedCount,
		totalSolvedCount: progressResult.solvedSlugs.length,
		workspaceDir,
		written,
		skipped,
		unchanged,
		progress: progressResult
	};
}

export interface PushQueueItem {
	id: string;
	slug: string;
	leetcodeId: number | null;
	lang: string;
	leetcodeLang: string;
	fileName: string;
	filePath: string | null;
	code: string;
	queuedAt: string;
	status: 'queued';
}

export function loadPushQueue(): PushQueueItem[] {
	const file = getPushQueueFile();
	if (!fs.existsSync(file)) return [];
	try {
		const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
		const list = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
		return list.filter(
			(item: unknown): item is PushQueueItem =>
				Boolean(item) &&
				typeof item === 'object' &&
				typeof (item as PushQueueItem).slug === 'string' &&
				typeof (item as PushQueueItem).code === 'string'
		);
	} catch {
		return [];
	}
}

export function savePushQueue(items: PushQueueItem[]): PushQueueItem[] {
	const file = getPushQueueFile();
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const payload = JSON.stringify({ items, updatedAt: new Date().toISOString() }, null, 2) + '\n';
	const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
	try {
		fs.writeFileSync(tmp, payload, 'utf8');
		fs.renameSync(tmp, file);
	} catch {
		try {
			fs.rmSync(tmp, { force: true });
		} catch {}
		fs.writeFileSync(file, payload, 'utf8');
	}
	return items;
}

export function findWorkspaceSolutionForSlug(
	slug: string,
	preferredLang?: string
): { fileName: string; filePath: string; lang: string; code: string; leetcodeId: number | null } | null {
	const workspaceDir = getWorkspaceDir();
	if (!fs.existsSync(workspaceDir)) return null;

	const safeSlug = sanitizeSlug(slug);
	if (!safeSlug) return null;
	const normLang = preferredLang ? normalizeLanguage(preferredLang) : null;

	const matches: Array<{
		fileName: string;
		filePath: string;
		lang: string;
		leetcodeId: number | null;
		mtimeMs: number;
	}> = [];

	for (const entry of fs.readdirSync(workspaceDir, { withFileTypes: true })) {
		if (!entry.isFile()) continue;
		const parsed = parseSolutionFilename(entry.name);
		if (!parsed || parsed.slug !== safeSlug) continue;
		if (normLang && parsed.lang !== normLang) continue;
		const fullPath = path.join(workspaceDir, entry.name);
		try {
			const stat = fs.statSync(fullPath);
			matches.push({
				fileName: entry.name,
				filePath: fullPath,
				lang: parsed.lang,
				leetcodeId: parsed.leetcodeId,
				mtimeMs: stat.mtimeMs
			});
		} catch {
			// Skip unreadable file
		}
	}

	if (matches.length === 0) return null;
	matches.sort((a, b) => b.mtimeMs - a.mtimeMs);
	const best = matches[0];
	return {
		fileName: best.fileName,
		filePath: best.filePath,
		lang: best.lang,
		leetcodeId: best.leetcodeId,
		code: fs.readFileSync(best.filePath, 'utf8')
	};
}

export interface EnqueuePushPayload {
	slug: string;
	leetcodeId?: number | null;
	lang?: string;
	code?: string;
	fileName?: string;
	filePath?: string;
}

export function enqueuePushCandidate(payload: EnqueuePushPayload): {
	item: PushQueueItem;
	queue: PushQueueItem[];
} {
	if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
		throw new Error('Push queue payload must be a JSON object.');
	}

	const slug = sanitizeSlug(payload.slug);
	if (!slug) {
		throw new Error('A valid problem slug or LeetCode ID is required.');
	}

	let code = typeof payload.code === 'string' ? payload.code : '';
	let lang = payload.lang ? normalizeLanguage(payload.lang) : '';
	let fileName = typeof payload.fileName === 'string' ? path.basename(payload.fileName) : '';
	let filePath: string | null = typeof payload.filePath === 'string' ? payload.filePath : null;
	let leetcodeId =
		typeof payload.leetcodeId === 'number' && Number.isInteger(payload.leetcodeId) && payload.leetcodeId > 0
			? payload.leetcodeId
			: getLeetCodeIdBySlug(slug);

	if (!code) {
		if (fileName) {
			const resolved = resolveSafeWorkspacePath(fileName);
			if (fs.existsSync(resolved)) {
				code = fs.readFileSync(resolved, 'utf8');
				filePath = resolved;
				if (!lang) lang = extToLang(path.extname(resolved));
			}
		}
		if (!code) {
			const found = findWorkspaceSolutionForSlug(slug, lang || undefined);
			if (found) {
				code = found.code;
				lang = lang || found.lang;
				fileName = found.fileName;
				filePath = found.filePath;
				leetcodeId = leetcodeId ?? found.leetcodeId;
			}
		}
	}

	if (!code.trim()) {
		throw new Error(`No solution code provided or found in workspace for '${slug}'.`);
	}

	if (!lang && filePath) {
		lang = extToLang(path.extname(filePath));
	}
	lang = normalizeLanguage(lang || 'python');
	if (!fileName) {
		fileName = buildSolutionFilename(slug, lang, leetcodeId);
	}

	const item: PushQueueItem = {
		id: `${slug}:${lang}`,
		slug,
		leetcodeId,
		lang,
		leetcodeLang: toLeetCodeLang(lang),
		fileName,
		filePath,
		code,
		queuedAt: new Date().toISOString(),
		status: 'queued'
	};

	const queue = loadPushQueue().filter((entry) => entry.id !== item.id);
	queue.unshift(item);
	savePushQueue(queue);

	return { item, queue };
}

export function completePushCandidate(params: {
	id?: string;
	slug?: string;
	lang?: string;
	verdict?: string;
}): { removed: boolean; queue: PushQueueItem[] } {
	const queue = loadPushQueue();
	const targetSlug = params.slug ? sanitizeSlug(params.slug) : null;
	const targetLang = params.lang ? normalizeLanguage(params.lang) : null;

	const next = queue.filter((entry) => {
		if (params.id && entry.id === params.id) return false;
		if (targetSlug && entry.slug === targetSlug && (!targetLang || entry.lang === targetLang)) {
			return false;
		}
		return true;
	});

	const removed = next.length !== queue.length;
	if (removed) savePushQueue(next);

	if (targetSlug && String(params.verdict || '').toLowerCase() === 'accepted') {
		try {
			setProblemSolved(targetSlug, true);
		} catch {
			// Best-effort progress sync
		}
	}

	return { removed, queue: next };
}

export function getPushCandidates() {
	const workspaceDir = getWorkspaceDir();
	const queued = loadPushQueue();
	const queuedIds = new Set(queued.map((q) => q.id));
	const progress = loadProgress();
	const solvedSet = new Set(progress.solvedSlugs);

	const workspace: Array<{
		id: string;
		slug: string;
		leetcodeId: number | null;
		lang: string;
		leetcodeLang: string;
		fileName: string;
		filePath: string;
		code: string;
		updatedAt: string;
		solved: boolean;
		queued: boolean;
	}> = [];

	if (fs.existsSync(workspaceDir)) {
		for (const entry of fs.readdirSync(workspaceDir, { withFileTypes: true })) {
			if (!entry.isFile()) continue;
			const parsed = parseSolutionFilename(entry.name);
			if (!parsed) continue;
			const fullPath = path.join(workspaceDir, entry.name);
			try {
				const stat = fs.statSync(fullPath);
				const code = fs.readFileSync(fullPath, 'utf8');
				const id = `${parsed.slug}:${parsed.lang}`;
				workspace.push({
					id,
					slug: parsed.slug,
					leetcodeId: parsed.leetcodeId,
					lang: parsed.lang,
					leetcodeLang: toLeetCodeLang(parsed.lang),
					fileName: entry.name,
					filePath: fullPath,
					code,
					updatedAt: new Date(stat.mtimeMs).toISOString(),
					solved: solvedSet.has(parsed.slug),
					queued: queuedIds.has(id)
				});
			} catch {
				// Skip unreadable files
			}
		}
	}

	workspace.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

	return {
		queued,
		workspace,
		workspaceDir
	};
}

export function readWorkspaceFile(fileName: string) {
	const resolved = resolveSafeWorkspacePath(fileName);
	if (!fs.existsSync(resolved)) return null;
	const stat = fs.statSync(resolved);
	if (!stat.isFile()) return null;
	const content = fs.readFileSync(resolved, 'utf8');
	const lang = extToLang(path.extname(resolved));
	return {
		fileName: path.basename(resolved),
		filePath: resolved,
		lang,
		content,
		mtimeMs: stat.mtimeMs
	};
}

export function writeWorkspaceFile(fileName: string, content: string, { overwrite = false } = {}) {
	const resolved = resolveSafeWorkspacePath(fileName);
	fs.mkdirSync(path.dirname(resolved), { recursive: true });
	const existed = fs.existsSync(resolved);
	if (existed && !overwrite) {
		return {
			created: false,
			fileName: path.basename(resolved),
			filePath: resolved,
			content: fs.readFileSync(resolved, 'utf8')
		};
	}
	fs.writeFileSync(resolved, content, 'utf8');
	return {
		created: !existed,
		fileName: path.basename(resolved),
		filePath: resolved,
		content
	};
}
