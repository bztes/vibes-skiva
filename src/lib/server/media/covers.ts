import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { Kind } from '../db/schema';
import { coversDir } from '../paths';
import { isImage } from '../../media-formats';

/**
 * Covers are stored once per content hash as jpeg (max 1200px) in DATA_DIR/covers,
 * resized versions are created on first request.
 */

const SIZES = [64, 128, 256, 512, 800];

const coverPath = (hash: string, size?: number) =>
	path.join(coversDir, hash.slice(0, 2), size ? `${hash}_${size}.jpg` : `${hash}.jpg`);

/**
 * Raw image hash -> stored cover hash. All tracks of an album usually embed the same
 * picture; this skips re-encoding it for every file during a scan or import.
 */
const saved = new Map<string, Promise<string | null>>();

export function saveCover(data: Uint8Array): Promise<string | null> {
	const raw = createHash('sha1').update(data).digest('hex');
	let hash = saved.get(raw);
	if (!hash) {
		if (saved.size >= 500) saved.clear();
		hash = encodeCover(data);
		saved.set(raw, hash);
	}
	return hash;
}

async function encodeCover(data: Uint8Array): Promise<string | null> {
	try {
		const jpeg = await sharp(data)
			.rotate()
			.resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
			.flatten({ background: '#000' })
			.jpeg({ quality: 88, mozjpeg: true })
			.toBuffer();
		const hash = createHash('sha1').update(jpeg).digest('hex').slice(0, 24);
		const file = coverPath(hash);
		if (!existsSync(file)) {
			await mkdir(path.dirname(file), { recursive: true });
			await writeFile(file, jpeg);
		}
		return hash;
	} catch (e) {
		console.warn('[stream] invalid cover image:', (e as Error).message);
		return null;
	}
}

/** Path of the cover file in (at least) the given size; null if it doesn't exist. */
export async function getCoverFile(hash: string, size?: number) {
	if (!/^[a-f0-9]{24}$/.test(hash)) return null;
	const original = coverPath(hash);
	if (!(await exists(original))) return null;
	if (!size) return original;
	const bucket = SIZES.find((s) => s >= size);
	if (!bucket) return original;
	const resized = coverPath(hash, bucket);
	if (!(await exists(resized))) {
		// a grid requests the same new size many times at once: resize only once
		let job = resizing.get(resized);
		if (!job) {
			job = sharp(original)
				.resize(bucket, bucket, { fit: 'cover', withoutEnlargement: true })
				.jpeg({ quality: 82, mozjpeg: true })
				.toFile(resized)
				.then(() => undefined)
				.finally(() => resizing.delete(resized));
			resizing.set(resized, job);
		}
		await job;
	}
	return resized;
}

const resizing = new Map<string, Promise<void>>();

const exists = (file: string) =>
	access(file).then(
		() => true,
		() => false
	);

export const getCoverData = (hash: string) => readFile(coverPath(hash));

const FOLDER_COVER =
	/^(cover|folder|front|album|albumart|albumartlarge|poster|thumb)\.(jpe?g|png|webp)$/i;

/** cover.jpg, folder.jpg, ... or the only image in a folder. */
export async function findFolderCover(dir: string) {
	try {
		const files = (await readdir(dir)).filter(isImage);
		const match = files.find((f) => FOLDER_COVER.test(f)) ?? (files.length === 1 ? files[0] : null);
		return match ? path.join(dir, match) : null;
	} catch {
		return null;
	}
}

// --- online lookup -----------------------------------------------------------

const USER_AGENT = `vibes-stream/${__APP_VERSION__} (https://github.com/bztes/vibes-stream)`;

export interface CoverCandidate {
	url: string;
	thumb: string;
	source: 'iTunes' | 'MusicBrainz';
	title: string;
	artist: string;
}

async function getJson<T>(url: string): Promise<T | null> {
	try {
		const res = await fetch(url, {
			headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
			signal: AbortSignal.timeout(10_000)
		});
		return res.ok ? ((await res.json()) as T) : null;
	} catch {
		return null;
	}
}

async function searchItunes(term: string, kind: Kind): Promise<CoverCandidate[]> {
	const entity = kind === 'audiobook' ? 'audiobook' : kind === 'video' ? 'movie' : 'album';
	const media = kind === 'audiobook' ? 'audiobook' : kind === 'video' ? 'movie' : 'music';
	const url = `https://itunes.apple.com/search?${new URLSearchParams({ term, media, entity, limit: '8' })}`;
	const json = await getJson<{
		results: {
			artworkUrl100?: string;
			collectionName?: string;
			trackName?: string;
			artistName?: string;
		}[];
	}>(url);
	return (json?.results ?? [])
		.filter((r) => r.artworkUrl100)
		.map((r) => ({
			url: r.artworkUrl100!.replace('100x100bb', '1200x1200bb'),
			thumb: r.artworkUrl100!.replace('100x100bb', '300x300bb'),
			source: 'iTunes' as const,
			title: r.collectionName ?? r.trackName ?? '',
			artist: r.artistName ?? ''
		}));
}

async function searchMusicBrainz(artist: string, album: string): Promise<CoverCandidate[]> {
	const q = `release:"${album.replace(/"/g, '')}"${artist ? ` AND artist:"${artist.replace(/"/g, '')}"` : ''}`;
	const json = await getJson<{
		releases?: { id: string; title: string; 'artist-credit'?: { name: string }[] }[];
	}>(
		`https://musicbrainz.org/ws/2/release/?${new URLSearchParams({ query: q, fmt: 'json', limit: '5' })}`
	);
	return (json?.releases ?? []).map((r) => ({
		url: `https://coverartarchive.org/release/${r.id}/front-1200`,
		thumb: `https://coverartarchive.org/release/${r.id}/front-250`,
		source: 'MusicBrainz' as const,
		title: r.title,
		artist: r['artist-credit']?.map((a) => a.name).join(', ') ?? ''
	}));
}

/** Cover candidates for the cover picker. */
export async function searchCovers(kind: Kind, artist: string, title: string) {
	const term = [artist, title].filter((s) => s && !/^unknown /i.test(s)).join(' ');
	const [itunes, mb] = await Promise.all([
		searchItunes(term, kind),
		kind === 'music' ? searchMusicBrainz(artist, title) : Promise.resolve([])
	]);
	return [...itunes, ...mb];
}

const norm = (s: string) =>
	s
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[^\p{L}\p{N}]/gu, '');

export async function downloadImage(url: string) {
	try {
		const res = await fetch(url, {
			headers: { 'user-agent': USER_AGENT },
			redirect: 'follow',
			signal: AbortSignal.timeout(20_000)
		});
		if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) return null;
		const buf = new Uint8Array(await res.arrayBuffer());
		return buf.byteLength > 15e6 ? null : buf;
	} catch {
		return null;
	}
}

/**
 * Automatic lookup: only takes a result whose title matches, so a wrong cover
 * is less likely than no cover.
 */
export async function fetchOnlineCover(kind: Kind, artist: string, title: string) {
	if (!title || /^unknown /i.test(title)) return null;
	const candidates = await searchCovers(kind, artist, title);
	const t = norm(title);
	const a = norm(artist);
	const match = candidates.find((c) => {
		const ct = norm(c.title);
		const titleOk = ct === t || ct.startsWith(t) || t.startsWith(ct);
		const artistOk =
			!a || /^unknown/.test(a) || norm(c.artist).includes(a) || a.includes(norm(c.artist));
		return titleOk && artistOk;
	});
	if (!match) return null;
	const data = await downloadImage(match.url);
	return data ? saveCover(data) : null;
}
