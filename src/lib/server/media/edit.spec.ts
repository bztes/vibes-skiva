import { rmSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// vite.config.ts points the folders to a temp dir under vitest; never run against real data
const { dataDir } = await import('../db');
const { libraryDir } = await import('../paths');
const root = path.dirname(dataDir);
for (const dir of [dataDir, libraryDir]) {
	if (!dir.startsWith(path.join(tmpdir(), 'vibes-test-'))) {
		throw new Error(`Refusing to run against ${dir}: not a test folder`);
	}
}
const { eq } = await import('drizzle-orm');
const { db, ensureDb } = await import('../db');
const { item } = await import('../db/schema');
const { jobs } = await import('./library');
const { updateItem, RenameDuringScanError } = await import('./edit');

const videos = path.join(libraryDir, 'videos');
const patch = (title: string) => ({ title, artistName: null, trackNo: null, discNo: null });

async function addVideo(rel: string) {
	const abs = path.join(libraryDir, rel);
	await mkdir(path.dirname(abs), { recursive: true });
	await writeFile(abs, rel);
	const [row] = await db
		.insert(item)
		.values({
			kind: 'video',
			path: rel,
			size: 1,
			mtime: 1,
			suffix: 'mp4',
			mime: 'video/mp4',
			title: 'x'
		})
		.returning();
	return row.id;
}

const pathOf = async (id: string) =>
	(await db.select({ path: item.path }).from(item).where(eq(item.id, id)))[0].path;

beforeAll(() => ensureDb());
beforeEach(async () => {
	await db.delete(item);
	rmSync(libraryDir, { recursive: true, force: true });
	jobs.scanning = false;
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('renaming a video', () => {
	it('renames the file and keeps the extension', async () => {
		const id = await addVideo('videos/old.mp4');
		await updateItem(id, patch('New: Name?'));
		expect(await pathOf(id)).toBe('videos/New_ Name_.mp4');
		expect(await readdir(videos)).toEqual(['New_ Name_.mp4']);
	});

	it('stays in its folder', async () => {
		const id = await addVideo('videos/Trips/a.mp4');
		await updateItem(id, patch('Italy'));
		expect(await pathOf(id)).toBe('videos/Trips/Italy.mp4');
	});

	it('does not overwrite another video with the same name', async () => {
		const other = await addVideo('videos/Movie.mp4');
		const id = await addVideo('videos/b.mp4');
		await updateItem(id, patch('Movie'));
		expect(await pathOf(id)).toBe('videos/Movie (2).mp4');
		expect(await pathOf(other)).toBe('videos/Movie.mp4');
		expect((await readdir(videos)).sort()).toEqual(['Movie (2).mp4', 'Movie.mp4']);
	});

	it('does not overwrite a file that only differs in case', async () => {
		await addVideo('videos/movie.mp4');
		const id = await addVideo('videos/Movie.mp4');
		await updateItem(id, patch('movie'));
		expect(await pathOf(id)).toBe('videos/movie (2).mp4');
	});

	it('keeps the file when the name stays the same', async () => {
		const id = await addVideo('videos/Movie.mp4');
		await updateItem(id, patch('Movie'));
		expect(await pathOf(id)).toBe('videos/Movie.mp4');
	});

	it('refuses while a scan is running', async () => {
		const id = await addVideo('videos/a.mp4');
		jobs.scanning = true;
		await expect(updateItem(id, patch('b'))).rejects.toBeInstanceOf(RenameDuringScanError);
		expect(await pathOf(id)).toBe('videos/a.mp4');
		expect(await readdir(videos)).toEqual(['a.mp4']);
	});
});
