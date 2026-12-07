const CORS_API_PREFIXES = ['/api/leetcode-sync', '/api/progress'];

const ALLOWED_EXTENSION_ORIGIN_RE =
	/^(?:chrome-extension:\/\/[a-z0-9]+|moz-extension:\/\/[a-z0-9-]+)$/i;

function getConfiguredAllowedOrigins(): Set<string> {
	const raw = (process.env.COJUDGE_ALLOWED_ORIGINS || '').trim();
	if (!raw) return new Set();
	return new Set(
		raw
			.split(',')
			.map((entry) => entry.trim().replace(/\/+$/, ''))
			.filter(Boolean)
	);
}

export function isAllowedSyncOrigin(origin: string | null): boolean {
	if (!origin) return false;
	const normalized = origin.trim().replace(/\/+$/, '');
	if (!normalized) return false;
	if (ALLOWED_EXTENSION_ORIGIN_RE.test(normalized)) return true;
	return getConfiguredAllowedOrigins().has(normalized);
}

export function isCorsRoute(pathname: string): boolean {
	return CORS_API_PREFIXES.some(
		(prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
	);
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
