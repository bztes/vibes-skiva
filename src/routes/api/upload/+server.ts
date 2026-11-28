import { createWriteStream } from 'node:fs';
import { mkdir, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { error, json } from '@sveltejs/kit';
import { requireAdmin } from '#lib/server/auth.js';
import { importDir } from '#lib/server/paths.js';
import { safeSegment } from '#lib/server/media/clean.js';
import { isImage, isMedia, KIND_DIRS } from '#lib/media-formats.js';
import { findByHash } from '#lib/server/media/hash.js';
import { holdDir, importUploads, markReady, releaseHeldDirs } from '#lib/server/media/importer.js';
import type { RequestHandler } from './$types';

/**
 * One file per request (streamed to disk, no size limit besides BODY_SIZE_LIMIT).
 * Headers: x-kind (music|audiobook|video|auto), x-path (file name or relative path of folder uploads).
 * The file goes into the import folder and media files are imported right away; the folder
 * is kept (covers for later tracks) until the batch ends with POST.
 */
export const PUT: RequestHandler = async ({ request }) => {
	requireAdmin();
	const kind = request.headers.get('x-kind') ?? 'auto';
	const rawPath = decodeURIComponent(request.headers.get('x-path') ?? '');
	const segments = rawPath
		.split(/[/\\]/)
		.filter((s) => s && s !== '.' && s !== '..')
		.map((s) => safeSegment(s, 200));
	const name = segments.at(-1);
	if (!name || !(isMedia(name) || isImage(name))) error(400, 'Unsupported file type');
	if (!request.body) error(400, 'Empty upload');

	const kindDir = kind in KIND_DIRS ? KIND_DIRS[kind as keyof typeof KIND_DIRS] : '';
	const target = path.join(importDir, kindDir, ...segments);
	const temp = path.join(path.dirname(target), `.${name}.${crypto.randomUUID().slice(0, 8)}.part`);
	await mkdir(path.dirname(target), { recursive: true });
	holdDir(path.dirname(target));
	try {
		await pipeline(Readable.fromWeb(request.body as never), createWriteStream(temp));
		await rename(temp, target);
	} catch (e) {
		await unlink(temp).catch(() => undefined);
		throw e;
	}
	holdDir(path.dirname(target));
	if (isMedia(name)) {
		markReady(target);
		importUploads();
	}
	return json({ ok: true });
};

/** Asked before uploading: `?hash=<sha256>` → `{ path }` of the library file with that content, or `{}`. */
export const GET: RequestHandler = async ({ url }) => {
	requireAdmin();
	const hash = url.searchParams.get('hash') ?? '';
	if (!/^[0-9a-f]{64}$/.test(hash)) error(400, 'Invalid hash');
	return json({ path: await findByHash(hash) });
};

/** Called after the last file of an upload batch: its folders can be cleaned up now. */
export const POST: RequestHandler = async () => {
	requireAdmin();
	releaseHeldDirs();
	return json({ ok: true });
};
