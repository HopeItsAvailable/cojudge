import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
	importProgress,
	loadProgress,
	parseProgressImport,
	setProblemSolved,
	updateProgress
} from '$lib/server/progress';
import { GET as progressGET, POST as progressPOST } from '../../routes/api/progress/+server';
import { POST as importPOST } from '../../routes/api/progress/import/+server';
import { parseClientProgressImport } from '$lib/progressImport';

describe('unified server-backed progress & multi-format import', () => {
	let tmpDir: string;
	let progressFile: string;
	const origProgressFile = process.env.COJUDGE_PROGRESS_FILE;

	beforeEach(() => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cojudge-progress-'));
		progressFile = path.join(tmpDir, 'progress.json');
		process.env.COJUDGE_PROGRESS_FILE = progressFile;
	});

	afterEach(() => {
		if (origProgressFile === undefined) delete process.env.COJUDGE_PROGRESS_FILE;
		else process.env.COJUDGE_PROGRESS_FILE = origProgressFile;
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it('stores canonical progress compatible with both solvedSlugs and user-checkboxes', () => {
		expect(loadProgress()).toEqual({
			solvedSlugs: [],
			'user-checkboxes': {},
			updatedAt: null
		});

		const afterAdd = setProblemSolved('two-sum', true);
		expect(afterAdd.solvedSlugs).toEqual(['two-sum']);
		expect(afterAdd['user-checkboxes']).toEqual({ 'two-sum': true });
		expect(afterAdd.updatedAt).toBeTruthy();

		const onDisk = JSON.parse(fs.readFileSync(progressFile, 'utf8'));
		expect(onDisk.solvedSlugs).toEqual(['two-sum']);
		expect(onDisk['user-checkboxes']).toEqual({ 'two-sum': true });

		const afterRemove = setProblemSolved('two-sum', false);
		expect(afterRemove.solvedSlugs).toEqual([]);
		expect(afterRemove['user-checkboxes']).toEqual({});
	});

	it('serves GET and POST /api/progress cleanly', async () => {
		const postRes = await progressPOST({
			request: new Request('http://localhost:5375/api/progress', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ slug: 'valid-anagram', solved: true })
			})
		} as any);
		expect(postRes.status).toBe(200);
		const body = await postRes.json();
		expect(body.solvedSlugs).toEqual(['valid-anagram']);
		expect(body['user-checkboxes']).toEqual({ 'valid-anagram': true });

		const getRes = await progressGET({} as any);
		expect(getRes.status).toBe(200);
		expect(await getRes.json()).toMatchObject({
			solvedSlugs: ['valid-anagram'],
			'user-checkboxes': { 'valid-anagram': true }
		});

		const replaceRes = await progressPOST({
			request: new Request('http://localhost:5375/api/progress', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ 'user-checkboxes': { 'two-sum': true }, replace: true })
			})
		} as any);
		const replaced = await replaceRes.json();
		expect(replaced.solvedSlugs).toEqual(['two-sum']);
	});

	it('accepts { user-checkboxes }, { solvedSlugs }, JSON arrays, and newline slug lists on /api/progress/import', async () => {
		// 1. { "user-checkboxes": ... }
		const r1 = await importPOST({
			request: new Request('http://localhost:5375/api/progress/import', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ 'user-checkboxes': { 'two-sum': true, '3sum': false } })
			}),
			url: new URL('http://localhost:5375/api/progress/import')
		} as any);
		expect(r1.status).toBe(200);
		expect(await r1.json()).toMatchObject({
			ok: true,
			format: 'user-checkboxes',
			solvedSlugs: ['two-sum']
		});

		// 2. { "solvedSlugs": [...] } including numeric LeetCode ID
		const r2 = await importPOST({
			request: new Request('http://localhost:5375/api/progress/import', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ solvedSlugs: ['424', 'valid-anagram'] })
			}),
			url: new URL('http://localhost:5375/api/progress/import')
		} as any);
		expect(r2.status).toBe(200);
		expect(await r2.json()).toMatchObject({
			ok: true,
			format: 'solvedSlugs',
			solvedSlugs: ['longest-repeating-character-replacement', 'two-sum', 'valid-anagram']
		});

		// 3. Plain newline-separated slug list
		const r3 = await importPOST({
			request: new Request('http://localhost:5375/api/progress/import', {
				method: 'POST',
				headers: { 'Content-Type': 'text/plain' },
				body: '# solved list\ncontains-duplicate\n- [x] group-anagrams\n'
			}),
			url: new URL('http://localhost:5375/api/progress/import')
		} as any);
		expect(r3.status).toBe(200);
		expect(await r3.json()).toMatchObject({
			ok: true,
			format: 'slug-list',
			importedCount: 2,
			solvedSlugs: [
				'contains-duplicate',
				'group-anagrams',
				'longest-repeating-character-replacement',
				'two-sum',
				'valid-anagram'
			]
		});
	});

	it('rejects empty or invalid progress import payloads cleanly', () => {
		expect(() => parseProgressImport('')).toThrow();
		expect(() => parseProgressImport('{bad json')).toThrow();
		expect(() => updateProgress('not-an-object' as any)).toThrow();
		expect(() => importProgress({ unrelated: 123 })).toThrow();
	});

	it('parses all client UI import formats cleanly via parseClientProgressImport', () => {
		const cb = parseClientProgressImport(JSON.stringify({ 'user-checkboxes': { 'two-sum': true } }));
		expect(cb.format).toBe('user-checkboxes');
		expect(cb.isProgressOnly).toBe(true);
		expect(cb.solvedSlugs).toEqual(['two-sum']);

		const ss = parseClientProgressImport(JSON.stringify({ solvedSlugs: ['two-sum', '3sum'] }));
		expect(ss.format).toBe('solvedSlugs');
		expect(ss.isProgressOnly).toBe(true);
		expect(ss.data['user-checkboxes']).toEqual({ 'two-sum': true, '3sum': true });

		const txt = parseClientProgressImport('two-sum\nvalid-anagram\n# comment\n424\n#1\n#1, #424 # inline note\n');
		expect(txt.format).toBe('slug-list');
		expect(txt.isProgressOnly).toBe(true);
		expect(txt.solvedSlugs).toEqual(['#1', '#424', '424', 'two-sum', 'valid-anagram']);

		const serverHashIds = parseProgressImport('# solved list\n#1\n#424 # sliding window\n');
		expect(serverHashIds.format).toBe('slug-list');
		expect(serverHashIds.solvedSlugs).toEqual([
			'longest-repeating-character-replacement',
			'two-sum'
		]);

		const full = parseClientProgressImport(
			JSON.stringify({
				'user-checkboxes': { 'two-sum': true },
				solutions: { 'two-sum:python': 'class Solution: pass' }
			})
		);
		expect(full.format).toBe('cojudge-backup');
		expect(full.isProgressOnly).toBe(false);
		expect(full.data.solutions).toEqual({ 'two-sum:python': 'class Solution: pass' });
	});
});
