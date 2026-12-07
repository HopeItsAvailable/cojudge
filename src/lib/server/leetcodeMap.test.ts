import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
	fuzzySearchProblems,
	getLeetCodeIdBySlug,
	getLeetCodeMapSize,
	getSlugByLeetCodeId,
	parseLeetCodeId,
	scoreProblemMatch
} from '$lib/server/leetcodeMap';
import {
	extractTargetFromArgs,
	findExistingSolutionFile,
	resolveProblemTarget
} from '../../../bin/lib/problemResolver.js';

describe('offline LeetCode ID map and fuzzy search', () => {
	it('bundles a full offline LeetCode ID-to-slug map covering built-in problems', () => {
		expect(getLeetCodeMapSize()).toBeGreaterThan(3000);
		expect(getSlugByLeetCodeId(1)).toBe('two-sum');
		expect(getSlugByLeetCodeId('424')).toBe('longest-repeating-character-replacement');
		expect(getSlugByLeetCodeId('#200')).toBe('number-of-islands');
		expect(getLeetCodeIdBySlug('two-sum')).toBe(1);
		expect(getLeetCodeIdBySlug('longest-repeating-character-replacement')).toBe(424);
		expect(getLeetCodeIdBySlug('leetcode-1000/two-sum')).toBe(1);
	});

	it('maps all 151 built-in Cojudge problems to valid LeetCode IDs', () => {
		const problemsDir = path.resolve(process.cwd(), 'problems');
		const slugs = fs
			.readdirSync(problemsDir, { withFileTypes: true })
			.filter((d) => d.isDirectory())
			.map((d) => d.name);

		expect(slugs.length).toBe(151);
		for (const slug of slugs) {
			const lcId = getLeetCodeIdBySlug(slug);
			expect(lcId, `Missing LeetCode ID for built-in slug '${slug}'`).toBeTypeOf('number');
			expect(lcId).toBeGreaterThan(0);
		}
	});

	it('normalizes LeetCode IDs safely', () => {
		expect(parseLeetCodeId('0424')).toBe('424');
		expect(parseLeetCodeId('#424')).toBe('424');
		expect(parseLeetCodeId(424)).toBe('424');
		expect(parseLeetCodeId('0')).toBeNull();
		expect(parseLeetCodeId('-5')).toBeNull();
		expect(parseLeetCodeId('two-sum')).toBeNull();
	});

	it('ranks exact ID, exact slug, substring, and fuzzy name matches accurately', () => {
		const sample = [
			{
				id: 'two-sum',
				slug: 'two-sum',
				title: 'Two Sum',
				leetcodeId: 1
			},
			{
				id: 'longest-repeating-character-replacement',
				slug: 'longest-repeating-character-replacement',
				title: 'Longest Repeating Character Replacement',
				leetcodeId: 424
			},
			{
				id: 'longest-substring-without-repeating-characters',
				slug: 'longest-substring-without-repeating-characters',
				title: 'Longest Substring Without Repeating Characters',
				leetcodeId: 3
			}
		];

		expect(scoreProblemMatch('424', sample[1])).toBe(1000);
		const fuzzy = fuzzySearchProblems('repeating char replace', sample);
		expect(fuzzy[0].id).toBe('longest-repeating-character-replacement');

		const twoSum = fuzzySearchProblems('twosm', sample);
		expect(twoSum[0].id).toBe('two-sum');

		expect(fuzzySearchProblems('zzzznotaproblem', sample)).toEqual([]);
	});
});

describe('CLI problemResolver', () => {
	let tmpDir: string;
	const origWorkspace = process.env.COJUDGE_WORKSPACE_DIR;
	const origContent = process.env.COJUDGE_CONTENT_DIR;

	beforeEach(() => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cojudge-resolver-'));
		process.env.COJUDGE_WORKSPACE_DIR = tmpDir;
		process.env.COJUDGE_CONTENT_DIR = path.join(tmpDir, 'content');
	});

	afterEach(() => {
		if (origWorkspace === undefined) delete process.env.COJUDGE_WORKSPACE_DIR;
		else process.env.COJUDGE_WORKSPACE_DIR = origWorkspace;
		if (origContent === undefined) delete process.env.COJUDGE_CONTENT_DIR;
		else process.env.COJUDGE_CONTENT_DIR = origContent;
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it('extracts --id, --name, and positional targets from CLI args', () => {
		expect(extractTargetFromArgs(['open', '--id', '424', '--lang', 'python'], 1)).toMatchObject({
			mode: 'id',
			query: '424',
			fileArg: null
		});
		expect(extractTargetFromArgs(['open', '--name', 'repeating', 'char'], 1)).toMatchObject({
			mode: 'name',
			query: 'repeating char',
			fileArg: null
		});
		expect(extractTargetFromArgs(['run', '424', 'sol.py'], 1)).toMatchObject({
			mode: 'auto',
			query: '424',
			fileArg: 'sol.py'
		});
	});

	it('resolves installed LeetCode IDs, fuzzy names, and reports uninstalled IDs cleanly', () => {
		const res424 = resolveProblemTarget('424', { mode: 'id' });
		expect(res424?.installed).toBe(true);
		expect(res424?.id).toBe('longest-repeating-character-replacement');
		expect(res424?.leetcodeId).toBe(424);

		const resFuzzy = resolveProblemTarget('repeating char replacement', { mode: 'name' });
		expect(resFuzzy?.installed).toBe(true);
		expect(resFuzzy?.id).toBe('longest-repeating-character-replacement');

		// LeetCode #4110 is in the offline map but not in the built-in 151 set
		const resUninstalled = resolveProblemTarget('4110', { mode: 'id' });
		expect(resUninstalled?.found).toBe(true);
		expect(resUninstalled?.installed).toBe(false);
		expect(resUninstalled?.error).toContain('not installed locally');
	});

	it('auto-discovers existing solution files in the workspace directory', () => {
		const pyFile = path.join(tmpDir, '424_longest-repeating-character-replacement.py');
		fs.writeFileSync(pyFile, 'class Solution:\n    pass\n', 'utf8');

		const found = findExistingSolutionFile('longest-repeating-character-replacement', 424);
		expect(found).not.toBeNull();
		expect(found?.filePath).toBe(pyFile);
		expect(found?.lang).toBe('python');
	});
});
