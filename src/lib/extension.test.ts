import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
	buildPullPayload,
	extractSlugFromProblemUrl,
	extractSolvedFromGraphql,
	extractSolvedFromRestProblems,
	formatSubmissionVerdict,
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
		expect(manifest.host_permissions).toContain('https://leetcode.com/*');
		expect(manifest.host_permissions).toContain('http://localhost:5375/*');
		expect(manifest.host_permissions).not.toContain('<all_urls>');

		// Content scripts exist
		for (const cs of manifest.content_scripts || []) {
			for (const jsFile of cs.js || []) {
				expect(fs.existsSync(path.join(EXT_DIR, jsFile))).toBe(true);
			}
		}
	});

	it('complies with MV3 CSP (no inline scripts or inline event handlers in popup.html)', () => {
		const html = fs.readFileSync(path.join(EXT_DIR, 'popup.html'), 'utf8');
		// Only external script tags with src="..."
		const scriptTags = html.match(/<script\b[^>]*>/gi) || [];
		expect(scriptTags.length).toBeGreaterThan(0);
		for (const tag of scriptTags) {
			expect(tag).toMatch(/\bsrc=["'][^"']+["']/i);
		}
		expect(html).not.toMatch(/\son[a-z]+\s*=/i);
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
});
