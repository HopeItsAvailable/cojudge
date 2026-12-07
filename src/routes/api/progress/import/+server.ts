import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { importProgress } from '$lib/server/progress';

export const POST: RequestHandler = async ({ request, url }) => {
	try {
		const contentType = (request.headers.get('content-type') || '').toLowerCase();
		const replaceFromQuery = url.searchParams.get('replace') === 'true' || url.searchParams.get('mode') === 'replace';

		let input: unknown;
		let replace = replaceFromQuery;

		if (contentType.includes('application/json')) {
			const body = await request.json();
			if (body && typeof body === 'object' && !Array.isArray(body)) {
				const obj = body as Record<string, unknown>;
				if (obj.replace === true || obj.mode === 'replace') replace = true;
				if (typeof obj.text === 'string') {
					input = obj.text;
				} else if ('data' in obj && obj.data !== undefined) {
					input = obj.data;
				} else {
					input = obj;
				}
			} else {
				input = body;
			}
		} else {
			input = await request.text();
		}

		const result = importProgress(input, { replace });
		return json({
			ok: true,
			format: result.format,
			importedCount: result.importedCount,
			importedSlugs: result.importedSlugs,
			...result.progress
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Failed to import progress.';
		return json({ ok: false, error: message }, { status: 400 });
	}
};
