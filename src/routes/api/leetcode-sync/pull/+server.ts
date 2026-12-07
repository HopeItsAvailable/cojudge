import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { handlePullSync } from '$lib/server/leetcodeSync';

export const POST: RequestHandler = async ({ request }) => {
	try {
		const body = await request.json();
		const result = handlePullSync(body);
		return json(result);
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Failed to process LeetCode pull sync.';
		return json({ ok: false, error: message }, { status: 400 });
	}
};
