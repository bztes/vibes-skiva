import * as v from 'valibot';
import { error } from '@sveltejs/kit';
import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';
import { command, query } from '$app/server';
import { db } from '#lib/server/db/index.js';
import { album, importLog, item, KINDS } from '#lib/server/db/schema.js';
import { requireAdmin } from '#lib/server/auth.js';
import { getTrack, listAlbums, listTracks } from '#lib/server/catalog.js';
import { downloadImage, searchCovers as findCovers } from '#lib/server/media/covers.js';
import {
	cleanAlbum as runCleanAlbum,
	deleteAlbum as runDeleteAlbum,
	deleteItems,
	RenameDuringScanError,
	setAlbumCover,
	updateAlbum as runUpdateAlbum,
	updateItem as runUpdateItem
} from '#lib/server/media/edit.js';
import { hasFfmpeg } from '#lib/server/media/ffmpeg.js';
import { getEditableLyrics } from '#lib/server/media/lyrics.js';
import {
	cancelImport,
	clearImportList,
	kickImport,
	removeFromImport
} from '#lib/server/media/importer.js';
import { jobs, queueMissingCovers, scanLibrary } from '#lib/server/media/library.js';
import { importDir, libraryDir } from '#lib/server/paths.js';

export const getLibraryStatus = query(async () => {
	requireAdmin();
	const counts = await db
		.select({ kind: item.kind, n: count(), size: sql<number>`sum(${item.size})`.mapWith(Number) })
		.from(item)
		.groupBy(item.kind);
	return {
		jobs: { ...jobs },
		counts: Object.fromEntries(counts.map((c) => [c.kind, { files: c.n, size: c.size }])) as Record<
			string,
			{ files: number; size: number } | undefined
		>,
		ffmpeg: await hasFfmpeg(),
		libraryDir,
		importDir
	};
});

export const getImportLog = query(async () => {
	requireAdmin();
	return db.select().from(importLog).orderBy(desc(importLog.id)).limit(100);
});

export const startScan = command(v.optional(v.boolean()), async (full) => {
	requireAdmin();
	if (jobs.scanning) error(409, 'A scan is already running');
	void scanLibrary({ full: !!full }).catch((e) => console.error('[stream] scan failed', e));
});

export const runImport = command(v.optional(v.array(v.picklist(KINDS))), async (kinds) => {
	requireAdmin();
	kickImport(kinds);
});

/** Stops "Import now" after the current file. */
export const stopImport = command(async () => {
	requireAdmin();
	cancelImport();
});

/** Removes a file from the import list; a queued one is skipped (stays in the import folder). */
export const skipImportFile = command(v.string(), async (rel) => {
	requireAdmin();
	removeFromImport(rel);
});

export const clearImportFiles = command(async () => {
	requireAdmin();
	clearImportList();
});

export const fetchMissingCovers = command(async () => {
	requireAdmin();
	void queueMissingCovers({ retry: true });
});

/** Albums and items that probably need a look. */
export const getIssues = query(async () => {
	requireAdmin();
	const [noCover, unknown] = await Promise.all([
		listAlbums({ where: isNull(album.cover), sort: 'artist', limit: 200 }),
		listAlbums({
			where: sql`${album.artistName} like 'Unknown %' or ${album.title} like 'Unknown %'`,
			sort: 'artist',
			limit: 200
		})
	]);
	const videosNoCover = await listTracks({
		where: and(eq(item.kind, 'video'), isNull(item.cover)),
		limit: 200
	});
	return { noCover, unknown, videosNoCover };
});

const text = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(300));
const optionalText = v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(300)));
const optionalInt = v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(9999)));

export const updateAlbum = command(
	v.object({
		id: v.string(),
		title: text,
		artistName: text,
		year: optionalInt,
		genre: optionalText
	}),
	async ({ id, ...patch }) => {
		requireAdmin();
		const target = await runUpdateAlbum(id, { ...patch, genre: patch.genre || null });
		if (!target) error(404, 'Album not found');
		return target;
	}
);

export const updateItem = command(
	v.object({
		id: v.string(),
		title: text,
		artistName: optionalText,
		trackNo: optionalInt,
		discNo: optionalInt,
		/** LRC or plain text, empty removes them; left out: unchanged */
		lyrics: v.optional(v.pipe(v.string(), v.maxLength(100_000)))
	}),
	async ({ id, ...patch }) => {
		requireAdmin();
		try {
			await runUpdateItem(id, { ...patch, artistName: patch.artistName || null });
		} catch (e) {
			if (e instanceof RenameDuringScanError) {
				error(409, 'A library scan is running, try again when it is done');
			}
			throw e;
		}
	}
);

/** Stored or embedded lyrics as text, for the editor (no online lookup). */
export const getLyricsText = query(v.string(), async (id) => {
	requireAdmin();
	const track = await getTrack(id);
	if (!track) error(404, 'Not found');
	return getEditableLyrics(track);
});

export const cleanAlbum = command(v.string(), async (id) => {
	requireAdmin();
	await runCleanAlbum(id);
});

export const searchCovers = query(
	v.object({
		kind: v.picklist(KINDS),
		artist: v.string(),
		title: v.string()
	}),
	async ({ kind, artist, title }) => {
		requireAdmin();
		return findCovers(kind, artist, title);
	}
);

export const setCoverFromUrl = command(
	v.object({ albumId: v.string(), url: v.pipe(v.string(), v.url()) }),
	async ({ albumId, url }) => {
		requireAdmin();
		if (!/^https:\/\/([\w-]+\.)*(mzstatic\.com|coverartarchive\.org|archive\.org)\//.test(url)) {
			error(400, 'Covers can only be loaded from iTunes or the Cover Art Archive');
		}
		const data = await downloadImage(url);
		if (!data) error(502, 'Could not download the cover');
		const hash = await setAlbumCover(albumId, data, 'online');
		if (!hash) error(400, 'Invalid image');
		return hash;
	}
);

export const deleteAlbum = command(v.string(), async (id) => {
	requireAdmin();
	await runDeleteAlbum(id);
});

export const deleteItem = command(v.string(), async (id) => {
	requireAdmin();
	await deleteItems([id]);
});
