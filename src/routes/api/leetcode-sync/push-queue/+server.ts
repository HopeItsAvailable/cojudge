import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	completePushCandidate,
	enqueuePushCandidate,
	loadPushQueue
} from '$lib/server/leetcodeSync';

export const GET: RequestHandler = async () => {
	return json({ items: loadPushQueue() });
};

export const POST: RequestHandler = async ({ request }) => {
	try {
		const body = await request.json();
		if (body && typeof body === 'object' && body.action === 'complete') {
			const res = completePushCandidate({
				id: typeof body.id === 'string' ? body.id : undefined,
				slug: typeof body.slug === 'string' ? body.slug : undefined,
				lang: typeof body.lang === 'string' ? body.lang : undefined,
				verdict: typeof body.verdict === 'string' ? body.verdict : undefined
			});
			return json({ ok: true, ...res });
		}
		const result = enqueuePushCandidate(body);
		return json({ ok: true, ...result });
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Invalid push queue request.';
		return json({ ok: false, error: message }, { status: 400 });
	}
};

export const DELETE: RequestHandler = async ({ url }) => {
	const id = url.searchParams.get('id') ?? undefined;
	const slug = url.searchParams.get('slug') ?? undefined;
	const lang = url.searchParams.get('lang') ?? undefined;
	const res = completePushCandidate({ id, slug, lang });
	return json({ ok: true, ...res });
};
