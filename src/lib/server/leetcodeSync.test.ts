import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { POST as pullPOST } from '../../routes/api/leetcode-sync/pull/+server';
import { GET as candidatesGET } from '../../routes/api/leetcode-sync/push-candidates/+server';
import {
	DELETE as queueDELETE,
	GET as queueGET,
	POST as queuePOST
} from '../../routes/api/leetcode-sync/push-queue/+server';
import {
	GET as workspaceFileGET,
	POST as workspaceFilePOST
} from '../../routes/api/workspace/file/+server';
import { GET as resolveGET } from '../../routes/api/problems/resolve/+server';
import { GET as listGET } from '../../routes/api/problems/list/+server';
import { handleSyncCors, isAllowedSyncOrigin, isCorsRoute } from '$lib/server/cors';
import { loadProgress } from '$lib/server/progress';

describe('LeetCode sync APIs, workspace sync, problem resolver endpoints, and CORS', () => {
	let tmpDir: string;
	let workspaceDir: string;
	let stateDir: string;
	const origEnv = {
		COJUDGE_WORKSPACE_DIR: process.env.COJUDGE_WORKSPACE_DIR,
		COJUDGE_STATE_DIR: process.env.COJUDGE_STATE_DIR,
		COJUDGE_PROGRESS_FILE: process.env.COJUDGE_PROGRESS_FILE,
		COJUDGE_PUSH_QUEUE_FILE: process.env.COJUDGE_PUSH_QUEUE_FILE,
		COJUDGE_CONTENT_DIR: process.env.COJUDGE_CONTENT_DIR,
		COJUDGE_ALLOWED_ORIGINS: process.env.COJUDGE_ALLOWED_ORIGINS
	};

	beforeEach(() => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cojudge-sync-'));
		workspaceDir = path.join(tmpDir, 'workspace');
		stateDir = path.join(tmpDir, 'state');
		process.env.COJUDGE_WORKSPACE_DIR = workspaceDir;
		process.env.COJUDGE_STATE_DIR = stateDir;
		process.env.COJUDGE_PROGRESS_FILE = path.join(stateDir, 'progress.json');
		process.env.COJUDGE_PUSH_QUEUE_FILE = path.join(stateDir, 'push-queue.json');
		process.env.COJUDGE_CONTENT_DIR = path.join(stateDir, 'content');
	});

	afterEach(() => {
		for (const [k, v] of Object.entries(origEnv)) {
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		}
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it('pulls solved checkmarks and accepted code without clobbering newer local edits', async () => {
		const res1 = await pullPOST({
			request: new Request('http://localhost:5375/api/leetcode-sync/pull', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					solvedSlugs: ['two-sum', 'longest-repeating-character-replacement'],
					solutions: [
						{
							slug: 'longest-repeating-character-replacement',
							lang: 'python3',
							code: 'class Solution:\n    def characterReplacement(self, s, k):\n        return 4\n',
							timestamp: 1700000000
						}
					]
				})
			})
		} as any);

		expect(res1.status).toBe(200);
		const body1 = await res1.json();
		expect(body1.ok).toBe(true);
		expect(body1.newlySolvedCount).toBe(2);
		expect(body1.written).toHaveLength(1);
		expect(body1.written[0].fileName).toBe('424_longest-repeating-character-replacement.py');

		const localPath = path.join(workspaceDir, '424_longest-repeating-character-replacement.py');
		expect(fs.existsSync(localPath)).toBe(true);

		// Simulate a newer local edit in VS Code
		const localEdited = 'class Solution:\n    # local edit\n    pass\n';
		fs.writeFileSync(localPath, localEdited, 'utf8');

		// Pulling an older remote submission should NOT clobber the local edit
		const res2 = await pullPOST({
			request: new Request('http://localhost:5375/api/leetcode-sync/pull', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					solvedSlugs: ['longest-repeating-character-replacement'],
					solutions: [
						{
							slug: 'longest-repeating-character-replacement',
							lang: 'python3',
							code: 'class Solution:\n    # older remote\n    pass\n',
							timestamp: 1700000000
						}
					]
				})
			})
		} as any);

		const body2 = await res2.json();
		expect(body2.written).toHaveLength(0);
		expect(body2.skipped).toHaveLength(1);
		expect(body2.skipped[0].reason).toBe('local-newer');
		expect(fs.readFileSync(localPath, 'utf8')).toBe(localEdited);

		// Explicit overwrite: true replaces the local file
		const res3 = await pullPOST({
			request: new Request('http://localhost:5375/api/leetcode-sync/pull', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					solvedSlugs: [],
					solutions: [
						{
							slug: 'longest-repeating-character-replacement',
							lang: 'python3',
							code: 'class Solution:\n    # forced pull\n    pass\n'
						}
					],
					overwrite: true
				})
			})
		} as any);

		const body3 = await res3.json();
		expect(body3.written).toHaveLength(1);
		expect(fs.readFileSync(localPath, 'utf8')).toContain('# forced pull');
	});

	it('manages push-queue and push-candidates end to end', async () => {
		fs.mkdirSync(workspaceDir, { recursive: true });
		const solPath = path.join(workspaceDir, '1_two-sum.py');
		fs.writeFileSync(solPath, 'class Solution:\n    def twoSum(self, nums, target):\n        return [0, 1]\n', 'utf8');

		// Queue by slug (auto-reading code from workspace)
		const enqueueRes = await queuePOST({
			request: new Request('http://localhost:5375/api/leetcode-sync/push-queue', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ slug: 'two-sum' })
			})
		} as any);
		expect(enqueueRes.status).toBe(200);
		const enqueued = await enqueueRes.json();
		expect(enqueued.ok).toBe(true);
		expect(enqueued.item).toMatchObject({
			id: 'two-sum:python',
			slug: 'two-sum',
			leetcodeId: 1,
			lang: 'python',
			leetcodeLang: 'python3',
			fileName: '1_two-sum.py'
		});

		// Verify push-candidates lists both queued and workspace entries
		const candRes = await candidatesGET({} as any);
		const cands = await candRes.json();
		expect(cands.queued).toHaveLength(1);
		expect(cands.workspace).toHaveLength(1);
		expect(cands.workspace[0].queued).toBe(true);

		// Complete with Accepted verdict -> removes from queue and marks solved in progress.json
		const completeRes = await queuePOST({
			request: new Request('http://localhost:5375/api/leetcode-sync/push-queue', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'complete',
					id: 'two-sum:python',
					slug: 'two-sum',
					verdict: 'Accepted'
				})
			})
		} as any);
		expect((await completeRes.json()).removed).toBe(true);
		expect(loadProgress().solvedSlugs).toContain('two-sum');

		const afterGet = await queueGET({} as any);
		expect((await afterGet.json()).items).toEqual([]);

		// DELETE route works cleanly as well
		const delRes = await queueDELETE({
			url: new URL('http://localhost:5375/api/leetcode-sync/push-queue?slug=two-sum')
		} as any);
		expect((await delRes.json()).ok).toBe(true);
	});

	it('reads/writes workspace files safely and blocks path traversal', async () => {
		const writeRes = await workspaceFilePOST({
			request: new Request('http://localhost:5375/api/workspace/file', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: '1_two-sum.py', content: 'print(1)\n' })
			})
		} as any);
		expect(writeRes.status).toBe(200);

		const readRes = await workspaceFileGET({
			url: new URL('http://localhost:5375/api/workspace/file?name=1_two-sum.py')
		} as any);
		expect(readRes.status).toBe(200);
		expect(await readRes.json()).toMatchObject({
			fileName: '1_two-sum.py',
			lang: 'python',
			content: 'print(1)\n'
		});

		const badRes = await workspaceFileGET({
			url: new URL('http://localhost:5375/api/workspace/file?name=../secret.txt')
		} as any);
		expect(badRes.status).toBe(400);
	});

	it('resolves and lists problems over HTTP API for the thin host CLI shim', async () => {
		const res424 = await resolveGET({
			url: new URL('http://localhost:5375/api/problems/resolve?q=424&lang=python')
		} as any);
		expect(res424.status).toBe(200);
		expect(await res424.json()).toMatchObject({
			found: true,
			installed: true,
			id: 'longest-repeating-character-replacement',
			leetcodeId: 424,
			suggestedFileName: '424_longest-repeating-character-replacement.py'
		});

		const resFuzzy = await resolveGET({
			url: new URL('http://localhost:5375/api/problems/resolve?q=repeating+char&mode=name')
		} as any);
		expect(resFuzzy.status).toBe(200);
		expect((await resFuzzy.json()).id).toBe('longest-repeating-character-replacement');

		const listRes = await listGET({
			url: new URL('http://localhost:5375/api/problems/list?filter=easy')
		} as any);
		expect(listRes.status).toBe(200);
		const listed = await listRes.json();
		expect(listed.total).toBe(151);
		expect(listed.problems.length).toBeGreaterThan(0);
		expect(listed.problems.every((p: any) => p.difficulty === 'Easy')).toBe(true);
	});

	it('restricts CORS strictly to sync/progress routes and extension origins (with env override)', async () => {
		delete process.env.COJUDGE_ALLOWED_ORIGINS;
		expect(isAllowedSyncOrigin('chrome-extension://abcdefghijklmnop')).toBe(true);
		expect(isAllowedSyncOrigin('moz-extension://12345678-abcd-ef01')).toBe(true);
		expect(isAllowedSyncOrigin('http://localhost:5375')).toBe(false);
		expect(isAllowedSyncOrigin('http://localhost:3000')).toBe(false);
		expect(isAllowedSyncOrigin('http://127.0.0.1:5375')).toBe(false);
		expect(isAllowedSyncOrigin('https://evil.example.com')).toBe(false);

		expect(isCorsRoute('/api/leetcode-sync/pull')).toBe(true);
		expect(isCorsRoute('/api/progress')).toBe(true);
		expect(isCorsRoute('/api/progress/import')).toBe(true);
		expect(isCorsRoute('/api/workspace/file')).toBe(false);
		expect(isCorsRoute('/api/problems/resolve')).toBe(false);

		const preflight = await handleSyncCors(
			new Request('http://localhost:5375/api/leetcode-sync/pull', {
				method: 'OPTIONS',
				headers: { Origin: 'chrome-extension://abcdefghijklmnop' }
			}),
			new URL('http://localhost:5375/api/leetcode-sync/pull'),
			async () => new Response('ok')
		);
		expect(preflight.status).toBe(204);
		expect(preflight.headers.get('access-control-allow-origin')).toBe(
			'chrome-extension://abcdefghijklmnop'
		);

		const workspaceCors = await handleSyncCors(
			new Request('http://localhost:5375/api/workspace/file', {
				method: 'GET',
				headers: { Origin: 'chrome-extension://abcdefghijklmnop' }
			}),
			new URL('http://localhost:5375/api/workspace/file'),
			async () => new Response('ok')
		);
		expect(workspaceCors.headers.get('access-control-allow-origin')).toBeNull();

		const blockedOrigin = await handleSyncCors(
			new Request('http://localhost:5375/api/leetcode-sync/pull', {
				method: 'GET',
				headers: { Origin: 'http://localhost:3000' }
			}),
			new URL('http://localhost:5375/api/leetcode-sync/pull'),
			async () => new Response('ok')
		);
		expect(blockedOrigin.headers.get('access-control-allow-origin')).toBeNull();

		process.env.COJUDGE_ALLOWED_ORIGINS = 'http://localhost:5375, https://custom.local/';
		expect(isAllowedSyncOrigin('http://localhost:5375')).toBe(true);
		expect(isAllowedSyncOrigin('https://custom.local')).toBe(true);
		expect(isAllowedSyncOrigin('http://localhost:3000')).toBe(false);
	});
});
