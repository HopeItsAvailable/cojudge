const CORS_API_PREFIXES = [
	'/api/leetcode-sync',
	'/api/progress',
	'/api/problems/',
	'/api/workspace/'
];

const ALLOWED_ORIGIN_RE =
	/^(?:chrome-extension:\/\/[a-z0-9]+|moz-extension:\/\/[a-z0-9-]+|https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)$/i;

export function isAllowedSyncOrigin(origin: string | null): boolean {
	if (!origin) return false;
	return ALLOWED_ORIGIN_RE.test(origin);
}

export function isCorsRoute(pathname: string): boolean {
	return CORS_API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

export function applyCorsHeaders(headers: Headers, origin: string): void {
	headers.set('Access-Control-Allow-Origin', origin);
	headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
	headers.set('Access-Control-Allow-Headers', 'Content-Type');
	headers.set('Vary', 'Origin');
}

export async function handleSyncCors(
	request: Request,
	url: URL,
	resolve: () => Response | Promise<Response>
): Promise<Response> {
	const origin = request.headers.get('origin');
	const corsEnabled = isCorsRoute(url.pathname) && isAllowedSyncOrigin(origin);

	if (request.method === 'OPTIONS' && corsEnabled && origin) {
		const headers = new Headers();
		applyCorsHeaders(headers, origin);
		return new Response(null, { status: 204, headers });
	}

	const response = await resolve();
	if (corsEnabled && origin) {
		const cloned = new Headers(response.headers);
		applyCorsHeaders(cloned, origin);
		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers: cloned
		});
	}

	return response;
}
