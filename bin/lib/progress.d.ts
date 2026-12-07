export interface CanonicalProgress {
	solvedSlugs: string[];
	'user-checkboxes': Record<string, boolean>;
	updatedAt: string | null;
}

export interface ParsedProgressImport {
	format: 'user-checkboxes' | 'solvedSlugs' | 'slug-array' | 'slug-list';
	solvedSlugs: string[];
	checkboxes: Record<string, boolean>;
	explicitUnchecked: string[];
}

export interface ImportProgressResult {
	format: ParsedProgressImport['format'];
	importedSlugs: string[];
	importedCount: number;
	progress: CanonicalProgress;
}

export function getStateDir(): string;
export function getProgressFile(): string;
export function normalizeSlugToken(raw: unknown): string | null;
export function normalizeCheckboxes(raw: unknown): Record<string, boolean>;
export function normalizeProgress(raw: unknown): CanonicalProgress;
export function loadProgress(): CanonicalProgress;
export function saveProgress(progress: Record<string, unknown>): CanonicalProgress;
export function parseProgressImport(input: unknown): ParsedProgressImport;
export function setProblemSolved(slug: string, solvedValue: boolean): CanonicalProgress;
export function updateProgress(payload?: Record<string, unknown>): CanonicalProgress;
export function importProgress(
	input: unknown,
	options?: { replace?: boolean }
): ImportProgressResult;
export function markProblem(
	slug: string,
	solvedValue: boolean,
	options?: { allowUnknown?: boolean }
): CanonicalProgress | null;
