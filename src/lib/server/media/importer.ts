import { copyFile, mkdir, readdir, readFile, rename, rmdir, stat, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { and, desc, eq, lt } from 'drizzle-orm';
import { db } from '../db';
import { album, importLog, KINDS, type Kind } from '../db/schema';
import { DUPLICATES_DIR, FAILED_DIR, importDir, libraryDir, toImportPath } from '../paths';
import { getSettings } from '../settings';
import { cleanTags, safeSegment, type CleanedTags, UNKNOWN_ALBUM } from './clean';
import { findFolderCover, getCoverData, saveCover } from './covers';
import { ext, guessKind, isImage, isMedia, KIND_DIRS, kindFromDir } from '../../media-formats';
import { albumKey, indexFile, jobs, queueMissingCovers, walkMedia } from './library';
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
			if (Date.now() - info.mtimeMs > 5000) due.push(file);
		}
	}
	const dirs = new Set(releasedDirs);
	releasedDirs.clear();

	if (due.length) {
		// albums in order, tracks in order
		due.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
		jobs.importing = true;
		jobs.importQueue = due.length;
		try {
			for (const file of due) {
				jobs.importCurrent = toImportPath(file);
				dirs.add(path.dirname(file));
				const upload = ready.has(file);
				if (await importFile(file, upload ? ALL_KINDS : kinds)) ready.delete(file);
				jobs.importQueue--;
			}
		} finally {
			jobs.importing = false;
			jobs.importCurrent = null;
			jobs.importQueue = 0;
		}
	}
	for (const dir of dirs) await cleanupDir(dir);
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

/**
 * Imports one file. Never throws: failures are logged and the file moved aside.
 * Returns false if the file is not of one of `kinds` and was left in place.
 */
export async function importFile(file: string, kinds: ReadonlySet<Kind> = new Set(KINDS)) {
	const rel = toImportPath(file);
	const segs = rel.split('/');
	const dirKind = kindFromDir(segs[0]);
	const folders = segs.slice(dirKind ? 1 : 0, -1);
	const fileName = path.parse(file).name;
	try {
		const settings = await getSettings();
		const p = await probe(file);
		const kind = dirKind ?? guessKind(file, p.tags.genre, p.duration);
		if (!kinds.has(kind)) return false;
		// always cleaned for the target path; only written/stored with cleanMetadata on
		const tags = cleanTags(p.tags, { kind, fileName, folders });

		let target = destination(kind, tags, fileName, ext(file));
		if (existsSync(target)) {
			const existing = await stat(target);
			const incoming = await stat(file);
			if (existing.size === incoming.size) {
				await moveFile(file, await uniquePath(path.join(importDir, DUPLICATES_DIR, rel)));
				await log(rel, 'duplicate', `Already in the library: ${path.relative(libraryDir, target)}`);
				return true;
			}
			target = await uniquePath(target);
		}

		// cover: embedded, else image next to the file, else the album's existing cover
		const sourceDir = path.dirname(file);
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
		if (folderCover) {
			const dest = path.join(
				path.dirname(target),
				`cover${path.extname(folderCover).toLowerCase()}`
			);
			if (!existsSync(dest)) await copyFile(folderCover, dest).catch(() => undefined);
		}

		const rewritten = settings.writeTags && settings.cleanMetadata;
		const indexed = await indexFile(target, {
			kind,
			tags: settings.cleanMetadata ? tags : undefined,
			// writing tags doesn't change the stream, only the picture (if a cover was embedded)
			probe: rewritten && cover ? { ...p, picture: { data: cover, format: 'image/jpeg' } } : p
		});
		await log(rel, 'imported', path.relative(libraryDir, target), indexed.id);
		return true;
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
		return true;
	}
}

/** Removes folders that only have images/text files left, up to the kind folder. */
async function cleanupDir(dir: string) {
	const stop = new Set([
		importDir,
		...Object.values(KIND_DIRS).map((d) => path.join(importDir, d))
	]);
	let current = dir;
	while (current.startsWith(importDir + path.sep) && !stop.has(current)) {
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
