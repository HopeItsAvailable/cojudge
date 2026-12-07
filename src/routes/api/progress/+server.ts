import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { loadProgress, updateProgress } from '$lib/server/progress';

export const GET: RequestHandler = async () => {
	return json(loadProgress());
};

export const POST: RequestHandler = async ({ request }) => {
	try {
		const body = await request.json();
		const updated = updateProgress(body);
		return json(updated);
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Invalid progress update payload.';
		return json({ error: message }, { status: 400 });
	}
};
