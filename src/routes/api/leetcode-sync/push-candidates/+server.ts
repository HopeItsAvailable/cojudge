import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getPushCandidates } from '$lib/server/leetcodeSync';

export const GET: RequestHandler = async () => {
	return json(getPushCandidates());
};
