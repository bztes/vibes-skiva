import { db } from './db';
import { setting } from './db/schema';

export interface Settings {
	/** anyone can create an account (the first account is always allowed and becomes admin) */
	signupOpen: boolean;
	/** apply the cleanup rules (lib/server/media/clean.ts) to imported and scanned files */
	cleanMetadata: boolean;
	/** write cleaned/edited tags and covers into the files (otherwise only the database) */
	writeTags: boolean;
	/** look up missing covers on iTunes and MusicBrainz */
	fetchCovers: boolean;
	/** look up missing lyrics on LRCLIB */
	fetchLyrics: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
	signupOpen: false,
	cleanMetadata: true,
	writeTags: true,
	fetchCovers: true,
	fetchLyrics: true
};

let cache: Settings | undefined;

export async function getSettings(): Promise<Settings> {
	if (cache) return cache;
	const rows = await db.select().from(setting);
	const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
	cache = { ...DEFAULT_SETTINGS };
	for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
		// stored keys of removed settings are ignored
		if (key in stored) cache[key] = stored[key] as never;
	}
	return cache;
}

export async function updateSettings(patch: Partial<Settings>) {
	for (const [key, value] of Object.entries(patch)) {
		if (!(key in DEFAULT_SETTINGS) || value === undefined) continue;
		await db
			.insert(setting)
			.values({ key, value })
			.onConflictDoUpdate({ target: setting.key, set: { value } });
	}
	cache = undefined;
	return getSettings();
}
