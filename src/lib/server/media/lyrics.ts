import { and, eq, isNull, or } from 'drizzle-orm';
import { parseFile, TimestampFormat, type ILyricsTag } from 'music-metadata/node';
import { db } from '../db';
import { lyrics, type Item } from '../db/schema';
import { getJson } from '../http';
import { fromLibraryPath } from '../paths';
import { getSettings } from '../settings';
import { UNKNOWN_ALBUM, UNKNOWN_ARTIST } from './clean';
import { hasLyrics, isLrc, parseLyrics, toLrc, type Lyrics, type LyricsSource } from '../../lyrics';

/**
 * Lyrics are looked up when first requested: tags of the file, then LRCLIB.
 * Stored as LRC when synced, else plain text.
 */

/** "none found" is cached this long, then looked up again (LRCLIB grew) */
const RETRY_AFTER = 7 * 24 * 3600_000;

type LyricsItem = Pick<
	Item,
	'id' | 'kind' | 'path' | 'title' | 'artistName' | 'albumName' | 'duration'
>;

function fromTags(tags: ILyricsTag[] | undefined): string | null {
	for (const t of tags ?? []) {
		const lines = t.syncText?.filter((l) => l.timestamp !== undefined && l.text.trim());
		if (lines?.length && t.timeStampFormat === TimestampFormat.milliseconds) {
			return toLrc(lines.map((l) => ({ time: l.timestamp! / 1000, text: l.text.trim() })));
		}
	}
	const texts = (tags ?? []).map((t) => t.text?.trim()).filter((t): t is string => !!t);
	return texts.find(isLrc) ?? texts[0] ?? null;
}

async function readEmbedded(it: LyricsItem) {
	try {
		const meta = await parseFile(fromLibraryPath(it.path), { duration: false, skipCovers: true });
		return fromTags(meta.common.lyrics);
	} catch {
		return null; // unreadable tags
	}
}

interface LrclibTrack {
	duration: number;
	instrumental: boolean;
	plainLyrics: string | null;
	syncedLyrics: string | null;
}

const lrclib = <T>(endpoint: string, params: Record<string, string>) =>
	getJson<T>(`https://lrclib.net/api/${endpoint}?${new URLSearchParams(params)}`);

const lyricsOf = (t: LrclibTrack | null | undefined) =>
	t && !t.instrumental ? t.syncedLyrics?.trim() || t.plainLyrics?.trim() || null : null;

/** Looks up lyrics on LRCLIB; null: none, undefined: lookup failed. */
async function fetchOnlineLyrics(it: LyricsItem): Promise<string | null | undefined> {
	if (!it.artistName || it.artistName === UNKNOWN_ARTIST) return null;
	const query = { track_name: it.title, artist_name: it.artistName };
	const exact = await lrclib<LrclibTrack>('get', {
		...query,
		...(it.albumName && it.albumName !== UNKNOWN_ALBUM ? { album_name: it.albumName } : {}),
		...(it.duration ? { duration: String(Math.round(it.duration)) } : {})
	});
	const found = lyricsOf(exact);
	if (found) return found;
	const results = await lrclib<LrclibTrack[]>('search', query);
	if (results === undefined && exact === undefined) return undefined;
	// same song, not another version: duration within a few seconds
	const match = (results ?? []).find(
		(r) => lyricsOf(r) && (!it.duration || Math.abs(r.duration - it.duration) <= 3)
	);
	return lyricsOf(match);
}

const toLyrics = (row: { text: string | null; source: LyricsSource | null }): Lyrics | null => {
	if (!row.text || !row.source) return null;
	const parsed = parseLyrics(row.text);
	return parsed.lines.length ? { ...parsed, source: row.source } : null;
};

async function saveRow(itemId: string, text: string | null, source: LyricsSource | null) {
	const values = { text, source, checkedAt: new Date() };
	await db
		.insert(lyrics)
		.values({ itemId, ...values })
		.onConflictDoUpdate({ target: lyrics.itemId, set: values });
}

const storedRow = async (itemId: string) =>
	(await db.select().from(lyrics).where(eq(lyrics.itemId, itemId)))[0];

const running = new Map<string, Promise<Lyrics | null>>();

/** Lyrics of an item (looked up and stored on first request). */
export function getItemLyrics(it: LyricsItem): Promise<Lyrics | null> {
	let job = running.get(it.id);
	if (!job) {
		job = lookup(it).finally(() => running.delete(it.id));
		running.set(it.id, job);
	}
	return job;
}

async function lookup(it: LyricsItem): Promise<Lyrics | null> {
	if (!hasLyrics(it.kind)) return null;
	const row = await storedRow(it.id);
	if (
		row &&
		(row.text || row.source === 'edit' || Date.now() - row.checkedAt.getTime() < RETRY_AFTER)
	) {
		return toLyrics(row);
	}

	let source: LyricsSource = 'embedded';
	let text: string | null | undefined = await readEmbedded(it);
	if (!text && (await getSettings()).fetchLyrics) {
		source = 'online';
		text = await fetchOnlineLyrics(it);
		// offline: try again next time
		if (text === undefined) return null;
	}
	const found = { text: text || null, source: text ? source : null };
	// fails (foreign key) if the item was removed meanwhile
	await saveRow(it.id, found.text, found.source).catch(() => undefined);
	return toLyrics(found);
}

/** Lyrics text for the editor: stored or embedded, never looked up online. */
export async function getEditableLyrics(it: LyricsItem) {
	const row = await storedRow(it.id);
	return (row ? row.text : await readEmbedded(it)) ?? '';
}

/** Stores hand edited lyrics (null removes them, no lookup afterwards). */
export const storeLyrics = (itemId: string, text: string | null) => saveRow(itemId, text, 'edit');

/** Forgets lyrics read from the file, after the file changed. */
export async function forgetFileLyrics(itemId: string) {
	await db
		.delete(lyrics)
		.where(
			and(eq(lyrics.itemId, itemId), or(isNull(lyrics.source), eq(lyrics.source, 'embedded')))
		);
}
