export const DEFAULT_SERVER_URL: string;
export const LEETCODE_BASE_URL: string;
export const LEETCODE_TO_COJUDGE_LANG: Record<string, string>;
export const COJUDGE_TO_LEETCODE_LANG: Record<string, string>;
export const GQL_USER_STATUS: string;
export const GQL_SOLVED_QUESTIONS: string;
export const GQL_QUESTION_ID: string;
export const GQL_SUBMISSION_LIST: string;
export const GQL_SUBMISSION_DETAIL: string;

export function normalizeServerUrl(rawUrl: string | null | undefined): string;
export function mapLeetCodeLangToCojudge(lang: string | null | undefined): string;
export function mapCojudgeLangToLeetCode(lang: string | null | undefined): string;
export function extractSolvedFromRestProblems(payload: unknown): string[];
export function extractSolvedFromGraphql(payload: unknown): { total: number; slugs: string[] };
export function pickLatestAcceptedSubmission(
	payload: unknown
): { id: number; lang: string; timestamp: number } | null;
export function extractSlugFromProblemUrl(url: string | null | undefined): string | null;
export function formatSubmissionVerdict(checkData: unknown): {
	done: boolean;
	accepted: boolean;
	status: string;
	runtime: string | null;
	memory: string | null;
	totalCorrect: number | null;
	totalTestcases: number | null;
	compileError: string | null;
	runtimeError: string | null;
};
export function buildPullPayload(
	solvedSlugs: string[],
	solutions?: Array<{ slug: string; lang: string; code: string; timestamp?: number }>,
	options?: { overwrite?: boolean }
): {
	solvedSlugs: string[];
	solutions: Array<{ slug: string; lang: string; code: string; timestamp?: number }>;
	overwrite: boolean;
};
