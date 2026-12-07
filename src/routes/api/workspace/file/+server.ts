import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { readWorkspaceFile, writeWorkspaceFile } from '$lib/server/leetcodeSync';

export const GET: RequestHandler = async ({ url }) => {
	const name = (url.searchParams.get('name') || '').trim();
	if (!name) {
		return json({ error: 'Missing required "name" query parameter.' }, { status: 400 });
	}
	try {
		const file = readWorkspaceFile(name);
		if (!file) {
			return json({ error: `Workspace file '${name}' not found.` }, { status: 404 });
		}
		return json(file);
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Invalid workspace filename.';
		return json({ error: message }, { status: 400 });
	}
};

export const POST: RequestHandler = async ({ request }) => {
	try {
		const body = await request.json();
		const name = typeof body?.name === 'string' ? body.name.trim() : '';
		const content = typeof body?.content === 'string' ? body.content : '';
		const overwrite = body?.overwrite === true;
		if (!name) {
			return json({ error: 'Missing required "name" field.' }, { status: 400 });
		}
		const result = writeWorkspaceFile(name, content, { overwrite });
		return json({ ok: true, ...result });
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Failed to write workspace file.';
		return json({ ok: false, error: message }, { status: 400 });
	}
};
