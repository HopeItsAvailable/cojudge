import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
	buildLeetCodeProblemUrl,
	buildPopupPushList,
	buildPullPayload,
	computeClearPushedState,
	extractSlugFromProblemUrl,
	extractSolvedFromGraphql,
	extractSolvedFromRestProblems,
	formatSubmissionVerdict,
	isDismissedSyncedItem,
	mapCojudgeLangToLeetCode,
	mapLeetCodeLangToCojudge,
	normalizeServerUrl,
	pickLatestAcceptedSubmission
} from '../../extension/lib/sync-helpers.js';

const EXT_DIR = path.resolve(process.cwd(), 'extension');

function readPngDimensions(filePath: string): { width: number; height: number } {
	const buf = fs.readFileSync(filePath);
	// PNG magic header
	expect(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
	return {
		width: buf.readUInt32BE(16),
		height: buf.readUInt32BE(20)
	};
}

describe('MV3 browser extension manifest and assets', () => {
	it('has a valid Manifest V3 manifest with real assets and scoped permissions', () => {
		const manifestPath = path.join(EXT_DIR, 'manifest.json');
		expect(fs.existsSync(manifestPath)).toBe(true);
		const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

		expect(manifest.manifest_version).toBe(3);
		expect(manifest.background?.service_worker).toBe('background.js');
		expect(fs.existsSync(path.join(EXT_DIR, manifest.background.service_worker))).toBe(true);

		expect(manifest.action?.default_popup).toBe('popup.html');
		expect(fs.existsSync(path.join(EXT_DIR, manifest.action.default_popup))).toBe(true);

		// Verify all declared icons exist and match their declared pixel dimensions
		for (const [sizeStr, relPath] of Object.entries(manifest.icons as Record<string, string>)) {
			const size = Number(sizeStr);
			const iconAbs = path.join(EXT_DIR, relPath);
			expect(fs.existsSync(iconAbs), `Missing icon ${relPath}`).toBe(true);
			expect(readPngDimensions(iconAbs)).toEqual({ width: size, height: size });
		}

		// Scoped host permissions — never <all_urls>
		expect(manifest.permissions).toContain('declarativeNetRequestWithHostAccess');
		expect(manifest.host_permissions).toContain('https://leetcode.com/*');
		expect(manifest.host_permissions).toContain('http://localhost:5375/*');
		expect(manifest.host_permissions).not.toContain('<all_urls>');
		expect(manifest.content_scripts).toBeUndefined();
	});
});

describe('MV3 background service worker behavior', () => {
	const origChrome = (globalThis as any).chrome;
	const origFetch = globalThis.fetch;

	afterEach(() => {
		vi.useRealTimers();
		(globalThis as any).chrome = origChrome;
		globalThis.fetch = origFetch;
		vi.resetModules();
	});

	async function loadBackgroundWithMocks(fetchImpl: typeof fetch) {
		vi.resetModules();
		let messageListener: ((msg: any, sender: any, sendResponse: (res: any) => void) => boolean) | null =
			null;
		const updateSessionRules = vi.fn().mockResolvedValue(undefined);
		const storage: Record<string, unknown> = {};

		(globalThis as any).chrome = {
			declarativeNetRequest: { updateSessionRules },
			cookies: {
				get: vi.fn().mockResolvedValue({ value: 'csrf-token-123' })
			},
			storage: {
				local: {
					get: vi.fn().mockImplementation(async (key: string) => ({ [key]: storage[key] })),
					set: vi.fn().mockImplementation(async (obj: Record<string, unknown>) => {
						Object.assign(storage, obj);
					})
				}
			},
			runtime: {
				onInstalled: { addListener: vi.fn() },
				onStartup: { addListener: vi.fn() },
				onMessage: {
					addListener: vi.fn((fn) => {
						messageListener = fn;
					})
				}
			}
		};
		globalThis.fetch = fetchImpl;

		await import('../../extension/background.js');
		expect(messageListener).toBeTypeOf('function');

		const sendMessage = (msg: any) =>
			new Promise<any>((resolve) => {
				messageListener!(msg, {}, resolve);
			});

		return { sendMessage, updateSessionRules };
	}

	it('installs DNR Origin/Referer session rules, omits forbidden Referer fetch header, and completes queue when verdict is done', async () => {
		vi.useFakeTimers();
		const fetchCalls: Array<{ url: string; init?: RequestInit }> = [];
		const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			fetchCalls.push({ url, init });
			if (url.endsWith('/graphql')) {
				const body = JSON.parse(String(init?.body || '{}'));
				if (body.query.includes('userStatus')) {
					return new Response(JSON.stringify({ data: { userStatus: { isSignedIn: true, username: 'alice' } } }));
				}
				return new Response(JSON.stringify({ data: { question: { questionId: '1' } } }));
			}
			if (url.endsWith('/problems/two-sum/submit/')) {
				return new Response(JSON.stringify({ submission_id: 999 }));
			}
			if (url.endsWith('/submissions/detail/999/check/')) {
				return new Response(
					JSON.stringify({ state: 'SUCCESS', status_msg: 'Accepted', status_code: 10 })
				);
			}
			if (url.endsWith('/api/leetcode-sync/push-queue')) {
				return new Response(JSON.stringify({ ok: true, removed: true }));
			}
			return new Response('{}', { status: 404 });
		});

		const { sendMessage, updateSessionRules } = await loadBackgroundWithMocks(fetchMock as any);

		const pushPromise = sendMessage({
			type: 'pushToLeetCode',
			serverUrl: 'http://localhost:5375',
			candidates: [{ id: 'two-sum:python', slug: 'two-sum', lang: 'python', code: 'class Solution: pass' }]
		});
		await vi.runAllTimersAsync();
		const res = await pushPromise;

		expect(res.ok).toBe(true);
		expect(res.results[0]).toMatchObject({ done: true, accepted: true, status: 'Accepted' });

		expect(updateSessionRules).toHaveBeenCalledTimes(1);
		const ruleArg = updateSessionRules.mock.calls[0][0];
		expect(ruleArg.addRules[0].action.requestHeaders).toEqual([
			{ header: 'Origin', operation: 'set', value: 'https://leetcode.com' },
			{ header: 'Referer', operation: 'set', value: 'https://leetcode.com/' }
		]);

		for (const call of fetchCalls) {
			const headers = (call.init?.headers || {}) as Record<string, string>;
			expect(Object.keys(headers).map((k) => k.toLowerCase())).not.toContain('referer');
		}

		expect(fetchCalls.some((c) => c.url.endsWith('/api/leetcode-sync/push-queue'))).toBe(true);
	});

	it('keeps item in push queue when submission polling times out in Pending state', async () => {
		vi.useFakeTimers();
		const fetchCalls: Array<{ url: string; init?: RequestInit }> = [];
		const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			fetchCalls.push({ url, init });
			if (url.endsWith('/graphql')) {
				const body = JSON.parse(String(init?.body || '{}'));
				if (body.query.includes('userStatus')) {
					return new Response(JSON.stringify({ data: { userStatus: { isSignedIn: true, username: 'alice' } } }));
				}
				return new Response(JSON.stringify({ data: { question: { questionId: '1' } } }));
			}
			if (url.endsWith('/problems/two-sum/submit/')) {
				return new Response(JSON.stringify({ submission_id: 1001 }));
			}
			if (url.endsWith('/submissions/detail/1001/check/')) {
				return new Response(JSON.stringify({ state: 'PENDING' }));
			}
			return new Response('{}', { status: 404 });
		});

		const { sendMessage } = await loadBackgroundWithMocks(fetchMock as any);

		const pushPromise = sendMessage({
			type: 'pushToLeetCode',
			serverUrl: 'http://localhost:5375',
			candidates: [{ id: 'two-sum:python', slug: 'two-sum', lang: 'python', code: 'class Solution: pass' }]
		});
		await vi.runAllTimersAsync();
		const res = await pushPromise;

		expect(res.ok).toBe(true);
		expect(res.results[0]).toMatchObject({ done: false, accepted: false, status: 'PENDING' });
		expect(fetchCalls.some((c) => c.url.endsWith('/api/leetcode-sync/push-queue'))).toBe(false);
	});

	it('records accepted pushes in storage and clears only pushed/synced items while keeping queued and unpushed entries', async () => {
		vi.useFakeTimers();
		const queuedItem = {
			id: '3sum:python',
			slug: '3sum',
			leetcodeId: 15,
			lang: 'python',
			fileName: '15_3sum.py',
			code: 'class Solution: pass'
		};
		const unpushedWorkspaceItem = {
			id: 'valid-anagram:python',
			slug: 'valid-anagram',
			leetcodeId: 242,
			lang: 'python',
			fileName: '242_valid-anagram.py',
			code: 'class Solution: pass',
			updatedAt: '2026-12-10T10:00:00.000Z',
			solved: false
		};
		const syncedWorkspaceItem = {
			id: 'contains-duplicate:python',
			slug: 'contains-duplicate',
			leetcodeId: 217,
			lang: 'python',
			fileName: '217_contains-duplicate.py',
			code: 'class Solution: pass',
			updatedAt: '2026-12-10T09:00:00.000Z',
			solved: true
		};

		const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			if (url.endsWith('/graphql')) {
				const body = JSON.parse(String(init?.body || '{}'));
				if (body.query.includes('userStatus')) {
					return new Response(JSON.stringify({ data: { userStatus: { isSignedIn: true, username: 'alice' } } }));
				}
				return new Response(JSON.stringify({ data: { question: { questionId: '1' } } }));
			}
			if (url.endsWith('/problems/two-sum/submit/')) {
				return new Response(JSON.stringify({ submission_id: 2001 }));
			}
			if (url.endsWith('/submissions/detail/2001/check/')) {
				return new Response(
					JSON.stringify({ state: 'SUCCESS', status_msg: 'Accepted', status_code: 10 })
				);
			}
			if (url.endsWith('/api/leetcode-sync/push-queue')) {
				return new Response(JSON.stringify({ ok: true, removed: true }));
			}
			if (url.endsWith('/api/progress')) {
				return new Response(JSON.stringify({ solvedSlugs: ['two-sum', 'contains-duplicate'] }));
			}
			if (url.endsWith('/api/leetcode-sync/push-candidates')) {
				return new Response(
					JSON.stringify({
						queued: [queuedItem],
						workspace: [unpushedWorkspaceItem, syncedWorkspaceItem]
					})
				);
			}
			return new Response('{}', { status: 404 });
		});

		const { sendMessage } = await loadBackgroundWithMocks(fetchMock as any);

		// Push an accepted item -> should be recorded in pushedItems
		const pushPromise = sendMessage({
			type: 'pushToLeetCode',
			serverUrl: 'http://localhost:5375',
			candidates: [
				{
					id: 'two-sum:python',
					slug: 'two-sum',
					leetcodeId: 1,
					lang: 'python',
					fileName: '1_two-sum.py',
					code: 'class Solution: pass'
				}
			]
		});
		await vi.runAllTimersAsync();
		const pushRes = await pushPromise;
		expect(pushRes.ok).toBe(true);

		const statusBeforeClear = await sendMessage({ type: 'checkStatus', serverUrl: 'http://localhost:5375' });
		expect(statusBeforeClear.ok).toBe(true);
		expect(statusBeforeClear.pushedItems).toHaveLength(1);
		expect(statusBeforeClear.pushedItems[0].slug).toBe('two-sum');

		// Clear pushed/synced items
		const clearRes = await sendMessage({
			type: 'clearPushed',
			serverUrl: 'http://localhost:5375',
			queued: [queuedItem],
			workspace: [unpushedWorkspaceItem, syncedWorkspaceItem]
		});
		expect(clearRes.ok).toBe(true);
		expect(clearRes.clearedCount).toBe(2); // two-sum (pushed) + contains-duplicate (synced)
		expect(clearRes.pushedItems).toEqual([]);
		expect(clearRes.dismissedSynced['contains-duplicate:python']).toBe('2026-12-10T09:00:00.000Z');
		expect(clearRes.dismissedSynced['3sum:python']).toBeUndefined();
		expect(clearRes.dismissedSynced['valid-anagram:python']).toBeUndefined();

		// Re-check status (simulates reopening popup): cleared state persists
		const statusAfterClear = await sendMessage({ type: 'checkStatus', serverUrl: 'http://localhost:5375' });
		const rendered = buildPopupPushList({
			queued: statusAfterClear.cojudge.queued,
			workspace: statusAfterClear.cojudge.workspace,
			pushedItems: statusAfterClear.pushedItems,
			dismissedSynced: statusAfterClear.dismissedSynced
		});
		expect(rendered.items.map((i) => i.slug)).toEqual(['3sum', 'valid-anagram']);
		expect(rendered.clearableCount).toBe(0);
	});
});

describe('MV3 extension sync helpers', () => {
	it('validates localhost server URLs and rejects remote origins', () => {
		expect(normalizeServerUrl('http://localhost:5375/')).toBe('http://localhost:5375');
		expect(normalizeServerUrl('http://127.0.0.1:5375')).toBe('http://127.0.0.1:5375');
		expect(() => normalizeServerUrl('https://evil.example.com')).toThrow();
		expect(() => normalizeServerUrl('javascript:alert(1)')).toThrow();
	});

	it('maps languages cleanly between LeetCode and Cojudge', () => {
		expect(mapLeetCodeLangToCojudge('python3')).toBe('python');
		expect(mapLeetCodeLangToCojudge('golang')).toBe('go');
		expect(mapCojudgeLangToLeetCode('python')).toBe('python3');
		expect(mapCojudgeLangToLeetCode('go')).toBe('golang');
	});

	it('extracts solved slugs from both REST and GraphQL payloads', () => {
		const rest = extractSolvedFromRestProblems({
			stat_status_pairs: [
				{ status: 'ac', stat: { question__title_slug: 'two-sum' } },
				{ status: 'notac', stat: { question__title_slug: '3sum' } },
				{ status: 'ac', stat: { question__title_slug: 'longest-repeating-character-replacement' } }
			]
		});
		expect(rest).toEqual(['longest-repeating-character-replacement', 'two-sum']);

		const gql = extractSolvedFromGraphql({
			data: {
				problemsetQuestionList: {
					total: 2,
					questions: [
						{ titleSlug: 'two-sum', status: 'ac' },
						{ titleSlug: 'valid-anagram', status: 'ac' }
					]
				}
			}
		});
		expect(gql).toEqual({ total: 2, slugs: ['two-sum', 'valid-anagram'] });
	});

	it('picks the latest Accepted submission and formats verdicts cleanly', () => {
		const latest = pickLatestAcceptedSubmission({
			data: {
				questionSubmissionList: {
					submissions: [
						{ id: '100', statusDisplay: 'Wrong Answer', lang: 'python3', timestamp: '1700000999' },
						{ id: '101', statusDisplay: 'Accepted', lang: 'python3', timestamp: '1700000100' },
						{ id: '102', statusDisplay: 'Accepted', lang: 'golang', timestamp: '1700000500' }
					]
				}
			}
		});
		expect(latest).toEqual({ id: 102, lang: 'go', timestamp: 1700000500 });

		expect(
			formatSubmissionVerdict({
				state: 'SUCCESS',
				status_msg: 'Accepted',
				status_code: 10,
				status_runtime: '42 ms',
				status_memory: '16.5 MB'
			})
		).toMatchObject({
			done: true,
			accepted: true,
			status: 'Accepted',
			runtime: '42 ms',
			memory: '16.5 MB'
		});
	});

	it('extracts problem slugs from LeetCode URLs and builds normalized pull payloads', () => {
		expect(extractSlugFromProblemUrl('https://leetcode.com/problems/two-sum/description/')).toBe('two-sum');
		expect(extractSlugFromProblemUrl('https://example.com/problems/two-sum/')).toBeNull();

		const payload = buildPullPayload(
			['Two-Sum', 'two-sum'],
			[{ slug: 'two-sum', lang: 'python3', code: 'pass', timestamp: 1700000000 }],
			{ overwrite: false }
		);
		expect(payload).toEqual({
			solvedSlugs: ['two-sum'],
			solutions: [{ slug: 'two-sum', lang: 'python', code: 'pass', timestamp: 1700000000 }],
			overwrite: false
		});
	});

	it('builds safe LeetCode problem URLs and rejects invalid or malicious slugs', () => {
		expect(buildLeetCodeProblemUrl('two-sum')).toBe('https://leetcode.com/problems/two-sum/');
		expect(buildLeetCodeProblemUrl('  Two-Sum  ')).toBe('https://leetcode.com/problems/two-sum/');
		expect(buildLeetCodeProblemUrl('3sum')).toBe('https://leetcode.com/problems/3sum/');

		expect(buildLeetCodeProblemUrl('')).toBeNull();
		expect(buildLeetCodeProblemUrl('   ')).toBeNull();
		expect(buildLeetCodeProblemUrl(null)).toBeNull();
		expect(buildLeetCodeProblemUrl(undefined)).toBeNull();
		expect(buildLeetCodeProblemUrl('../admin')).toBeNull();
		expect(buildLeetCodeProblemUrl('two-sum/description')).toBeNull();
		expect(buildLeetCodeProblemUrl('two-sum?foo=1')).toBeNull();
		expect(buildLeetCodeProblemUrl('two-sum#section')).toBeNull();
		expect(buildLeetCodeProblemUrl('javascript:alert(1)')).toBeNull();
		expect(buildLeetCodeProblemUrl('<script>alert(1)</script>')).toBeNull();
		expect(buildLeetCodeProblemUrl('-leading-hyphen')).toBeNull();
		expect(buildLeetCodeProblemUrl('two sum')).toBeNull();
	});

	it('clears pushed and synced entries while preserving queued/unpushed items and re-showing modified files', () => {
		const queued = [{ id: 'two-sum:python', slug: 'two-sum', lang: 'python', code: 'pass' }];
		const workspace = [
			{
				id: 'valid-anagram:python',
				slug: 'valid-anagram',
				lang: 'python',
				code: 'pass',
				updatedAt: '2026-12-10T10:00:00.000Z',
				solved: false
			},
			{
				id: 'group-anagrams:python',
				slug: 'group-anagrams',
				lang: 'python',
				code: 'pass',
				updatedAt: '2026-12-10T09:00:00.000Z',
				solved: true
			}
		];
		const pushedItems = [
			{
				id: '3sum:python',
				slug: '3sum',
				lang: 'python',
				status: 'Accepted',
				pushedAt: '2026-12-10T11:00:00.000Z'
			}
		];

		const before = buildPopupPushList({ queued, workspace, pushedItems, dismissedSynced: {} });
		expect(before.items.map((i) => ({ slug: i.slug, status: i.listStatus, clearable: i.clearable }))).toEqual([
			{ slug: 'two-sum', status: 'queued', clearable: false },
			{ slug: 'valid-anagram', status: 'workspace', clearable: false },
			{ slug: 'group-anagrams', status: 'synced', clearable: true },
			{ slug: '3sum', status: 'pushed', clearable: true }
		]);
		expect(before.clearableCount).toBe(2);

		const cleared = computeClearPushedState({
			queued,
			workspace,
			pushedItems,
			dismissedSynced: {},
			nowIso: '2026-12-10T12:00:00.000Z'
		});
		expect(cleared.clearedCount).toBe(2);
		expect(cleared.pushedItems).toEqual([]);
		expect(cleared.dismissedSynced['group-anagrams:python']).toBe('2026-12-10T09:00:00.000Z');

		const after = buildPopupPushList({
			queued,
			workspace,
			pushedItems: cleared.pushedItems,
			dismissedSynced: cleared.dismissedSynced
		});
		expect(after.items.map((i) => i.slug)).toEqual(['two-sum', 'valid-anagram']);
		expect(after.clearableCount).toBe(0);

		// Modifying a previously cleared workspace file brings it back into the list
		const modifiedWorkspace = workspace.map((item) =>
			item.id === 'group-anagrams:python'
				? { ...item, updatedAt: '2026-12-10T13:00:00.000Z' }
				: item
		);
		expect(
			isDismissedSyncedItem(modifiedWorkspace[1], cleared.dismissedSynced)
		).toBe(false);
		const afterEdit = buildPopupPushList({
			queued,
			workspace: modifiedWorkspace,
			pushedItems: cleared.pushedItems,
			dismissedSynced: cleared.dismissedSynced
		});
		expect(afterEdit.items.map((i) => i.slug)).toEqual(['two-sum', 'valid-anagram', 'group-anagrams']);
		expect(afterEdit.clearableCount).toBe(1);
	});
});
