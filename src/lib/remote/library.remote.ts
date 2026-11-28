import * as v from 'valibot';
import { error } from '@sveltejs/kit';
import { desc, eq, inArray } from 'drizzle-orm';
import { command, query } from '$app/server';
import { db } from '#lib/server/db/index.js';
import { item, KINDS } from '#lib/server/db/schema.js';
import { requireUser, requireUserCommand } from '#lib/server/auth.js';
import { getItemLyrics } from '#lib/server/media/lyrics.js';
import { progressByItem, resumePoint } from '#lib/server/resume.js';
import {
	genres,
	getAlbum,
	getArtist,
	getTrack,
	getTracks,
	listAlbums,
	listArtists,
	listTracks,
	recordPlay,
	saveProgress as storeProgress,
	search as searchCatalog,
	setStar,
	starredIds,
	userProgress
} from '#lib/server/catalog.js';

const kind = v.picklist(KINDS);
const sort = v.picklist(['newest', 'title', 'artist', 'year', 'random', 'frequent', 'recent']);

export const getHome = query(async () => {
	const me = requireUser();
	const progress = (await userProgress(me.id)).filter((p) => !p.finished && p.position > 5);
	const tracks = await getTracks(progress.slice(0, 50).map((p) => p.itemId));
	const position = new Map(progress.map((p) => [p.itemId, p.position]));

	// one entry per book: its most recently played file
	const seenBooks = new Set<string>();
	const continueBooks = [];
	const continueVideos = [];
	for (const t of tracks) {
		if (t.kind === 'video' && continueVideos.length < 12)
			continueVideos.push({ track: t, position: position.get(t.id)! });
		if (
			t.kind === 'audiobook' &&
			t.albumId &&
			!seenBooks.has(t.albumId) &&
			continueBooks.length < 12
		) {
			seenBooks.add(t.albumId);
			continueBooks.push({ track: t, position: position.get(t.id)! });
		}
	}
	const [books, recentAlbums, recentBooks, recentVideos, played] = await Promise.all([
		listAlbums({ ids: [...seenBooks] }),
		listAlbums({ kind: 'music', sort: 'newest', limit: 12 }),
		listAlbums({ kind: 'audiobook', sort: 'newest', limit: 12 }),
		listTracks({ where: eq(item.kind, 'video'), order: [desc(item.createdAt)], limit: 12 }),
		listAlbums({ kind: 'music', sort: 'recent', limit: 12 })
	]);
	return {
		continueBooks: continueBooks.map((c) => ({
			...c,
			book: books.find((b) => b.id === c.track.albumId)!
		})),
		continueVideos,
		recentAlbums,
		recentBooks,
		recentVideos,
		played
	};
});

export const getAlbums = query(
	v.object({ kind, sort: v.optional(sort) }),
	async ({ kind, sort }) => {
		requireUser();
		return listAlbums({ kind, sort: sort ?? (kind === 'audiobook' ? 'title' : 'artist') });
	}
);

export const getAlbumDetail = query(v.string(), async (id) => {
	const me = requireUser();
	const data = await getAlbum(id);
	if (!data) error(404, 'Not found');
	const trackIds = data.tracks.map((t) => t.id);
	const [starredAlbum, starredItems, progress] = await Promise.all([
		starredIds(me.id, 'album', [id]),
		starredIds(me.id, 'item', trackIds),
		userProgress(me.id, trackIds)
	]);
	return {
		...data,
		starred: starredAlbum.has(id),
		starredTracks: trackIds.filter((t) => starredItems.has(t)),
		/** seconds played per track, -1 = finished */
		progress: progressByItem(progress),
		resume: resumePoint(trackIds, progress)
	};
});

export const getArtists = query(kind, async (k) => {
	requireUser();
	return listArtists(k);
});

export const getArtistDetail = query(v.string(), async (id) => {
	requireUser();
	const data = await getArtist(id);
	if (!data) error(404, 'Not found');
	return data;
});

const PAGE = 200;
export const getSongs = query(v.object({ page: v.number() }), async ({ page }) => {
	requireUser();
	const tracks = await listTracks({
		where: eq(item.kind, 'music'),
		limit: PAGE + 1,
		offset: page * PAGE
	});
	return { tracks: tracks.slice(0, PAGE), more: tracks.length > PAGE };
});

export const getVideos = query(async () => {
	const me = requireUser();
	const videos = await listTracks({ where: eq(item.kind, 'video'), order: [desc(item.createdAt)] });
	const progress = await userProgress(
		me.id,
		videos.map((t) => t.id)
	);
	return { videos, progress: progressByItem(progress) };
});

export const getVideo = query(v.string(), async (id) => {
	const me = requireUser();
	const track = await getTrack(id);
	if (!track || track.kind !== 'video') error(404, 'Not found');
	const [progress] = await userProgress(me.id, [id]);
	return { track, position: progress && !progress.finished ? progress.position : 0 };
});

export const getLyrics = query(v.string(), async (id) => {
	requireUser();
	const track = await getTrack(id);
	if (!track) error(404, 'Not found');
	return getItemLyrics(track);
});

export const getGenres = query(async () => {
	requireUser();
	return genres('music');
});

export const search = query(v.pipe(v.string(), v.maxLength(200)), async (q) => {
	requireUser();
	if (!q.trim()) return { artists: [], albums: [], tracks: [] };
	return searchCatalog(q, { limit: 24 });
});

export const getLiked = query(async () => {
	const me = requireUser();
	const [items, albums] = await Promise.all([
		starredIds(me.id, 'item'),
		starredIds(me.id, 'album')
	]);
	const [tracks, likedAlbums] = await Promise.all([
		getTracks([...items.keys()]),
		listAlbums({ ids: [...albums.keys()], sort: 'title' })
	]);
	return { tracks, albums: likedAlbums };
});

export const getLikedIds = query(async () => {
	const me = requireUser();
	return [...(await starredIds(me.id, 'item')).keys()];
});

export const toggleStar = command(
	v.object({ type: v.picklist(['item', 'album', 'artist']), id: v.string(), on: v.boolean() }),
	async ({ type, id, on }) => {
		const me = requireUserCommand();
		await setStar(me.id, type, [id], on);
		void getLikedIds().refresh();
	}
);

export const saveProgress = command(
	v.object({ itemId: v.string(), position: v.number(), finished: v.optional(v.boolean()) }),
	async ({ itemId, position, finished }) => {
		const me = requireUserCommand();
		const [exists] = await db.select({ id: item.id }).from(item).where(eq(item.id, itemId));
		if (exists) await storeProgress(me.id, itemId, Math.max(0, position), finished ?? false);
	}
);

/** Marks a whole book (or all videos given) as finished / not started. */
export const markFinished = command(
	v.object({ itemIds: v.array(v.string()), finished: v.boolean() }),
	async ({ itemIds, finished }) => {
		const me = requireUserCommand();
		const rows = await db.select({ id: item.id }).from(item).where(inArray(item.id, itemIds));
		await storeProgress(
			me.id,
			rows.map((r) => r.id),
			0,
			finished
		);
	}
);

export const scrobble = command(v.string(), async (id) => {
	requireUserCommand();
	await recordPlay([id]);
});
