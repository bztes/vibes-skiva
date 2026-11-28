import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../db';
import { album, artist, item, itemHash, type Item, type Kind } from '../db/schema';
import { fromLibraryPath, libraryDir, toLibraryPath } from '../paths';
import { getSettings } from '../settings';
import {
	cleanTags,
	cleanText,
	type CleanedTags,
	UNKNOWN_ALBUM,
	UNKNOWN_ARTIST,
	UNKNOWN_AUTHOR
} from './clean';
import { fetchOnlineCover, findFolderCover, saveCover } from './covers';
import { videoFrame } from './ffmpeg';
import { addHash, hashFile } from './hash';
import { forgetFileLyrics } from './lyrics';
import { ext, guessKind, isMedia, KIND_DIRS, kindFromDir, mimeOf } from '../../media-formats';
import { probe, type Probe } from './probe';

/** A file of the current (or last) "Import now", listed on the library page. */
export interface ImportRow {
	/** relative to IMPORT_DIR */
	path: string;
	size: number;
	/** like the list rows of the page */
	status: 'queued' | 'active' | 'done' | 'duplicate' | 'failed';
	message?: string;
}

/** Shared state of the background jobs, shown on the library page. */
export const jobs = {
	scanning: false,
	scanned: 0,
	scanTotal: 0,
	lastScan: null as Date | null,
	importing: false,
	importCurrent: null as string | null,
	importQueue: 0,
	importFiles: [] as ImportRow[],
	coverQueue: 0,
	hashQueue: 0
};

const keyOf = (s: string) => s.toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();

/** Kind and folder names of a library file: music/<Artist>/<Album>/file.mp3 */
export function libraryContext(rel: string) {
	const segs = rel.split('/');
	const kind = kindFromDir(segs[0]);
	return { kind, folders: segs.slice(kind ? 1 : 0, -1), fileName: path.parse(rel).name };
}

/** Minimal tags without the cleanup rules. */
function rawTags(p: Probe, kind: Kind, fileName: string): CleanedTags {
	const unknown = kind === 'audiobook' ? UNKNOWN_AUTHOR : UNKNOWN_ARTIST;
	const artistName = cleanText(p.tags.artist) ?? cleanText(p.tags.albumArtist) ?? unknown;
	const title = cleanText(p.tags.title) ?? fileName;
	return {
		title,
		artist: artistName,
		albumArtist: cleanText(p.tags.albumArtist) ?? artistName,
		album:
			cleanText(p.tags.album) ??
			(kind === 'audiobook' ? title : kind === 'music' ? UNKNOWN_ALBUM : null),
		trackNo: p.tags.trackNo ?? null,
		discNo: p.tags.discNo ?? null,
		year: p.tags.year ?? null,
		genre: cleanText(p.tags.genre)
	};
}

export async function upsertArtist(kind: Kind, name: string) {
	const key = keyOf(name);
	const [row] = await db
		.insert(artist)
		.values({ kind, name, key })
		.onConflictDoUpdate({ target: [artist.kind, artist.key], set: { key } })
		.returning({ id: artist.id });
	return row.id;
}

export const albumKey = (artistName: string, title: string) =>
	`${keyOf(artistName)}\u0000${keyOf(title)}`;

export async function upsertAlbum(
	kind: Kind,
	data: {
		title: string;
		artistName: string;
		artistId: string;
		year: number | null;
		genre: string | null;
	}
) {
	const key = albumKey(data.artistName, data.title);
	const [existing] = await db
		.select()
		.from(album)
		.where(and(eq(album.kind, kind), eq(album.key, key)));
	if (existing) {
		if (!existing.edited && ((!existing.year && data.year) || (!existing.genre && data.genre))) {
			await db
				.update(album)
				.set({ year: existing.year ?? data.year, genre: existing.genre ?? data.genre })
				.where(eq(album.id, existing.id));
		}
		return existing;
	}
	const [created] = await db
		.insert(album)
		.values({ kind, key, ...data })
		.onConflictDoUpdate({ target: [album.kind, album.key], set: { key } })
		.returning();
	return created;
}

interface IndexOptions {
	kind?: Kind;
	/** use these tags instead of the ones in the file (import already cleaned them) */
	tags?: CleanedTags;
	probe?: Probe;
	/** hash of the file's current content, if the caller has it */
	hash?: string;
	/** hash of the file as it was imported, before tags were written into it */
	importHash?: string;
}

/** Adds or updates one library file in the db. */
export async function indexFile(abs: string, opts: IndexOptions = {}): Promise<Item> {
	const rel = toLibraryPath(abs);
	const info = await stat(abs);
	const ctx = libraryContext(rel);
	const p = opts.probe ?? (await probe(abs));
	const kind = opts.kind ?? ctx.kind ?? guessKind(abs, p.tags.genre, p.duration);
	const settings = await getSettings();

	const [existing] = await db.select().from(item).where(eq(item.path, rel));

	let tags =
		opts.tags ??
		(settings.cleanMetadata
			? cleanTags(p.tags, { kind, fileName: ctx.fileName, folders: ctx.folders })
			: rawTags(p, kind, ctx.fileName));
	if (existing?.edited) {
		// hand edits that were not written into the file win over the file tags
		tags = {
			...tags,
			title: existing.title,
			artist: existing.artistName ?? tags.artist,
			album: existing.albumName ?? tags.album,
			trackNo: existing.trackNo,
			discNo: existing.discNo,
			year: existing.year,
			genre: existing.genre
		};
	}

	let cover = existing?.cover ?? null;
	if (p.picture) cover = (await saveCover(p.picture.data)) ?? cover;
	if (!cover && kind === 'video') {
		const frame = await videoFrame(abs, Math.min(p.duration * 0.1, 120));
		if (frame) cover = await saveCover(frame);
	}

	let albumRow: typeof album.$inferSelect | null = null;
	let artistId: string | null = null;
	if (kind !== 'video') {
		// for edited items the album is already known, keep it
		if (existing?.edited && existing.albumId) {
			[albumRow] = await db.select().from(album).where(eq(album.id, existing.albumId));
			artistId = albumRow?.artistId ?? null;
		}
		if (!albumRow) {
			artistId = await upsertArtist(kind, tags.albumArtist);
			albumRow = await upsertAlbum(kind, {
				title: tags.album ?? tags.title,
				artistName: tags.albumArtist,
				artistId,
				year: tags.year,
				genre: tags.genre
			});
		}
	}

	const values = {
		kind,
		path: rel,
		size: info.size,
		mtime: Math.round(info.mtimeMs),
		suffix: ext(abs),
		mime: mimeOf(abs),
		duration: p.duration,
		bitrate: p.bitrate ?? (p.duration ? Math.round((info.size * 8) / p.duration / 1000) : null),
		sampleRate: p.sampleRate,
		channels: p.channels,
		width: p.width,
		height: p.height,
		videoCodec: p.videoCodec,
		title: tags.title,
		artistName: kind === 'video' ? null : tags.artist,
		albumName: albumRow?.title ?? null,
		albumId: albumRow?.id ?? null,
		artistId,
		trackNo: tags.trackNo,
		discNo: tags.discNo,
		year: tags.year,
		genre: tags.genre,
		cover,
		chapters: p.chapters
	};

	const [row] = existing
		? await db.update(item).set(values).where(eq(item.id, existing.id)).returning()
		: await db.insert(item).values(values).returning();
	const unchanged = existing && existing.size === values.size && existing.mtime === values.mtime;
	const hashed =
		unchanged &&
		(await db.select({ id: itemHash.itemId }).from(itemHash).where(eq(itemHash.itemId, row.id)))
			.length > 0;
	if (!hashed) await addHash(row.id, opts.hash ?? (await hashFile(abs)));
	if (existing && !unchanged) await forgetFileLyrics(row.id);
	if (opts.importHash) await addHash(row.id, opts.importHash);

	if (albumRow && !albumRow.cover) {
		if (cover) {
			await db
				.update(album)
				.set({ cover, coverSource: 'embedded' })
				.where(and(eq(album.id, albumRow.id), isNull(album.cover)));
		} else {
			await useFolderCover(albumRow.id, path.dirname(abs));
		}
	}
	return row;
}

export async function useFolderCover(albumId: string, dir: string) {
	const file = await findFolderCover(dir);
	if (!file) return false;
	const hash = await saveCover(await readFile(file));
	if (!hash) return false;
	await db
		.update(album)
		.set({ cover: hash, coverSource: 'folder' })
		.where(and(eq(album.id, albumId), isNull(album.cover)));
	return true;
}

/** All media files below a folder, except hidden ones and the `skip` folders. */
export async function* walkMedia(dir: string, skip: string[] = []): AsyncGenerator<string> {
	let entries;
	try {
		entries = await readdir(dir, { withFileTypes: true });
	} catch {
		return;
	}
	for (const e of entries) {
		if (e.name.startsWith('.') || e.name.startsWith('@')) continue; // .Trash, @eaDir (Synology)
		const full = path.join(dir, e.name);
		if (e.isDirectory()) {
			if (!skip.includes(full)) yield* walkMedia(full, skip);
		} else if (e.isFile() && isMedia(e.name)) yield full;
	}
}

/** Removes albums and artists without items. */
export async function removeOrphans() {
	// plain SQL: the correlated subqueries need table qualified columns
	await db.run(
		sql`delete from album where not exists (select 1 from item i where i.album_id = album.id)`
	);
	await db.run(
		sql`delete from artist where not exists (select 1 from album a where a.artist_id = artist.id)
			and not exists (select 1 from item i where i.artist_id = artist.id)`
	);
}

/** Walks the whole library: indexes new and changed files, removes deleted ones. */
export async function scanLibrary(opts: { full?: boolean } = {}) {
	if (jobs.scanning) return;
	jobs.scanning = true;
	jobs.scanned = 0;
	try {
		const known = new Map(
			(
				await db
					.select({ id: item.id, path: item.path, size: item.size, mtime: item.mtime })
					.from(item)
			).map((r) => [r.path, r])
		);
		jobs.scanTotal = known.size;
		const seen = new Set<string>();
		for await (const abs of walkMedia(libraryDir)) {
			const rel = toLibraryPath(abs);
			seen.add(rel);
			jobs.scanned++;
			jobs.scanTotal = Math.max(jobs.scanTotal, jobs.scanned);
			try {
				const info = await stat(abs);
				const k = known.get(rel);
				if (!opts.full && k && k.size === info.size && k.mtime === Math.round(info.mtimeMs))
					continue;
				await indexFile(abs);
			} catch (e) {
				console.error(`[stream] failed to index ${rel}:`, (e as Error).message);
			}
		}
		const gone = [...known.values()].filter((k) => !seen.has(k.path)).map((k) => k.id);
		for (let i = 0; i < gone.length; i += 500) {
			await db.delete(item).where(inArray(item.id, gone.slice(i, i + 500)));
		}
		await removeOrphans();
		jobs.lastScan = new Date();
		void queueMissingCovers();
		void queueMissingHashes();
	} finally {
		jobs.scanning = false;
	}
}

// --- online covers -------------------------------------------------------------

let coverRunning = false;

/** Looks up covers of albums that have none, one at a time (MusicBrainz allows 1 req/s). */
export async function queueMissingCovers(opts: { retry?: boolean } = {}) {
	const settings = await getSettings();
	if (!settings.fetchCovers || coverRunning) return;
	coverRunning = true;
	try {
		const missing = await db
			.select({ id: album.id, kind: album.kind, title: album.title, artistName: album.artistName })
			.from(album)
			.where(and(isNull(album.cover), opts.retry ? undefined : isNull(album.coverCheckedAt)));
		jobs.coverQueue = missing.length;
		for (const a of missing) {
			const hash = await fetchOnlineCover(a.kind, a.artistName, a.title).catch(() => null);
			await db
				.update(album)
				.set(
					hash
						? { cover: hash, coverSource: 'online', coverCheckedAt: new Date() }
						: { coverCheckedAt: new Date() }
				)
				.where(eq(album.id, a.id));
			jobs.coverQueue--;
			await new Promise((r) => setTimeout(r, 1100));
		}
	} finally {
		coverRunning = false;
		jobs.coverQueue = 0;
	}
}

let hashRunning = false;

/** Hashes library files without a hash (indexed before hashes existed), for duplicate detection. */
export async function queueMissingHashes() {
	if (hashRunning) return;
	hashRunning = true;
	try {
		const missing = await db
			.select({ id: item.id, path: item.path })
			.from(item)
			.leftJoin(itemHash, eq(itemHash.itemId, item.id))
			.where(isNull(itemHash.hash));
		jobs.hashQueue = missing.length;
		for (const it of missing) {
			try {
				// fails (foreign key) if the item was removed meanwhile
				await addHash(it.id, await hashFile(itemFile(it)));
			} catch (e) {
				console.error(`[stream] hashing ${it.path} failed:`, (e as Error).message);
			}
			jobs.hashQueue--;
		}
	} finally {
		hashRunning = false;
		jobs.hashQueue = 0;
	}
}

/** Absolute path of an item, for streaming. */
export const itemFile = (it: Pick<Item, 'path'>) => fromLibraryPath(it.path);

export { KIND_DIRS };
