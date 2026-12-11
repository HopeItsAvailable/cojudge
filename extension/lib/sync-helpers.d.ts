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
export function buildLeetCodeProblemUrl(slug: string | null | undefined): string | null;
export function getCandidateKey(item: { id?: string; slug?: string; lang?: string } | null | undefined): string;
export function isDismissedSyncedItem(
	item: { id?: string; slug?: string; lang?: string; updatedAt?: string | null; pushedAt?: string | null } | null | undefined,
	dismissedSynced: Record<string, string> | null | undefined
): boolean;
export interface PopupPushListItem {
	id: string;
	slug: string;
	leetcodeId?: number | null;
	lang?: string;
	leetcodeLang?: string;
	fileName?: string;
	code?: string;
	updatedAt?: string | null;
	pushedAt?: string | null;
	solved?: boolean;
	verdict?: string | null;
	listStatus: 'queued' | 'pushed' | 'synced' | 'workspace';
	isQueued: boolean;
	isPushed: boolean;
	isSynced: boolean;
	clearable: boolean;
}
export function buildPopupPushList(params?: {
	queued?: Array<Record<string, any>>;
	workspace?: Array<Record<string, any>>;
	pushedItems?: Array<Record<string, any>>;
	dismissedSynced?: Record<string, string>;
	maxWorkspace?: number;
}): {
	items: PopupPushListItem[];
	clearableItems: PopupPushListItem[];
	clearableCount: number;
};
export function computeClearPushedState(params?: {
	queued?: Array<Record<string, any>>;
	workspace?: Array<Record<string, any>>;
	pushedItems?: Array<Record<string, any>>;
	dismissedSynced?: Record<string, string>;
	nowIso?: string;
}): {
	clearedCount: number;
	pushedItems: Array<Record<string, any>>;
	dismissedSynced: Record<string, string>;
};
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
