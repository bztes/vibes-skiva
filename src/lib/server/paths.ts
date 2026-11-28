import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { IMPORT_DIR, LIBRARY_DIR } from '$app/env/private';
import { dataDir } from './db';
import { KIND_DIRS } from '../media-formats';

export const libraryDir = path.resolve(LIBRARY_DIR);
export const importDir = path.resolve(IMPORT_DIR);
export const coversDir = path.join(dataDir, 'covers');

/** Folders inside the import dir that are not imported. */
export const FAILED_DIR = '_failed';
export const DUPLICATES_DIR = '_duplicates';

export function ensureDirs() {
	for (const dir of Object.values(KIND_DIRS)) {
		mkdirSync(path.join(libraryDir, dir), { recursive: true });
		mkdirSync(path.join(importDir, dir), { recursive: true });
	}
	mkdirSync(coversDir, { recursive: true });
}

const toPosix = (p: string) => p.split(path.sep).join('/');

/** Library relative path with forward slashes, as stored in the db. */
export const toLibraryPath = (abs: string) => toPosix(path.relative(libraryDir, abs));

/** Resolves a stored path; throws if it points outside the library. */
export function fromLibraryPath(rel: string) {
	const abs = path.resolve(libraryDir, rel);
	if (abs !== libraryDir && !abs.startsWith(libraryDir + path.sep)) {
		throw new Error(`Path outside of the library: ${rel}`);
	}
	return abs;
}

export const toImportPath = (abs: string) => toPosix(path.relative(importDir, abs));
