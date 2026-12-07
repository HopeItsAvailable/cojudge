export interface SearchableProblem {
	id: string;
	slug?: string;
	title?: string;
	difficulty?: string;
	leetcodeId?: number | null;
}

export interface ScoredProblemMatch<T extends SearchableProblem = SearchableProblem> {
	score: number;
	id: string;
	slug?: string;
	title?: string;
	difficulty?: string;
	leetcodeId?: number | null;
}

export function __resetLeetCodeMapCacheForTests(): void;
export function parseLeetCodeId(value: string | number | null | undefined): string | null;
export function getSlugByLeetCodeId(id: string | number | null | undefined): string | null;
export function getLeetCodeIdBySlug(slug: string | null | undefined): number | null;
export function getLeetCodeMapSize(): number;
export function stripTitleNumber(title: string | null | undefined): string;
export function scoreProblemMatch(query: string, problem: SearchableProblem): number;
export function fuzzySearchProblems<T extends SearchableProblem>(
	query: string,
	problems: T[],
	options?: { limit?: number }
): Array<T & { score: number }>;
