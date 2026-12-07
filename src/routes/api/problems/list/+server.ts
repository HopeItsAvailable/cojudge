import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import fs from 'node:fs/promises';
import {
	ensureUserContentSeeded,
	listProblemSlugs,
	resolveCourseFileSync,
	resolveProblemFile
} from '$lib/server/contentPaths';
import {
	fuzzySearchProblems,
	getLeetCodeIdBySlug,
	stripTitleNumber
} from '$lib/server/leetcodeMap';
import { loadProgress } from '$lib/server/progress';

export const GET: RequestHandler = async ({ url }) => {
	await ensureUserContentSeeded();
	const filterRaw = (url.searchParams.get('filter') || '').trim();
	const filter = filterRaw.toLowerCase();

	const slugs = await listProblemSlugs();
	const progress = loadProgress();
	const solvedSet = new Set(progress.solvedSlugs);

	let courseFilterSet: Set<string> | null = null;
	if (filter === 'blind75' || filter === 'nc150' || filter === 'neetcode150') {
		const courseId = filter === 'blind75' ? 'blind75' : 'nc150';
		try {
			const info = JSON.parse(await fs.readFile(resolveCourseFileSync(courseId, 'courseinfo.json'), 'utf8'));
			const map = info['problems-of-category'] || {};
			courseFilterSet = new Set<string>();
			for (const list of Object.values(map)) {
				if (Array.isArray(list)) {
					for (const s of list) courseFilterSet.add(String(s));
				}
			}
		} catch {
			courseFilterSet = null;
		}
	}

	const all = await Promise.all(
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
				leetcodeId: getLeetCodeIdBySlug(id),
				title,
				difficulty,
				solved: solvedSet.has(id) || solvedSet.has(bare)
			};
		})
	);

	all.sort((a, b) => {
		const aId = a.leetcodeId ?? Number.MAX_SAFE_INTEGER;
		const bId = b.leetcodeId ?? Number.MAX_SAFE_INTEGER;
		if (aId !== bId) return aId - bId;
		return a.slug.localeCompare(b.slug);
	});

	let filtered = all;
	if (courseFilterSet) {
		filtered = all.filter((p) => courseFilterSet!.has(p.id) || courseFilterSet!.has(p.slug));
	} else if (filter === 'solved' || filter === 'done') {
		filtered = all.filter((p) => p.solved);
	} else if (filter === 'unsolved' || filter === 'todo') {
		filtered = all.filter((p) => !p.solved);
	} else if (filter === 'easy' || filter === 'medium' || filter === 'hard') {
		filtered = all.filter((p) => p.difficulty.toLowerCase() === filter);
	} else if (filter) {
		filtered = fuzzySearchProblems(filterRaw, all, { limit: 100 });
	}

	const solvedCount = all.filter((p) => p.solved).length;
	return json({
		total: all.length,
		solvedCount,
		filter: filterRaw || null,
		problems: filtered
	});
};
