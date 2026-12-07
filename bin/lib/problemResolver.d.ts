export interface ResolvedProblemTarget {
	found: boolean;
	installed: boolean;
	id?: string;
	slug?: string;
	leetcodeId?: number | null;
	title?: string;
	difficulty?: string;
	matchedBy?: 'id' | 'slug' | 'fuzzy';
	candidates?: Array<{
		id: string;
		slug: string;
		leetcodeId: number | null;
		title: string;
		difficulty: string;
		score?: number;
	}>;
	error?: string;
}

export interface ExtractedTargetArgs {
	mode: 'auto' | 'id' | 'name';
	query: string | null;
	fileArg: string | null;
	positional: string[];
}

export interface DiscoveredSolutionFile {
	filePath: string;
	fileName: string;
	lang: string;
	mtimeMs: number;
}

export const EXT_BY_LANG: Record<string, string>;
export const LANG_BY_EXT: Record<string, string>;
export const COJUDGE_TO_LEETCODE_LANG: Record<string, string>;

export function normalizeLangName(lang: unknown): string;
export function toLeetCodeLang(lang: string): string;
export function getWorkspaceDir(): string;
export function getWorkspaceSolutionFileName(
	slug: string,
	lang: string,
	leetcodeId?: number | null
): string;
export function loadInstalledCatalog(): Array<{
	id: string;
	slug: string;
	leetcodeId: number | null;
	title: string;
	difficulty: string;
}>;
export function resolveProblemTarget(
	query: string,
	options?: { mode?: 'auto' | 'id' | 'name'; catalog?: unknown[] | null }
): ResolvedProblemTarget | null;
export function extractTargetFromArgs(args: string[], startIdx?: number): ExtractedTargetArgs;
export function findExistingSolutionFile(
	slug: string,
	leetcodeId?: number | null,
	preferredLang?: string | null
): DiscoveredSolutionFile | null;
export function isServerReachable(port: number | string): Promise<boolean>;
export function syncSolvedToServer(
	port: number | string,
	slug: string,
	solved: boolean
): Promise<boolean>;
export function openInVsCode(filePath: string): boolean;
