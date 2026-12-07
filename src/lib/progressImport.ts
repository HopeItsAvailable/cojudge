import type { ProgressData } from '$lib/progressBackup';

export type ClientImportFormat =
	| 'cojudge-backup'
	| 'user-checkboxes'
	| 'solvedSlugs'
	| 'slug-array'
	| 'slug-list';

export type ParsedClientImport = {
	data: ProgressData;
	format: ClientImportFormat;
	solvedSlugs: string[];
	rawText: string;
	isProgressOnly: boolean;
};

const SLUG_OR_ID_RE = /^(?:#?\d+|[a-z0-9][a-z0-9/-]*)$/i;

function cleanSlugEntry(raw: unknown): string | null {
	const cleaned = String(raw ?? '')
		.trim()
		.replace(/^[-*•]\s*/, '')
		.replace(/^\[[xX\s]\]\s*/, '')
		.trim();
	if (!cleaned || cleaned.includes('..')) return null;
	if (!SLUG_OR_ID_RE.test(cleaned)) return null;
	return cleaned.toLowerCase();
}

function extractCheckboxesFromRecord(record: Record<string, unknown>): Record<string, boolean> {
	const result: Record<string, boolean> = {};
	for (const [key, value] of Object.entries(record)) {
		const k = key.trim();
		if (!k) continue;
		if (value === true || value === 'true') {
			result[k] = true;
		} else if (value === false || value === 'false') {
			result[k] = false;
		}
	}
	return result;
}

/**
 * Parse a progress import file (JSON or plain text) into a normalized Cojudge
 * ProgressData payload. Supports:
 * - Full Cojudge backup JSON (including `user-checkboxes`, `solutions`, `files`, etc.)
 * - `{ "user-checkboxes": { slug: true } }`
 * - `{ "solvedSlugs": [...] }` (or `{ "solved": [...] }`)
 * - JSON array of slugs `["two-sum", "3sum"]`
 * - Plain newline-separated (or comma-separated) list of problem slugs / IDs
 */
export function parseClientProgressImport(rawText: string): ParsedClientImport {
	const trimmed = String(rawText ?? '').trim();
	if (!trimmed) {
		throw new Error('Import file is empty.');
	}

	if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
		let parsed: unknown;
		try {
			parsed = JSON.parse(trimmed);
		} catch (err: unknown) {
			const msg = err instanceof Error ? err.message : String(err);
			throw new Error(`Invalid JSON: ${msg}`);
		}

		if (Array.isArray(parsed)) {
			const slugs = [...new Set(parsed.map(cleanSlugEntry).filter((s): s is string => Boolean(s)))];
			const checkboxes = Object.fromEntries(slugs.map((s) => [s, true]));
			return {
				data: { 'user-checkboxes': checkboxes },
				format: 'slug-array',
				solvedSlugs: slugs,
				rawText: trimmed,
				isProgressOnly: true
			};
		}

		if (!parsed || typeof parsed !== 'object') {
			throw new Error('Invalid JSON structure.');
		}

		const obj = { ...(parsed as Record<string, unknown>) };
		const hasCheckboxes =
			'user-checkboxes' in obj &&
			obj['user-checkboxes'] !== null &&
			typeof obj['user-checkboxes'] === 'object' &&
			!Array.isArray(obj['user-checkboxes']);
		const hasSolvedSlugs = Array.isArray(obj.solvedSlugs);
		const hasSolvedAlias = Array.isArray(obj.solved);

		const mergedCheckboxes: Record<string, boolean> = hasCheckboxes
			? extractCheckboxesFromRecord(obj['user-checkboxes'] as Record<string, unknown>)
			: {};

		const slugListSource = hasSolvedSlugs
			? (obj.solvedSlugs as unknown[])
			: hasSolvedAlias
				? (obj.solved as unknown[])
				: [];

		for (const item of slugListSource) {
			const slug = cleanSlugEntry(item);
			if (slug && mergedCheckboxes[slug] !== false) {
				mergedCheckboxes[slug] = true;
			}
		}

		if (hasCheckboxes || hasSolvedSlugs || hasSolvedAlias) {
			obj['user-checkboxes'] = mergedCheckboxes;
		}
		// Keep localStorage clean: canonical progress keys shouldn't pollute unrelated storage keys.
		delete obj.solvedSlugs;
		delete obj.solved;

		const nonMetaKeys = Object.keys(obj).filter(
			(k) => k !== 'user-checkboxes' && k !== 'updatedAt'
		);
		const isProgressOnly = nonMetaKeys.length === 0 && (hasCheckboxes || hasSolvedSlugs || hasSolvedAlias);
		const solvedSlugs = Object.entries(mergedCheckboxes)
			.filter(([, v]) => v === true)
			.map(([k]) => k)
			.sort();

		const format: ClientImportFormat = isProgressOnly
			? hasCheckboxes
				? 'user-checkboxes'
				: 'solvedSlugs'
			: 'cojudge-backup';

		if (isProgressOnly) {
			delete obj.updatedAt;
		}

		return {
			data: obj,
			format,
			solvedSlugs,
			rawText: trimmed,
			isProgressOnly
		};
	}

	// Plain newline- or comma-separated list of slugs / LeetCode IDs
	const slugs: string[] = [];
	for (const line of trimmed.split(/\r?\n/)) {
		const withoutComment = line.replace(/\s+#(?!\d+(?:\s*(?:$|,|#))).*$/, '').trim();
		if (!withoutComment || /^#(?!\d+(?:\s*(?:$|,)))/.test(withoutComment)) continue;
		for (const part of withoutComment.split(',')) {
			const slug = cleanSlugEntry(part);
			if (slug) slugs.push(slug);
		}
	}

	if (slugs.length === 0) {
		throw new Error('No valid problem slugs found in import file.');
	}

	const unique = [...new Set(slugs)].sort();
	const checkboxes = Object.fromEntries(unique.map((s) => [s, true]));
	return {
		data: { 'user-checkboxes': checkboxes },
		format: 'slug-list',
		solvedSlugs: unique,
		rawText: trimmed,
		isProgressOnly: true
	};
}
