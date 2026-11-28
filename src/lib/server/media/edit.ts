import { rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '../db';
import { album, item, type Item } from '../db/schema';
import { fromLibraryPath, toLibraryPath } from '../paths';
import { getSettings } from '../settings';
import { cleanTags, safeSegment } from './clean';
import { getCoverData, saveCover } from './covers';
import { uniquePath } from './importer';
import {
	albumKey,
	indexFile,
	itemFile,
	jobs,
	libraryContext,
	removeOrphans,
	upsertArtist
} from './library';
import { storeLyrics } from './lyrics';
import { normalizeLyrics } from '../../lyrics';
import { probe } from './probe';
import { writeTags, type WriteTagsInput } from './tags';

/** Writes tags into the file (if enabled) and stores the new size/mtime. */
async function persist(it: Item, tags: WriteTagsInput) {
	const { writeTags: enabled } = await getSettings();
	if (!enabled) return;
	const file = itemFile(it);
	if (await writeTags(file, tags)) {
		const info = await stat(file);
		await db
			.update(item)
			.set({ size: info.size, mtime: Math.round(info.mtimeMs) })
			.where(eq(item.id, it.id));
	}
}

export interface AlbumPatch {
	title: string;
	artistName: string;
	year: number | null;
	genre: string | null;
}

/** Renames an album (merging it into an existing one with the same name). */
export async function updateAlbum(id: string, patch: AlbumPatch) {
	const [current] = await db.select().from(album).where(eq(album.id, id));
	if (!current) return null;
	const key = albumKey(patch.artistName, patch.title);
	const artistId = await upsertArtist(current.kind, patch.artistName);

	const [other] = await db
		.select()
		.from(album)
		.where(and(eq(album.kind, current.kind), eq(album.key, key), ne(album.id, id)));
	const targetId = other?.id ?? id;
	await db
		.update(album)
		.set({
			title: patch.title,
			key,
			artistName: patch.artistName,
			artistId,
			year: patch.year,
			genre: patch.genre,
			edited: true,
			...(other && !other.cover && current.cover
				? { cover: current.cover, coverSource: current.coverSource }
				: {})
		})
		.where(eq(album.id, targetId));

	const items = await db.select().from(item).where(eq(item.albumId, id));
	const shared = {
		albumId: targetId,
		albumName: patch.title,
		artistId,
		year: patch.year,
		genre: patch.genre,
		edited: true
	};
	// track artists that were the album artist follow the rename
	await db
		.update(item)
		.set({ ...shared, artistName: patch.artistName })
		.where(and(eq(item.albumId, id), eq(item.artistName, current.artistName)));
	await db.update(item).set(shared).where(eq(item.albumId, id));
	for (const it of items) {
		const artistName = it.artistName === current.artistName ? patch.artistName : it.artistName;
		await persist(it, {
			album: patch.title,
			albumArtist: patch.artistName,
			artist: artistName ?? undefined,
			year: patch.year,
			genre: patch.genre
		});
	}
	if (other) await db.delete(album).where(eq(album.id, id));
	await removeOrphans();
	return targetId;
}

export interface ItemPatch {
	title: string;
	artistName: string | null;
	trackNo: number | null;
	discNo: number | null;
	/** LRC or plain text, empty removes them; undefined leaves them unchanged */
	lyrics?: string;
}

/** Library path a video gets for `title`: same folder and extension, free name. */
async function videoPath(it: Item, title: string) {
	const current = itemFile(it);
	const { dir, name, ext } = path.parse(current);
	const wanted = safeSegment(title, 200);
	if (wanted === name) return it.path;
	const target = path.join(dir, `${wanted}${ext}`);
	// only the case changes on a case-insensitive file system: target "exists" but is this file
	const [a, b] = await Promise.all([stat(current), stat(target).catch(() => null)]);
	if (b && a.ino === b.ino && a.dev === b.dev) return toLibraryPath(target);
	return toLibraryPath(await uniquePath(target));
}

export class RenameDuringScanError extends Error {}

export async function updateItem(id: string, { lyrics, ...patch }: ItemPatch) {
	const [it] = await db.select().from(item).where(eq(item.id, id));
	if (!it) return;
	let file = it.path;
	if (it.kind === 'video') {
		file = await videoPath(it, patch.title);
		if (file !== it.path) {
			// a running scan would treat the old path as deleted and drop the item
			if (jobs.scanning) throw new RenameDuringScanError();
			await rename(itemFile(it), fromLibraryPath(file));
		}
	}
	await db
		.update(item)
		.set({ ...patch, path: file, edited: true })
		.where(eq(item.id, id));
	const newLyrics = lyrics === undefined ? undefined : normalizeLyrics(lyrics) || null;
	if (newLyrics !== undefined) await storeLyrics(id, newLyrics);
	await persist(
		{ ...it, path: file },
		{
			title: patch.title,
			artist: patch.artistName ?? undefined,
			trackNo: patch.trackNo,
			discNo: patch.discNo,
			lyrics: newLyrics
		}
	);
}

/** Sets the cover of an album (and embeds it into the files, if enabled). */
export async function setAlbumCover(
	id: string,
	data: Uint8Array,
	source: 'upload' | 'online' = 'upload'
) {
	const hash = await saveCover(data);
	if (!hash) return null;
	await db.update(album).set({ cover: hash, coverSource: source }).where(eq(album.id, id));
	const items = await db.select().from(item).where(eq(item.albumId, id));
	const jpeg = await getCoverData(hash);
	await db.update(item).set({ cover: hash }).where(eq(item.albumId, id));
	for (const it of items) await persist(it, { cover: jpeg });
	return hash;
}

export async function setItemCover(id: string, data: Uint8Array) {
	const hash = await saveCover(data);
	if (hash) await db.update(item).set({ cover: hash }).where(eq(item.id, id));
	return hash;
}

/** Re-reads the files of an album, applies the cleanup rules and drops hand edits. */
export async function cleanAlbum(id: string) {
	const items = await db.select().from(item).where(eq(item.albumId, id));
	await db.update(album).set({ edited: false }).where(eq(album.id, id));
	for (const it of items) {
		const file = itemFile(it);
		await db.update(item).set({ edited: false }).where(eq(item.id, it.id));
		const p = await probe(file);
		const ctx = libraryContext(it.path);
		const tags = cleanTags(p.tags, { kind: it.kind, fileName: ctx.fileName, folders: ctx.folders });
		await persist(it, tags);
		await indexFile(file, { kind: it.kind, tags, probe: p });
	}
	await removeOrphans();
}

/** Deletes items from the library, including the files. */
export async function deleteItems(ids: string[]) {
	for (const id of ids) {
		const [it] = await db.select().from(item).where(eq(item.id, id));
		if (!it) continue;
		await unlink(itemFile(it)).catch((e: NodeJS.ErrnoException) => {
			if (e.code !== 'ENOENT') throw e;
		});
		await db.delete(item).where(eq(item.id, id));
	}
	await removeOrphans();
}

export async function deleteAlbum(id: string) {
	const items = await db.select({ id: item.id }).from(item).where(eq(item.albumId, id));
	await deleteItems(items.map((i) => i.id));
}
