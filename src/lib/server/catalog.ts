import { and, asc, count, desc, eq, inArray, or, sql, sum, type SQL } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import { db } from './db';
import {
	album,
	artist,
	item,
	playlist,
	playlistItem,
	progress,
	star,
	user,
	type Item,
	type Kind
} from './db/schema';
import { needsTranscode } from '../media-formats';
import type { AlbumCard, ArtistCard, PlaylistCard, Track } from '../types';

/** Read queries used by the web UI, and the Subsonic API. */

const albumColumns = {
	id: album.id,
	kind: album.kind,
	title: album.title,
	artistName: album.artistName,
	artistId: album.artistId,
	year: album.year,
	genre: album.genre,
	cover: album.cover,
	createdAt: album.createdAt,
	itemCount: sql<number>`(select count(*) from item i where i.album_id = album.id)`.mapWith(Number),
	duration:
		sql<number>`(select coalesce(sum(i.duration), 0) from item i where i.album_id = album.id)`.mapWith(
			Number
		)
};

export type AlbumSort = 'newest' | 'title' | 'artist' | 'year' | 'random' | 'frequent' | 'recent';

const ALBUM_ORDER: Record<AlbumSort, SQL[]> = {
	newest: [desc(album.createdAt), asc(album.title)],
	title: [sql`${album.title} collate nocase`],
	artist: [
		sql`${album.artistName} collate nocase`,
		asc(album.year),
		sql`${album.title} collate nocase`
	],
	year: [desc(album.year), sql`${album.title} collate nocase`],
	random: [sql`random()`],
	frequent: [
		desc(sql`(select coalesce(sum(i.play_count), 0) from item i where i.album_id = album.id)`)
	],
	recent: [desc(sql`(select max(i.last_played_at) from item i where i.album_id = album.id)`)]
};

export async function listAlbums(
	opts: {
		kind?: Kind;
		sort?: AlbumSort;
		limit?: number;
		offset?: number;
		where?: SQL;
		ids?: string[];
	} = {}
): Promise<AlbumCard[]> {
	const filters = [
		opts.kind ? eq(album.kind, opts.kind) : undefined,
		opts.ids ? inArray(album.id, opts.ids) : undefined,
		opts.sort === 'recent'
			? sql`exists (select 1 from item i where i.album_id = album.id and i.last_played_at is not null)`
			: undefined,
		opts.sort === 'frequent'
			? sql`exists (select 1 from item i where i.album_id = album.id and i.play_count > 0)`
			: undefined,
		opts.where
	];
	return db
		.select(albumColumns)
		.from(album)
		.where(and(...filters))
		.orderBy(...ALBUM_ORDER[opts.sort ?? 'artist'])
		.limit(opts.limit ?? -1)
		.offset(opts.offset ?? 0);
}

export async function getAlbum(id: string) {
	const [row] = await db.select(albumColumns).from(album).where(eq(album.id, id));
	if (!row) return null;
	const items = await db
		.select()
		.from(item)
		.where(eq(item.albumId, id))
		.orderBy(asc(item.discNo), asc(item.trackNo), sql`${item.path} collate nocase`);
	return { album: row, tracks: items.map((i) => toTrack(i, row.cover)) };
}

export function toTrack(i: Item, albumCover?: string | null): Track {
	return {
		id: i.id,
		kind: i.kind,
		title: i.title,
		artistName: i.artistName,
		albumName: i.albumName,
		albumId: i.albumId,
		artistId: i.artistId,
		duration: i.duration,
		trackNo: i.trackNo,
		discNo: i.discNo,
		year: i.year,
		genre: i.genre,
		// album covers are what people pick by hand, so they win
		cover: albumCover ?? i.cover,
		suffix: i.suffix,
		size: i.size,
		bitrate: i.bitrate,
		width: i.width,
		height: i.height,
		transcode: needsTranscode(i.suffix, i.videoCodec),
		chapters: i.chapters,
		playCount: i.playCount,
		createdAt: i.createdAt,
		path: i.path
	};
}

/** Items with their album's cover. */
export async function listTracks(
	opts: { where?: SQL; order?: SQL[]; limit?: number; offset?: number } = {}
): Promise<Track[]> {
	const rows = await db
		.select({ item, albumCover: album.cover })
		.from(item)
		.leftJoin(album, eq(item.albumId, album.id))
		.where(opts.where)
		.orderBy(...(opts.order ?? [sql`${item.title} collate nocase`]))
		.limit(opts.limit ?? -1)
		.offset(opts.offset ?? 0);
	return rows.map((r) => toTrack(r.item, r.albumCover));
}

export async function getTrack(id: string) {
	const [t] = await listTracks({ where: eq(item.id, id) });
	return t ?? null;
}

/** A song by title and artist (case-insensitive; artist partly matching as fallback). */
export async function findItemByName(artist: string | null, title: string) {
	const rows = await db
		.select()
		.from(item)
		.where(and(eq(item.kind, 'music'), sql`lower(${item.title}) = lower(${title})`))
		.limit(50);
	const a = artist?.toLowerCase();
	return (
		rows.find((r) => !a || r.artistName?.toLowerCase() === a) ??
		(a ? rows.find((r) => r.artistName?.toLowerCase().includes(a)) : undefined) ??
		null
	);
}

export async function getTracks(ids: string[]) {
	if (!ids.length) return [];
	const rows = await listTracks({ where: inArray(item.id, ids) });
	const byId = new Map(rows.map((r) => [r.id, r]));
	return ids.map((id) => byId.get(id)).filter((t): t is Track => !!t);
}

export async function listArtists(kind: Kind, ids?: string[]): Promise<ArtistCard[]> {
	return db
		.select({
			id: artist.id,
			kind: artist.kind,
			name: artist.name,
			albumCount: sql<number>`(select count(*) from album a where a.artist_id = artist.id)`.mapWith(
				Number
			),
			cover: sql<
				string | null
			>`(select a.cover from album a where a.artist_id = artist.id and a.cover is not null order by a.year desc limit 1)`
		})
		.from(artist)
		.where(and(eq(artist.kind, kind), ids ? inArray(artist.id, ids) : undefined))
		.orderBy(sql`${artist.name} collate nocase`);
}

export async function getArtist(id: string) {
	const [row] = await db.select().from(artist).where(eq(artist.id, id));
	if (!row) return null;
	const albums = await listAlbums({ where: eq(album.artistId, id), sort: 'year' });
	const top = await listTracks({
		where: and(eq(item.artistId, id), sql`${item.playCount} > 0`),
		order: [desc(item.playCount)],
		limit: 10
	});
	return { artist: row, albums, top };
}

const escapeLike = (s: string) => s.replace(/[%_\\]/g, (c) => `\\${c}`);

function words(q: string, ...cols: AnySQLiteColumn[]) {
	const terms = q.trim().replace(/["*]/g, '').split(/\s+/).filter(Boolean).slice(0, 6);
	if (!terms.length) return undefined;
	return and(
		...terms.map((t) => or(...cols.map((c) => sql`${c} like ${`%${escapeLike(t)}%`} escape '\\'`)))
	);
}

export async function search(q: string, opts: { limit?: number; kind?: Kind } = {}) {
	const limit = opts.limit ?? 20;
	const albumWhere = words(q, album.title, album.artistName);
	const itemWhere = words(q, item.title, item.artistName, item.albumName);
	const artistWhere = words(q, artist.name);
	const [artists, albums, tracks] = await Promise.all([
		db
			.select({ id: artist.id })
			.from(artist)
			.where(and(artistWhere, opts.kind ? eq(artist.kind, opts.kind) : undefined))
			.limit(limit)
			.then((rows) => rows.map((r) => r.id)),
		listAlbums({ where: albumWhere, kind: opts.kind, sort: 'title', limit }),
		listTracks({
			where: and(itemWhere, opts.kind ? eq(item.kind, opts.kind) : undefined),
			limit: limit * 2
		})
	]);
	const artistCards = artists.length
		? [
				...(await listArtists('music', artists)),
				...(opts.kind === 'music' ? [] : await listArtists('audiobook', artists))
			]
		: [];
	return { artists: artistCards, albums, tracks };
}

export async function genres(kind: Kind = 'music') {
	return db
		.select({
			name: item.genre,
			songCount: count(),
			albumCount: sql<number>`count(distinct ${item.albumId})`.mapWith(Number)
		})
		.from(item)
		.where(and(eq(item.kind, kind), sql`${item.genre} is not null`))
		.groupBy(item.genre)
		.orderBy(sql`${item.genre} collate nocase`);
}

// --- per user -------------------------------------------------------------------

/** Starred ids of a type with the time they were starred; limited to `among` when given. */
export async function starredIds(
	userId: string,
	type: 'item' | 'album' | 'artist',
	among?: string[]
) {
	const rows = await db
		.select({ id: star.targetId, at: star.createdAt })
		.from(star)
		.where(
			and(
				eq(star.userId, userId),
				eq(star.type, type),
				among ? inArray(star.targetId, among) : undefined
			)
		)
		.orderBy(desc(star.createdAt));
	return new Map(rows.map((r) => [r.id, r.at]));
}

export async function setStar(
	userId: string,
	type: 'item' | 'album' | 'artist',
	ids: string[],
	on: boolean
) {
	if (!ids.length) return;
	if (on)
		await db
			.insert(star)
			.values(ids.map((targetId) => ({ userId, type, targetId })))
			.onConflictDoNothing();
	else
		await db
			.delete(star)
			.where(and(eq(star.userId, userId), eq(star.type, type), inArray(star.targetId, ids)));
}

export async function saveProgress(
	userId: string,
	itemIds: string | string[],
	position: number,
	finished = false
) {
	const ids = typeof itemIds === 'string' ? [itemIds] : itemIds;
	if (!ids.length) return;
	await db
		.insert(progress)
		.values(ids.map((itemId) => ({ userId, itemId, position, finished, updatedAt: new Date() })))
		.onConflictDoUpdate({
			target: [progress.userId, progress.itemId],
			set: { position, finished, updatedAt: new Date() }
		});
}

export async function userProgress(userId: string, itemIds?: string[]) {
	const rows = await db
		.select()
		.from(progress)
		.where(
			and(eq(progress.userId, userId), itemIds ? inArray(progress.itemId, itemIds) : undefined)
		)
		.orderBy(desc(progress.updatedAt));
	return rows;
}

export async function recordPlay(ids: string[]) {
	if (!ids.length) return;
	await db
		.update(item)
		.set({ playCount: sql`${item.playCount} + 1`, lastPlayedAt: new Date() })
		.where(inArray(item.id, ids));
}

/** Who may see a playlist: its owner, and everybody when it is public. */
const visibleTo = (userId: string) => or(eq(playlist.userId, userId), eq(playlist.public, true));

/** The user's own playlists and the public ones of others (own first). */
export async function listPlaylists(userId: string): Promise<PlaylistCard[]> {
	const rows = await db
		.select({
			id: playlist.id,
			name: playlist.name,
			public: playlist.public,
			owner: user.username,
			mine: sql<boolean>`${playlist.userId} = ${userId}`.mapWith(Boolean),
			updatedAt: playlist.updatedAt,
			itemCount: count(playlistItem.id),
			duration: sum(item.duration).mapWith(Number)
		})
		.from(playlist)
		.innerJoin(user, eq(user.id, playlist.userId))
		.leftJoin(playlistItem, eq(playlistItem.playlistId, playlist.id))
		.leftJoin(item, eq(item.id, playlistItem.itemId))
		.where(visibleTo(userId))
		.groupBy(playlist.id)
		.orderBy(sql`${playlist.userId} = ${userId} desc`, desc(playlist.updatedAt));
	// first 4 distinct covers of every playlist, in one query
	const coverRows = await db.all<{ playlistId: string; cover: string }>(sql`
		select playlist_id as playlistId, cover from (
			select playlist_id, cover, row_number() over (partition by playlist_id order by first) as n
			from (
				select pi.playlist_id, coalesce(a.cover, i.cover) as cover, min(pi.position) as first
				from playlist_item pi
				join playlist p on p.id = pi.playlist_id
				join item i on i.id = pi.item_id
				left join album a on a.id = i.album_id
				where (p.user_id = ${userId} or p.public = 1) and coalesce(a.cover, i.cover) is not null
				group by pi.playlist_id, coalesce(a.cover, i.cover)
			)
		) where n <= 4 order by playlist_id, n`);
	const covers = Map.groupBy(coverRows, (r) => r.playlistId);
	return rows.map((r) => ({
		...r,
		duration: r.duration || 0,
		covers: (covers.get(r.id) ?? []).map((c) => c.cover)
	}));
}

/** The playlist, if it belongs to the user. */
export async function ownedPlaylist(userId: string, id: string) {
	const [row] = await db
		.select()
		.from(playlist)
		.where(and(eq(playlist.id, id), eq(playlist.userId, userId)));
	return row ?? null;
}

/** A playlist with its tracks, if the user may see it (own or public). */
export async function getPlaylist(userId: string, id: string) {
	const [row] = await db
		.select({ playlist, owner: user.username })
		.from(playlist)
		.innerJoin(user, eq(user.id, playlist.userId))
		.where(and(eq(playlist.id, id), visibleTo(userId)));
	if (!row) return null;
	return {
		playlist: row.playlist,
		owner: row.owner,
		/** only the owner can change it */
		mine: row.playlist.userId === userId,
		tracks: await getTracks(await playlistItemIds(id))
	};
}

/** The given ids that exist in the library, in order (duplicates kept). */
export async function existingItemIds(ids: string[]) {
	if (!ids.length) return [];
	const rows = await db.select({ id: item.id }).from(item).where(inArray(item.id, ids));
	const known = new Set(rows.map((r) => r.id));
	return ids.filter((id) => known.has(id));
}

/** Replaces the entries of a playlist. */
export async function setPlaylistItems(id: string, itemIds: string[]) {
	await db.transaction(async (tx) => {
		await tx.delete(playlistItem).where(eq(playlistItem.playlistId, id));
		for (let i = 0; i < itemIds.length; i += 200) {
			const chunk = itemIds.slice(i, i + 200);
			await tx
				.insert(playlistItem)
				.values(chunk.map((itemId, j) => ({ playlistId: id, itemId, position: i + j })));
		}
		await tx.update(playlist).set({ updatedAt: new Date() }).where(eq(playlist.id, id));
	});
}

export async function createPlaylist(userId: string, name: string, itemIds: string[] = []) {
	const [created] = await db.insert(playlist).values({ userId, name }).returning();
	const ids = await existingItemIds(itemIds);
	if (ids.length) await setPlaylistItems(created.id, ids);
	return created.id;
}

export async function setPlaylistPublic(id: string, isPublic: boolean) {
	await db.update(playlist).set({ public: isPublic }).where(eq(playlist.id, id));
}

export async function renamePlaylist(id: string, name: string) {
	await db.update(playlist).set({ name, updatedAt: new Date() }).where(eq(playlist.id, id));
}

export async function deletePlaylist(id: string) {
	await db.delete(playlist).where(eq(playlist.id, id));
}

/** Appends existing items to the end of a playlist; returns how many were added. */
export async function appendToPlaylist(id: string, itemIds: string[]) {
	const ids = await existingItemIds(itemIds);
	if (!ids.length) return 0;
	await db.transaction(async (tx) => {
		const [{ last }] = await tx
			.select({ last: sql<number>`coalesce(max(${playlistItem.position}), -1)` })
			.from(playlistItem)
			.where(eq(playlistItem.playlistId, id));
		for (let i = 0; i < ids.length; i += 200) {
			await tx
				.insert(playlistItem)
				.values(
					ids
						.slice(i, i + 200)
						.map((itemId, j) => ({ playlistId: id, itemId, position: last + 1 + i + j }))
				);
		}
		await tx.update(playlist).set({ updatedAt: new Date() }).where(eq(playlist.id, id));
	});
	return ids.length;
}

/** Removes entries by index and appends new items (Subsonic updatePlaylist). */
export async function editPlaylist(id: string, removeIndexes: Set<number>, addIds: string[]) {
	if (!removeIndexes.size) return appendToPlaylist(id, addIds);
	const kept = (await playlistItemIds(id)).filter((_, i) => !removeIndexes.has(i));
	await setPlaylistItems(id, [...kept, ...(await existingItemIds(addIds))]);
}

export async function playlistItemIds(id: string) {
	const rows = await db
		.select({ itemId: playlistItem.itemId })
		.from(playlistItem)
		.where(eq(playlistItem.playlistId, id))
		.orderBy(asc(playlistItem.position));
	return rows.map((r) => r.itemId);
}
