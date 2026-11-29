import { copyFile, mkdir, readdir, readFile, rename, rmdir, stat, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { and, desc, eq, inArray, lt } from 'drizzle-orm';
import { db } from '../db';
import { album, importLog, item, KINDS, type Kind } from '../db/schema';
import {
	DUPLICATES_DIR,
	FAILED_DIR,
	importDir,
	libraryDir,
	toImportPath,
	toLibraryPath
} from '../paths';
import { getSettings } from '../settings';
import { cleanTags, safeSegment, type CleanedTags, type Tags, UNKNOWN_ALBUM } from './clean';
import { findFolderCover, getCoverData, saveCover } from './covers';
import { findByHash, hashFile } from './hash';
import { ext, guessKind, isImage, isMedia, KIND_DIRS, kindFromDir } from '../../media-formats';
import {
	albumKey,
	folderGroupArtist,
	type FolderTags,
	indexFile,
	type ImportRow,
	itemFile,
	jobs,
	persist,
	queueMissingCovers,
	removeOrphans,
	walkMedia
} from './library';
import { probe } from './probe';
import { writeTags } from './tags';

/**
 * Files in IMPORT_DIR are imported on request ("Import now"); uploaded files are imported
 * right after they arrive, without touching the rest of the import folder:
 * tags are cleaned, written into the file, and the file is moved into the library.
 * Failed files go to IMPORT_DIR/_failed.
 */

/** finished uploads: complete, no need to wait for them to settle */
const ready = new Set<string>();
let running: Promise<void> | null = null;
/** kinds requested while a pass was running, imported right after it */
let again: Set<Kind> | null = null;
const ALL_KINDS: ReadonlySet<Kind> = new Set(KINDS);

/** A song imported from a folder that may still get more files (uploads come one by one). */
interface Imported {
	itemId: string;
	fileName: string;
	/** tags as read from the file */
	raw: Tags;
	tags: CleanedTags;
}
/** songs imported per source folder, until the folder is done */
const imported = new Map<string, Map<string, Imported>>();

export function markReady(file: string) {
	ready.add(file);
}

/**
 * Folders an upload batch is still writing into: not cleaned up yet, so covers stay
 * for the tracks that come later (and in-flight `.part` files aren't removed).
 * Value: last upload time; a hold expires if the batch never finishes.
 */
const held = new Map<string, number>();
const HOLD_MS = 10 * 60_000;
/** released folders, cleaned up after the next pass */
const releasedDirs = new Set<string>();

export function holdDir(dir: string) {
	held.set(dir, Date.now());
}

/** Upload batch finished: folders may be cleaned up again. */
export function releaseHeldDirs() {
	for (const dir of held.keys()) releasedDirs.add(dir);
	held.clear();
	importUploads();
}

function isHeld(dir: string) {
	for (const [d, at] of held) {
		if (Date.now() - at > HOLD_MS) held.delete(d);
		else if (d === dir || d.startsWith(dir + path.sep)) return true;
	}
	return false;
}

/**
 * "Import now": imports the files of the given kinds in the import folder (now, or right
 * after the current pass). Files of other kinds stay in the import folder.
 */
export function kickImport(kinds: readonly Kind[] = KINDS) {
	schedule(kinds);
}

/** Stops "Import now" after the current file; the rest stays in the import folder. Uploads go on. */
export function cancelImport() {
	again?.clear();
	jobs.importFiles = jobs.importFiles.filter((r) => r.status !== 'queued');
}

/** Removes a file (path relative to IMPORT_DIR) from the list; a queued one is not imported. */
export function removeFromImport(rel: string) {
	jobs.importFiles = jobs.importFiles.filter((r) => r.path !== rel || r.status === 'active');
}

/** Clears the finished files from the list. */
export function clearImportList() {
	jobs.importFiles = jobs.importFiles.filter((r) => r.status === 'queued' || r.status === 'active');
}

/** After an upload: imports only the uploaded files, never the rest of the import folder. */
export function importUploads() {
	schedule([]);
}

function schedule(kinds: readonly Kind[]) {
	if (running) {
		again ??= new Set();
		for (const k of kinds) again.add(k);
		return;
	}
	running = importPass(new Set(kinds))
		.catch((e) => console.error('[stream] import failed', e))
		.finally(() => {
			running = null;
			if (again) {
				const next = [...again];
				again = null;
				schedule(next);
			}
		});
}

/**
 * Imports the finished uploads (any kind) and, for `kinds`, the files lying in the import folder.
 */
async function importPass(kinds: ReadonlySet<Kind>) {
	const due: string[] = [];
	/** folder files, listed on the library page (uploads are listed by the uploader) */
	const rows = new Map<string, ImportRow>();
	for (const file of ready) {
		if (existsSync(file)) due.push(file);
		else ready.delete(file);
	}
	if (kinds.size) {
		for await (const file of walkMedia(importDir, [
			path.join(importDir, FAILED_DIR),
			path.join(importDir, DUPLICATES_DIR)
		])) {
			if (ready.has(file)) continue;
			// type known from the folder: skip unwanted files without probing them
			const dirKind = kindFromDir(toImportPath(file).split('/')[0]);
			if (dirKind && !kinds.has(dirKind)) continue;
			const info = await stat(file).catch(() => null);
			if (!info) continue;
			// changed in the last few seconds: probably still being copied, left for the next run
			if (Date.now() - info.mtimeMs > 5000) {
				due.push(file);
				rows.set(file, { path: toImportPath(file), size: info.size, status: 'queued' });
			}
		}
	}
	const dirs = new Set(releasedDirs);
	releasedDirs.clear();
	const folderTags: FolderTags = new Map();

	if (due.length) {
		// albums in order, tracks in order
		due.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
		// a new "Import now" starts a new list; cancel and remove take files out of it
		if (rows.size) jobs.importFiles = due.flatMap((f) => rows.get(f) ?? []);
		jobs.importing = true;
		jobs.importQueue = due.length;
		try {
			for (const file of due) {
				jobs.importQueue--;
				const row = rows.get(file);
				if (row && !jobs.importFiles.includes(row)) continue;
				jobs.importCurrent = toImportPath(file);
				if (row) row.status = 'active';
				dirs.add(path.dirname(file));
				const upload = ready.has(file);
				const result = await importFile(file, upload ? ALL_KINDS : kinds, folderTags);
				if (result) ready.delete(file);
				if (!row) continue;
				if (result)
					Object.assign(row, {
						status: result.status === 'imported' ? 'done' : result.status,
						message: result.message
					});
				// not of a selected type: stays in the import folder
				else jobs.importFiles = jobs.importFiles.filter((r) => r !== row);
			}
		} finally {
			jobs.importing = false;
			jobs.importCurrent = null;
			jobs.importQueue = 0;
		}
	}
	for (const dir of dirs) await cleanupDir(dir);
	for (const dir of imported.keys()) if (!isHeld(dir)) imported.delete(dir);
	if (!due.length) return;
	await trimLog();
	void queueMissingCovers();
}

async function log(
	file: string,
	status: 'imported' | 'duplicate' | 'failed',
	message?: string,
	itemId?: string
) {
	await db.insert(importLog).values({ file, status, message, itemId });
}

async function trimLog() {
	const [row] = await db
		.select({ id: importLog.id })
		.from(importLog)
		.orderBy(desc(importLog.id))
		.limit(1)
		.offset(2000);
	if (row) await db.delete(importLog).where(lt(importLog.id, row.id));
}

/** Where a file goes in the library. */
export function destination(kind: Kind, tags: CleanedTags, fileName: string, suffix: string) {
	const dir = KIND_DIRS[kind];
	if (kind === 'video') return path.join(libraryDir, dir, `${safeSegment(tags.title)}.${suffix}`);
	const artistDir = safeSegment(tags.albumArtist);
	const albumDir = safeSegment(tags.album ?? UNKNOWN_ALBUM);
	if (kind === 'audiobook') {
		// keep the original file names: their order is the chapter order
		return path.join(
			libraryDir,
			dir,
			artistDir,
			albumDir,
			`${safeSegment(fileName, 160)}.${suffix}`
		);
	}
	const disc = tags.discNo && tags.discNo > 1 ? `${tags.discNo}-` : '';
	const track = tags.trackNo ? `${disc}${String(tags.trackNo).padStart(2, '0')} ` : '';
	return path.join(
		libraryDir,
		dir,
		artistDir,
		albumDir,
		`${track}${safeSegment(tags.title, 150)}.${suffix}`
	);
}

async function moveFile(from: string, to: string) {
	await mkdir(path.dirname(to), { recursive: true });
	try {
		await rename(from, to);
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
		// import and library on different file systems
		await copyFile(from, to);
		await unlink(from);
	}
}

/** `file`, or `name (2).ext`, `name (3).ext`, ... if it is taken. */
export async function uniquePath(file: string) {
	if (!existsSync(file)) return file;
	const { dir, name, ext: e } = path.parse(file);
	for (let i = 2; ; i++) {
		const next = path.join(dir, `${name} (${i})${e}`);
		if (!existsSync(next)) return next;
	}
}

export interface ImportResult {
	status: 'imported' | 'duplicate' | 'failed';
	message: string;
}

/**
 * Imports one file. Never throws: failures are logged and the file moved aside.
 * Returns null if the file is not of one of `kinds` and was left in place.
 */
export async function importFile(
	file: string,
	kinds: ReadonlySet<Kind> = new Set(KINDS),
	folderTags?: FolderTags
): Promise<ImportResult | null> {
	const rel = toImportPath(file);
	const segs = rel.split('/');
	const dirKind = kindFromDir(segs[0]);
	const folders = segs.slice(dirKind ? 1 : 0, -1);
	const fileName = path.parse(file).name;
	try {
		const settings = await getSettings();
		const p = await probe(file);
		const kind = dirKind ?? guessKind(file, p.tags.genre, p.duration);
		if (!kinds.has(kind)) return null;
		// mix tapes: the other songs of the album in the folder, also the ones imported before
		const sourceDir = path.dirname(file);
		const earlier = imported.get(sourceDir);
		const groupArtist = await folderGroupArtist(file, kind, p.tags, {
			folders,
			clean: true,
			cache: folderTags,
			extra: earlierRaw(earlier)
		});
		// always cleaned for the target path; only written/stored with cleanMetadata on
		const tags = cleanTags(p.tags, { kind, fileName, folders, groupArtist });

		// same content already in the library (also as it was before tags were written into it)
		// (the target check covers library files not hashed yet)
		const hash = await hashFile(file);
		const known = await findByHash(hash);
		let target = destination(kind, tags, fileName, ext(file));
		const sameAsTarget =
			!known &&
			(await stat(target).catch(() => null))?.size === (await stat(file)).size &&
			(await hashFile(target).catch(() => null)) === hash;
		if (known || sameAsTarget) {
			await moveFile(file, await uniquePath(path.join(importDir, DUPLICATES_DIR, rel)));
			const message = `Already in the library: ${known ?? toLibraryPath(target)}`;
			await log(rel, 'duplicate', message);
			return { status: 'duplicate', message };
		}
		target = await uniquePath(target);

		// cover: embedded, else image next to the file, else the album's existing cover
		let cover: Uint8Array | null = null;
		let folderCover: string | null = null;
		if (!p.picture && kind !== 'video') {
			folderCover = await findFolderCover(sourceDir);
			if (folderCover) {
				const hash = await saveCover(await readFile(folderCover));
				if (hash) cover = await getCoverData(hash);
			} else {
				const [known] = await db
					.select({ cover: album.cover })
					.from(album)
					.where(
						and(
							eq(album.kind, kind),
							eq(album.key, albumKey(tags.albumArtist, tags.album ?? tags.title))
						)
					);
				if (known?.cover) cover = await getCoverData(known.cover);
			}
		}

		await moveFile(file, target);

		if (settings.writeTags && settings.cleanMetadata) {
			await writeTags(target, { ...tags, cover });
		}
		// keep the folder image with the album, for other players
		if (folderCover) await keepFolderCover(folderCover, path.dirname(target));

		const rewritten = settings.writeTags && settings.cleanMetadata;
		const indexed = await indexFile(target, {
			kind,
			tags: settings.cleanMetadata ? tags : undefined,
			// writing tags doesn't change the stream, only the picture (if a cover was embedded)
			probe: rewritten && cover ? { ...p, picture: { data: cover, format: 'image/jpeg' } } : p,
			// unchanged unless tags were written
			hash: rewritten ? undefined : hash,
			importHash: rewritten ? hash : undefined,
			groupArtist
		});
		await log(rel, 'imported', toLibraryPath(target), indexed.id);
		if (kind === 'music') {
			if (groupArtist && earlier) await regroup(earlier.values(), tags);
			const entry = { itemId: indexed.id, fileName, raw: p.tags, tags };
			imported.set(sourceDir, (earlier ?? new Map()).set(file, entry));
		}
		return { status: 'imported', message: toLibraryPath(target) };
	} catch (e) {
		const message = (e as Error).message;
		console.error(`[stream] import of ${rel} failed:`, message);
		try {
			if (existsSync(file))
				await moveFile(file, await uniquePath(path.join(importDir, FAILED_DIR, rel)));
		} catch {
			/* stays where it is and is retried */
		}
		await log(rel, 'failed', message);
		return { status: 'failed', message };
	}
}

function* earlierRaw(earlier: Map<string, Imported> | undefined): Generator<[string, Tags]> {
	for (const [f, e] of earlier ?? []) yield [f, e.raw];
}

/** Copies a folder image next to the album as cover.<ext>, unless there is one. */
async function keepFolderCover(image: string, dir: string) {
	const dest = path.join(dir, `cover${path.extname(image).toLowerCase()}`);
	if (!existsSync(dest)) await copyFile(image, dest).catch(() => undefined);
}

/**
 * Moves songs imported before into the album of `tags`, once a later song of the folder
 * showed that the album has another album artist (a mix tape: Various Artists).
 */
async function regroup(entries: Iterable<Imported>, tags: CleanedTags) {
	const settings = await getSettings();
	const stale = [...entries].filter(
		(e) => e.tags.album === tags.album && e.tags.albumArtist !== tags.albumArtist
	);
	if (!stale.length) return;
	const rows = await db
		.select()
		.from(item)
		.where(
			inArray(
				item.id,
				stale.map((e) => e.itemId)
			)
		);
	const byId = new Map(rows.map((it) => [it.id, it]));
	const moved = new Map<string, string>(); // old folder → new folder
	for (const e of stale) {
		const it = byId.get(e.itemId);
		if (!it || it.edited) continue;
		e.tags = { ...e.tags, albumArtist: tags.albumArtist };
		const from = itemFile(it);
		const to = await uniquePath(destination('music', e.tags, e.fileName, ext(from)));
		await moveFile(from, to);
		moved.set(path.dirname(from), path.dirname(to));
		const row = { ...it, path: toLibraryPath(to) };
		await db.update(item).set({ path: row.path }).where(eq(item.id, it.id));
		if (settings.cleanMetadata) await persist(row, { albumArtist: e.tags.albumArtist });
		await indexFile(to, {
			kind: 'music',
			tags: settings.cleanMetadata ? e.tags : undefined,
			groupArtist: tags.albumArtist
		});
	}
	if (!moved.size) return;
	for (const [from, to] of moved) {
		// the folder cover goes along
		const cover = await findFolderCover(from);
		if (cover) await keepFolderCover(cover, to);
		await cleanupDir(from, libraryDir);
	}
	await removeOrphans();
}

/** Removes folders that only have images/text files left, up to the kind folder. */
async function cleanupDir(dir: string, root = importDir) {
	const stop = new Set([root, ...Object.values(KIND_DIRS).map((d) => path.join(root, d))]);
	let current = dir;
	while (current.startsWith(root + path.sep) && !stop.has(current)) {
		if (isHeld(current)) return;
		const entries = await readdir(current).catch(() => null);
		if (!entries) return;
		if (entries.some((f) => isMedia(f) || !isLeftover(f))) return;
		for (const f of entries) await unlink(path.join(current, f)).catch(() => undefined);
		await rmdir(current).catch(() => undefined);
		current = path.dirname(current);
	}
}

const isLeftover = (f: string) =>
	isImage(f) || /\.(nfo|txt|m3u8?|cue|log|sfv|url|db|ini|ds_store)$/i.test(f) || f.startsWith('.');
