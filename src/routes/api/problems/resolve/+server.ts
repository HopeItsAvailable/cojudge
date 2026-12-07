import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import fs from 'node:fs/promises';
import {
	ensureUserContentSeeded,
	listProblemSlugs,
	resolveProblemFile
} from '$lib/server/contentPaths';
import {
	fuzzySearchProblems,
	getLeetCodeIdBySlug,
	getSlugByLeetCodeId,
	parseLeetCodeId,
	stripTitleNumber
} from '$lib/server/leetcodeMap';
import { buildSolutionFilename, normalizeLanguage } from '$lib/server/leetcodeSync';

type CatalogEntry = {
	id: string;
	slug: string;
	title: string;
	difficulty: string;
	leetcodeId: number | null;
};

async function loadCatalog(): Promise<CatalogEntry[]> {
	await ensureUserContentSeeded();
	const slugs = await listProblemSlugs();
	const entries = await Promise.all(
		slugs.map(async (id) => {
			let title = id;
			let difficulty = 'Unknown';
			try {
				const raw = await fs.readFile(await resolveProblemFile(id, 'metadata.json'), 'utf8');
				const meta = JSON.parse(raw);
				title = stripTitleNumber(meta.title || id);
				difficulty = meta.difficulty || 'Unknown';
			} catch {
				// Use defaults
			}
			const bare = id.includes('/') ? id.slice(id.indexOf('/') + 1) : id;
			return {
				id,
				slug: bare,
				title,
				difficulty,
				leetcodeId: getLeetCodeIdBySlug(id)
			};
		})
	);
	return entries;
}

async function buildProblemResponse(id: string, langParam: string) {
	const metaPath = await resolveProblemFile(id, 'metadata.json');
	const meta = JSON.parse(await fs.readFile(metaPath, 'utf8'));
	const bare = id.includes('/') ? id.slice(id.indexOf('/') + 1) : id;
	const leetcodeId = getLeetCodeIdBySlug(id);
	const lang = normalizeLanguage(langParam || 'python');
	const starterCode = meta.starterCode || {};
	const suggestedFileName = buildSolutionFilename(bare, lang, leetcodeId);
	return {
		found: true,
		installed: true,
		id,
		slug: bare,
		leetcodeId,
		title: stripTitleNumber(meta.title || bare),
		difficulty: meta.difficulty || 'Unknown',
		link: meta.link || `https://leetcode.com/problems/${bare}/`,
		availableLanguages: Object.keys(starterCode),
		starterCode: starterCode[lang] ?? null,
		starterCodes: starterCode,
		testCases: meta.testCases || [],
		suggestedFileName
	};
}

export const GET: RequestHandler = async ({ url }) => {
	const q = (url.searchParams.get('q') || '').trim();
	const mode = (url.searchParams.get('mode') || 'auto').trim().toLowerCase();
	const lang = (url.searchParams.get('lang') || 'python').trim();

	if (!q) {
		return json({ found: false, error: 'Missing required "q" query parameter.' }, { status: 400 });
	}

	const catalog = await loadCatalog();
	const byId = new Map(catalog.map((e) => [e.id, e]));
	const byBare = new Map<string, CatalogEntry[]>();
	for (const entry of catalog) {
		const list = byBare.get(entry.slug) || [];
		list.push(entry);
		byBare.set(entry.slug, list);
	}

	const resolveInstalledBySlug = (slug: string): CatalogEntry | null => {
		if (byId.has(slug)) return byId.get(slug)!;
		const bareMatches = byBare.get(slug);
		if (bareMatches && bareMatches.length === 1) return bareMatches[0];
		return null;
	};

	// 1. Numeric LeetCode ID lookup (when mode is auto or id)
	const parsedId = parseLeetCodeId(q);
	if (parsedId && mode !== 'name') {
		const mappedSlug = getSlugByLeetCodeId(parsedId);
		if (!mappedSlug) {
			return json(
				{
					found: false,
					installed: false,
					leetcodeId: Number(parsedId),
					error: `Unknown LeetCode problem ID #${parsedId}.`
				},
				{ status: 404 }
			);
		}
		const installed = resolveInstalledBySlug(mappedSlug);
		if (!installed) {
			return json(
				{
					found: true,
					installed: false,
					id: mappedSlug,
					slug: mappedSlug,
					leetcodeId: Number(parsedId),
					suggestedFileName: buildSolutionFilename(mappedSlug, lang, Number(parsedId)),
					error: `LeetCode #${parsedId} (${mappedSlug}) is not installed locally. Install a pack like 'cojudge plugin install leetcode-1000'.`
				},
				{ status: 404 }
			);
		}
		return json(await buildProblemResponse(installed.id, lang));
	}

	// 2. Exact ID/slug match (when mode is auto)
	if (mode !== 'name') {
		const exact = resolveInstalledBySlug(q.toLowerCase());
		if (exact) {
			return json(await buildProblemResponse(exact.id, lang));
		}
	}

	// 3. Fuzzy name/slug search
	const matches = fuzzySearchProblems(q, catalog, { limit: 8 });
	if (matches.length === 0) {
		return json(
			{ found: false, installed: false, candidates: [], error: `No problem matching '${q}'.` },
			{ status: 404 }
		);
	}

	const top = matches[0];
	const resolved = await buildProblemResponse(top.id, lang);
	return json({
		...resolved,
		matchedBy: 'fuzzy',
		candidates: matches.map((m) => ({
			id: m.id,
			slug: m.slug,
			leetcodeId: m.leetcodeId,
			title: m.title,
			difficulty: m.difficulty,
			score: m.score
		}))
	});
};
