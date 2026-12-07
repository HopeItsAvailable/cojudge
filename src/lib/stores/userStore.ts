import { get, writable } from 'svelte/store';
import { browser } from '$app/environment';
import { isCloudRestoreInProgress, writeProgressStorageItem } from '$lib/progressBackup';
import { isApplyingCrossTabSync } from '$lib/stores/crossTabSync';

// The key we'll use to save the checkbox data in localStorage
const STORAGE_KEY = 'user-checkboxes';

// Default is an empty object mapping problem IDs to boolean checked state
const defaultValue: Record<string, boolean> = {};

function sanitizeCheckboxes(raw: unknown): Record<string, boolean> {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
	const sanitized: Record<string, boolean> = {};
	for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
		if (v === true || v === 'true') {
			sanitized[k] = true;
		}
	}
	return sanitized;
}

function sameCheckboxMap(a: Record<string, boolean>, b: Record<string, boolean>): boolean {
	const aKeys = Object.keys(a).filter((k) => a[k] === true);
	const bKeys = Object.keys(b).filter((k) => b[k] === true);
	if (aKeys.length !== bKeys.length) return false;
	for (const k of aKeys) {
		if (b[k] !== true) return false;
	}
	return true;
}

// Load initial value from localStorage when running in the browser
// and sanitize values to strict booleans to avoid truthy strings like "false"
function loadInitial(): Record<string, boolean> {
	if (!browser) return defaultValue;

	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return defaultValue;
		return sanitizeCheckboxes(JSON.parse(raw));
	} catch {
		return defaultValue;
	}
}

const initialValue = loadInitial();
const userStore = writable<Record<string, boolean>>(initialValue);

let suppressServerSync = false;
let hasHydratedFromServer = false;
let pendingSyncTimer: ReturnType<typeof setTimeout> | null = null;
let lastHydratedAt = 0;

export function setUserStoreFromServer(checkboxes: Record<string, boolean>): void {
	if (pendingSyncTimer) {
		clearTimeout(pendingSyncTimer);
		pendingSyncTimer = null;
	}
	const sanitized = sanitizeCheckboxes(checkboxes);
	if (sameCheckboxMap(get(userStore), sanitized)) return;
	suppressServerSync = true;
	try {
		userStore.set(sanitized);
	} finally {
		suppressServerSync = false;
	}
}

export async function syncUserStoreToServer(
	checkboxes: Record<string, boolean>,
	{ replace = true }: { replace?: boolean } = {}
): Promise<Record<string, boolean> | null> {
	if (!browser || typeof fetch !== 'function') return null;
	try {
		const res = await fetch('/api/progress', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				'user-checkboxes': sanitizeCheckboxes(checkboxes),
				replace
			})
		});
		if (!res.ok) return null;
		const payload = await res.json();
		return sanitizeCheckboxes(payload?.['user-checkboxes']);
	} catch {
		// Graceful offline/static fallback: localStorage still retains progress.
		return null;
	}
}

export async function hydrateUserStoreFromServer({ force = false }: { force?: boolean } = {}): Promise<void> {
	if (!browser || typeof fetch !== 'function') return;
	const now = Date.now();
	if (!force && lastHydratedAt > 0 && now - lastHydratedAt < 1500) return;
	lastHydratedAt = now;

	try {
		const res = await fetch('/api/progress', { cache: 'no-store' });
		if (!res.ok) return;
		const payload = await res.json();
		const serverCheckboxes = sanitizeCheckboxes(payload?.['user-checkboxes']);
		const serverEmptyAndNew =
			!payload?.updatedAt && Object.keys(serverCheckboxes).length === 0;
		const localCurrent = sanitizeCheckboxes(get(userStore));

		if (serverEmptyAndNew && Object.keys(localCurrent).length > 0) {
			// First-time migration from legacy browser-only localStorage to server progress.json.
			hasHydratedFromServer = true;
			await syncUserStoreToServer(localCurrent, { replace: false });
			return;
		}

		setUserStoreFromServer(serverCheckboxes);
		hasHydratedFromServer = true;
	} catch {
		// Graceful fallback to localStorage when server API is unavailable.
	}
}

if (browser) {
	let isInitialEmission = true;
	userStore.subscribe((value) => {
		writeProgressStorageItem(localStorage, STORAGE_KEY, JSON.stringify(value));
		if (isInitialEmission) {
			isInitialEmission = false;
			return;
		}
		if (
			suppressServerSync ||
			!hasHydratedFromServer ||
			isApplyingCrossTabSync(STORAGE_KEY) ||
			isCloudRestoreInProgress()
		) {
			return;
		}
		if (pendingSyncTimer) clearTimeout(pendingSyncTimer);
		const snapshot = sanitizeCheckboxes(value);
		pendingSyncTimer = setTimeout(() => {
			pendingSyncTimer = null;
			void syncUserStoreToServer(snapshot, { replace: true });
		}, 120);
	});
}

export default userStore;
