import { createHash, timingSafeEqual } from 'node:crypto';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db';
import { album, artist, item, playQueue, user, type Kind, type User } from '../db/schema';
import {
	createPlaylist,
	deletePlaylist,
	editPlaylist,
	existingItemIds,
	findItemByName,
	genres,
	getAlbum,
	getArtist,
	getPlaylist,
	getTrack,
	getTracks,
	listAlbums,
	listArtists,
	listPlaylists,
	listTracks,
	ownedPlaylist,
	recordPlay,
	renamePlaylist,
	setPlaylistPublic,
	saveProgress,
	search,
	setPlaylistItems,
	setStar,
	starredIds,
	userProgress,
	type AlbumSort
} from '../catalog';
import { getCoverFile } from '../media/covers';
import { jobs, scanLibrary } from '../media/library';
import { getItemLyrics } from '../media/lyrics';
import { plainLyrics } from '../../lyrics';
import { downloadItem, serveFile, streamItem } from '../media/stream';
import { mimeOf } from '../../media-formats';
import type { AlbumCard, ArtistCard, Track } from '../../types';
import { ERR, respond, respondError, SubsonicError } from './response';

/** Subsonic API (http://www.subsonic.org/pages/api.jsp) with OpenSubsonic extensions. */

const FOLDERS: { id: number; name: string; kind: Kind }[] = [
	{ id: 1, name: 'Music', kind: 'music' },
	{ id: 2, name: 'Audiobooks', kind: 'audiobook' }
];
const IGNORED_ARTICLES = 'The El La Los Las Le Les Die Der Das';

class Params {
	constructor(private params: URLSearchParams) {}
	get(name: string) {
		const v = this.params.get(name);
		return v === null || v === '' ? null : v;
	}
	all(name: string) {
		return this.params.getAll(name).filter(Boolean);
	}
	require(name: string) {
		const v = this.get(name);
		if (v === null) throw ERR.missing(name);
		return v;
	}
	int(name: string, fallback: number, max = Infinity) {
		const v = Number(this.get(name));
		return Number.isFinite(v) && this.get(name) !== null
			? Math.min(Math.max(0, Math.trunc(v)), max)
			: fallback;
	}
	bool(name: string, fallback: boolean) {
		const v = this.get(name);
		return v === null ? fallback : v === 'true' || v === '1';
	}
}

async function readParams(request: Request, url: URL) {
	const params = new URLSearchParams(url.searchParams);
	// OpenSubsonic formPost: parameters in a form body
	if (
		request.method === 'POST' &&
		request.headers.get('content-type')?.includes('application/x-www-form-urlencoded')
	) {
		for (const [k, v] of new URLSearchParams(await request.text())) params.append(k, v);
	}
	return new Params(params);
}

const safeEqual = (a: string, b: string) => {
	const x = Buffer.from(a);
	const y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
};

/** Apps log in with the app password from the account page (user.apiKey). */
async function authenticate(p: Params): Promise<User> {
	const apiKey = p.get('apiKey');
	if (apiKey) {
		const [u] = await db.select().from(user).where(eq(user.apiKey, apiKey));
		if (!u) throw new SubsonicError(44, 'Invalid API key');
		return u;
	}
	const username = p.get('u');
	if (!username) throw ERR.missing('u');
	const [u] = await db.select().from(user).where(eq(user.username, username.toLowerCase()));
	const token = p.get('t');
	const salt = p.get('s');
	let password = p.get('p');
	if (u && token && salt) {
		const expected = createHash('md5')
			.update(u.apiKey + salt)
			.digest('hex');
		if (safeEqual(expected, token.toLowerCase())) return u;
	} else if (u && password) {
		if (password.startsWith('enc:')) password = Buffer.from(password.slice(4), 'hex').toString();
		if (safeEqual(password, u.apiKey)) return u;
	}
	await new Promise((r) => setTimeout(r, 300));
	throw ERR.auth();
}

// --- mapping --------------------------------------------------------------------

interface Ctx {
	user: User;
	starredItems: Map<string, Date>;
	starredAlbums: Map<string, Date>;
	starredArtists: Map<string, Date>;
}

const iso = (d: Date | null | undefined) => d?.toISOString();
const folderOf = (kind: Kind) => (kind === 'audiobook' ? 2 : 1);

function child(t: Track, ctx: Ctx, extra: Record<string, unknown> = {}) {
	const isVideo = t.kind === 'video';
	return {
		id: t.id,
		parent: t.albumId ?? undefined,
		isDir: false,
		title: t.title,
		album: t.albumName ?? undefined,
		artist: t.artistName ?? undefined,
		track: t.trackNo ?? undefined,
		discNumber: t.discNo ?? undefined,
		year: t.year ?? undefined,
		genre: t.genre ?? undefined,
		coverArt: t.cover ?? undefined,
		size: t.size,
		contentType: mimeOf(t.path),
		suffix: t.suffix,
		duration: Math.round(t.duration),
		bitRate: t.bitrate ?? undefined,
		path: t.path,
		playCount: t.playCount,
		created: iso(t.createdAt),
		starred: iso(ctx.starredItems.get(t.id)),
		albumId: t.albumId ?? undefined,
		artistId: t.artistId ?? undefined,
		type: isVideo ? 'video' : t.kind === 'audiobook' ? 'audiobook' : 'music',
		isVideo,
		mediaType: isVideo ? 'video' : 'song',
		musicFolderId: isVideo ? undefined : folderOf(t.kind),
		...extra
	};
}

function albumId3(a: AlbumCard, ctx: Ctx) {
	return {
		id: a.id,
		name: a.title,
		title: a.title,
		album: a.title,
		artist: a.artistName,
		artistId: a.artistId ?? undefined,
		coverArt: a.cover ?? undefined,
		songCount: a.itemCount,
		duration: Math.round(a.duration),
		created: iso(a.createdAt),
		year: a.year ?? undefined,
		genre: a.genre ?? undefined,
		starred: iso(ctx.starredAlbums.get(a.id)),
		isDir: true,
		parent: a.artistId ?? undefined,
		mediaType: 'album',
		musicFolderId: folderOf(a.kind)
	};
}

function artistId3(a: ArtistCard, ctx: Ctx) {
	return {
		id: a.id,
		name: a.name,
		coverArt: a.cover ?? undefined,
		albumCount: a.albumCount,
		starred: iso(ctx.starredArtists.get(a.id))
	};
}

function folderKinds(p: Params): Kind[] {
	const id = p.get('musicFolderId');
	const folder = FOLDERS.find((f) => String(f.id) === id);
	return folder ? [folder.kind] : FOLDERS.map((f) => f.kind);
}

const ARTICLES = new Set(IGNORED_ARTICLES.toLowerCase().split(' '));

function indexed(artists: ArtistCard[], ctx: Ctx) {
	const groups = new Map<string, ArtistCard[]>();
	for (const a of artists) {
		const words = a.name.split(' ');
		const name =
			words.length > 1 && ARTICLES.has(words[0].toLowerCase()) ? words.slice(1).join(' ') : a.name;
		let letter = name.charAt(0).toUpperCase();
		if (!/\p{L}/u.test(letter)) letter = '#';
		const list = groups.get(letter);
		if (list) list.push(a);
		else groups.set(letter, [a]);
	}
	return [...groups.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([name, list]) => ({ name, artist: list.map((a) => artistId3(a, ctx)) }));
}

async function artistsOf(kinds: Kind[]) {
	return (await Promise.all(kinds.map((k) => listArtists(k)))).flat();
}

async function playlistPayload(ctx: Ctx, id: string, withEntries: boolean) {
	const data = await getPlaylist(ctx.user.id, id);
	if (!data) throw ERR.notFound('Playlist');
	return {
		id: data.playlist.id,
		name: data.playlist.name,
		owner: data.owner,
		public: data.playlist.public,
		songCount: data.tracks.length,
		duration: Math.round(data.tracks.reduce((s, t) => s + t.duration, 0)),
		created: iso(data.playlist.createdAt),
		changed: iso(data.playlist.updatedAt),
		coverArt: data.tracks.find((t) => t.cover)?.cover ?? undefined,
		entry: withEntries ? data.tracks.map((t) => child(t, ctx)) : undefined
	};
}

// --- endpoints --------------------------------------------------------------------

type Handler = (
	p: Params,
	ctx: Ctx,
	request: Request
) => Promise<Record<string, unknown> | Response>;

const empty =
	(key: string, inner: Record<string, unknown> = {}) =>
	async () => ({ [key]: inner });

const handlers: Record<string, Handler> = {
	ping: async () => ({}),
	getLicense: async () => ({
		license: { valid: true, email: '', licenseExpires: '2100-01-01T00:00:00.000Z' }
	}),
	getOpenSubsonicExtensions: async () => ({
		openSubsonicExtensions: [
			{ name: 'formPost', versions: [1] },
			{ name: 'apiKeyAuthentication', versions: [1] },
			{ name: 'transcodeOffset', versions: [1] },
			{ name: 'songLyrics', versions: [1] }
		]
	}),
	getMusicFolders: async () => ({
		musicFolders: { musicFolder: FOLDERS.map(({ id, name }) => ({ id, name })) }
	}),
	getUser: async (p, ctx) => {
		const name = p.get('username') ?? ctx.user.username;
		if (name !== ctx.user.username && ctx.user.role !== 'admin') throw ERR.forbidden();
		const [u] = await db.select().from(user).where(eq(user.username, name));
		if (!u) throw ERR.notFound('User');
		return { user: userPayload(u) };
	},
	getUsers: async (_p, ctx) => {
		if (ctx.user.role !== 'admin') throw ERR.forbidden();
		const users = await db.select().from(user).orderBy(asc(user.username));
		return { users: { user: users.map(userPayload) } };
	},

	// browsing by folders
	getIndexes: async (p, ctx) => ({
		indexes: {
			lastModified: jobs.lastScan?.getTime() ?? Date.now(),
			ignoredArticles: IGNORED_ARTICLES,
			index: indexed(await artistsOf(folderKinds(p)), ctx)
		}
	}),
	getMusicDirectory: async (p, ctx) => {
		const id = p.require('id');
		const a = await getArtist(id);
		if (a) {
			return {
				directory: {
					id,
					name: a.artist.name,
					starred: iso(ctx.starredArtists.get(id)),
					child: a.albums.map((al) => ({ ...albumId3(al, ctx), title: al.title, parent: id }))
				}
			};
		}
		const al = await getAlbum(id);
		if (!al) throw ERR.notFound('Directory');
		return {
			directory: {
				id,
				parent: al.album.artistId ?? undefined,
				name: al.album.title,
				starred: iso(ctx.starredAlbums.get(id)),
				child: al.tracks.map((t) => child(t, ctx))
			}
		};
	},

	// browsing by tags
	getArtists: async (p, ctx) => ({
		artists: {
			ignoredArticles: IGNORED_ARTICLES,
			index: indexed(await artistsOf(folderKinds(p)), ctx)
		}
	}),
	getArtist: async (p, ctx) => {
		const a = await getArtist(p.require('id'));
		if (!a) throw ERR.notFound('Artist');
		return {
			artist: {
				id: a.artist.id,
				name: a.artist.name,
				coverArt: a.albums.find((al) => al.cover)?.cover ?? undefined,
				albumCount: a.albums.length,
				starred: iso(ctx.starredArtists.get(a.artist.id)),
				album: a.albums.map((al) => albumId3(al, ctx))
			}
		};
	},
	getAlbum: async (p, ctx) => {
		const a = await getAlbum(p.require('id'));
		if (!a) throw ERR.notFound('Album');
		return { album: { ...albumId3(a.album, ctx), song: a.tracks.map((t) => child(t, ctx)) } };
	},
	getSong: async (p, ctx) => {
		const t = await getTrack(p.require('id'));
		if (!t) throw ERR.notFound('Song');
		return { song: child(t, ctx) };
	},
	getVideos: async (_p, ctx) => ({
		videos: {
			video: (
				await listTracks({ where: eq(item.kind, 'video'), order: [desc(item.createdAt)] })
			).map((t) => child(t, ctx))
		}
	}),
	getGenres: async () => {
		const rows = [...(await genres('music')), ...(await genres('audiobook'))];
		return {
			genres: {
				genre: rows.map((g) => ({
					value: g.name,
					songCount: g.songCount,
					albumCount: g.albumCount
				}))
			}
		};
	},

	// lists
	getAlbumList: async (p, ctx) => ({ albumList: { album: await albumList(p, ctx) } }),
	getAlbumList2: async (p, ctx) => ({ albumList2: { album: await albumList(p, ctx) } }),
	getRandomSongs: async (p, ctx) => {
		const kinds = folderKinds(p);
		const fromYear = p.get('fromYear');
		const toYear = p.get('toYear');
		const genre = p.get('genre');
		const tracks = await listTracks({
			where: and(
				inArray(item.kind, kinds),
				genre ? eq(item.genre, genre) : undefined,
				fromYear ? sql`${item.year} >= ${Number(fromYear)}` : undefined,
				toYear ? sql`${item.year} <= ${Number(toYear)}` : undefined
			),
			order: [sql`random()`],
			limit: p.int('size', 10, 500)
		});
		return { randomSongs: { song: tracks.map((t) => child(t, ctx)) } };
	},
	getSongsByGenre: async (p, ctx) => {
		const tracks = await listTracks({
			where: and(eq(item.genre, p.require('genre')), inArray(item.kind, folderKinds(p))),
			limit: p.int('count', 10, 500),
			offset: p.int('offset', 0)
		});
		return { songsByGenre: { song: tracks.map((t) => child(t, ctx)) } };
	},
	getStarred: async (_p, ctx) => ({ starred: await starredPayload(ctx) }),
	getStarred2: async (_p, ctx) => ({ starred2: await starredPayload(ctx) }),
	getNowPlaying: empty('nowPlaying'),
	getTopSongs: empty('topSongs'),
	getSimilarSongs: empty('similarSongs'),
	getSimilarSongs2: empty('similarSongs2'),
	getArtistInfo: empty('artistInfo'),
	getArtistInfo2: empty('artistInfo2'),
	getAlbumInfo: empty('albumInfo'),
	getAlbumInfo2: empty('albumInfo'),
	getLyrics: async (p) => {
		const title = p.get('title');
		const it = title ? await findItemByName(p.get('artist'), title) : null;
		const found = it ? await getItemLyrics(it) : null;
		if (!it || !found) return { lyrics: {} };
		return {
			lyrics: {
				artist: it.artistName ?? undefined,
				title: it.title,
				value: plainLyrics(found.lines)
			}
		};
	},
	// OpenSubsonic songLyrics
	getLyricsBySongId: async (p) => {
		const it = await rawItem(p.require('id'));
		const found = await getItemLyrics(it);
		if (!found) return { lyricsList: { structuredLyrics: [] } };
		return {
			lyricsList: {
				structuredLyrics: [
					{
						displayArtist: it.artistName ?? undefined,
						displayTitle: it.title,
						lang: 'xxx',
						offset: 0,
						synced: found.synced,
						line: found.lines.map((l) => ({
							start: l.time === null ? undefined : Math.round(l.time * 1000),
							value: l.text
						}))
					}
				]
			}
		};
	},
	getPodcasts: empty('podcasts'),
	getNewestPodcasts: empty('newestPodcasts'),
	getInternetRadioStations: empty('internetRadioStations'),
	getShares: empty('shares'),
	getChatMessages: empty('chatMessages'),

	// search
	search2: async (p, ctx) => ({ searchResult2: await searchPayload(p, ctx) }),
	search3: async (p, ctx) => ({ searchResult3: await searchPayload(p, ctx) }),

	// playlists
	getPlaylists: async (_p, ctx) => {
		const lists = await listPlaylists(ctx.user.id);
		return {
			playlists: {
				playlist: lists.map((l) => ({
					id: l.id,
					name: l.name,
					owner: l.owner,
					public: l.public,
					songCount: l.itemCount,
					duration: Math.round(l.duration),
					changed: iso(l.updatedAt),
					created: iso(l.updatedAt),
					coverArt: l.covers[0]
				}))
			}
		};
	},
	getPlaylist: async (p, ctx) => ({ playlist: await playlistPayload(ctx, p.require('id'), true) }),
	createPlaylist: async (p, ctx) => {
		const songs = p.all('songId');
		let id = p.get('playlistId');
		if (id) {
			if (!(await ownedPlaylist(ctx.user.id, id))) throw ERR.notFound('Playlist');
			await setPlaylistItems(id, await existingItemIds(songs));
		} else {
			id = await createPlaylist(ctx.user.id, p.require('name'), songs);
		}
		return { playlist: await playlistPayload(ctx, id, true) };
	},
	updatePlaylist: async (p, ctx) => {
		const id = p.require('playlistId');
		if (!(await ownedPlaylist(ctx.user.id, id))) throw ERR.notFound('Playlist');
		const name = p.get('name');
		if (name) await renamePlaylist(id, name);
		const isPublic = p.get('public');
		if (isPublic !== null) await setPlaylistPublic(id, isPublic === 'true');
		await editPlaylist(id, new Set(p.all('songIndexToRemove').map(Number)), p.all('songIdToAdd'));
		return {};
	},
	deletePlaylist: async (p, ctx) => {
		const id = p.require('id');
		if (await ownedPlaylist(ctx.user.id, id)) await deletePlaylist(id);
		return {};
	},

	// annotation
	star: starHandler(true),
	unstar: starHandler(false),
	setRating: async () => ({}),
	scrobble: async (p) => {
		if (p.bool('submission', true)) await recordPlay(p.all('id'));
		return {};
	},

	// bookmarks = resume positions (audiobooks)
	getBookmarks: async (_p, ctx) => {
		const rows = (await userProgress(ctx.user.id)).filter((r) => !r.finished && r.position > 0);
		const tracks = new Map((await getTracks(rows.map((r) => r.itemId))).map((t) => [t.id, t]));
		return {
			bookmarks: {
				bookmark: rows
					.filter((r) => tracks.has(r.itemId))
					.map((r) => ({
						position: Math.round(r.position * 1000),
						username: ctx.user.username,
						created: iso(r.updatedAt),
						changed: iso(r.updatedAt),
						entry: child(tracks.get(r.itemId)!, ctx)
					}))
			}
		};
	},
	createBookmark: async (p, ctx) => {
		const t = await getTrack(p.require('id'));
		if (!t) throw ERR.notFound('Song');
		await saveProgress(ctx.user.id, t.id, Number(p.require('position')) / 1000);
		return {};
	},
	deleteBookmark: async (p, ctx) => {
		await saveProgress(ctx.user.id, p.require('id'), 0);
		return {};
	},
	getPlayQueue: async (_p, ctx) => {
		const [q] = await db.select().from(playQueue).where(eq(playQueue.userId, ctx.user.id));
		if (!q) return {};
		const tracks = await getTracks(q.itemIds);
		return {
			playQueue: {
				current: q.current ?? undefined,
				position: Math.round(q.position * 1000),
				username: ctx.user.username,
				changed: iso(q.updatedAt),
				changedBy: q.changedBy ?? undefined,
				entry: tracks.map((t) => child(t, ctx))
			}
		};
	},
	savePlayQueue: async (p, ctx) => {
		const values = {
			itemIds: p.all('id'),
			current: p.get('current'),
			position: p.int('position', 0) / 1000,
			changedBy: p.get('c'),
			updatedAt: new Date()
		};
		await db
			.insert(playQueue)
			.values({ userId: ctx.user.id, ...values })
			.onConflictDoUpdate({ target: playQueue.userId, set: values });
		return {};
	},

	// library
	getScanStatus: async () => ({ scanStatus: { scanning: jobs.scanning, count: jobs.scanned } }),
	startScan: async (_p, ctx) => {
		if (ctx.user.role !== 'admin') throw ERR.forbidden();
		void scanLibrary();
		return { scanStatus: { scanning: true, count: 0 } };
	},

	// media
	stream: async (p, _ctx, request) => {
		const t = await rawItem(p.require('id'));
		return streamItem(request, t, {
			format: p.get('format'),
			maxBitRate: p.int('maxBitRate', 0),
			start: p.int('timeOffset', 0)
		});
	},
	download: async (p, _ctx, request) => {
		return downloadItem(request, await rawItem(p.require('id')));
	},
	getCoverArt: async (p, _ctx, request) => {
		const id = p.require('id');
		const hash = await coverOf(id);
		const file = hash && (await getCoverFile(hash, p.int('size', 0) || undefined));
		if (!file) throw ERR.notFound('Cover art');
		return serveFile(request, file, 'image/jpeg', {
			'cache-control': 'public, max-age=31536000, immutable'
		});
	},
	getAvatar: async () => {
		throw ERR.notFound('Avatar');
	}
};

function userPayload(u: User) {
	return {
		username: u.username,
		email: '',
		scrobblingEnabled: true,
		adminRole: u.role === 'admin',
		settingsRole: true,
		downloadRole: true,
		uploadRole: false,
		playlistRole: true,
		coverArtRole: u.role === 'admin',
		commentRole: false,
		podcastRole: false,
		streamRole: true,
		jukeboxRole: false,
		shareRole: false,
		videoConversionRole: false,
		folder: FOLDERS.map((f) => f.id)
	};
}

async function rawItem(id: string) {
	const [t] = await db.select().from(item).where(eq(item.id, id));
	if (!t) throw ERR.notFound('Song');
	return t;
}

/** Cover ids are cover hashes; album/song/artist ids work as well. */
async function coverOf(id: string) {
	if (/^[a-f0-9]{24}$/.test(id)) return id;
	const clean = id.replace(/^(al|ar|mf|pl)-/, '');
	const [a] = await db.select({ cover: album.cover }).from(album).where(eq(album.id, clean));
	if (a?.cover) return a.cover;
	const [i] = await db
		.select({ cover: sql<string | null>`coalesce(${album.cover}, ${item.cover})` })
		.from(item)
		.leftJoin(album, eq(album.id, item.albumId))
		.where(eq(item.id, clean));
	if (i?.cover) return i.cover;
	const [ar] = await db
		.select({ cover: album.cover })
		.from(artist)
		.innerJoin(album, eq(album.artistId, artist.id))
		.where(and(eq(artist.id, clean), sql`${album.cover} is not null`))
		.limit(1);
	return ar?.cover ?? null;
}

const LIST_SORT: Record<string, AlbumSort> = {
	random: 'random',
	newest: 'newest',
	recent: 'recent',
	frequent: 'frequent',
	highest: 'frequent',
	alphabeticalByName: 'title',
	alphabeticalByArtist: 'artist',
	byYear: 'year',
	byGenre: 'title'
};

async function albumList(p: Params, ctx: Ctx) {
	const type = p.require('type');
	const kinds = folderKinds(p);
	const size = p.int('size', 10, 500);
	const offset = p.int('offset', 0);
	if (type === 'starred') {
		const ids = [...ctx.starredAlbums.keys()];
		return (await listAlbums({ ids, sort: 'title' }))
			.filter((a) => kinds.includes(a.kind))
			.slice(offset, offset + size)
			.map((a) => albumId3(a, ctx));
	}
	let where;
	if (type === 'byGenre') where = eq(album.genre, p.require('genre'));
	if (type === 'byYear') {
		const from = p.int('fromYear', 0);
		const to = p.int('toYear', 9999);
		where = sql`${album.year} between ${Math.min(from, to)} and ${Math.max(from, to)}`;
	}
	const albums = await listAlbums({
		where: and(inArray(album.kind, kinds), where),
		sort: LIST_SORT[type] ?? 'newest',
		limit: size,
		offset
	});
	// byYear from > to means descending
	if (type === 'byYear' && p.int('fromYear', 0) > p.int('toYear', 9999)) albums.reverse();
	return albums.map((a) => albumId3(a, ctx));
}

async function starredPayload(ctx: Ctx) {
	const [artists, albums, songs] = await Promise.all([
		Promise.all(FOLDERS.map((f) => listArtists(f.kind, [...ctx.starredArtists.keys()]))).then((r) =>
			r.flat()
		),
		listAlbums({ ids: [...ctx.starredAlbums.keys()], sort: 'title' }),
		getTracks([...ctx.starredItems.keys()])
	]);
	return {
		artist: artists.map((a) => artistId3(a, ctx)),
		album: albums.map((a) => albumId3(a, ctx)),
		song: songs.map((t) => child(t, ctx))
	};
}

async function searchPayload(p: Params, ctx: Ctx) {
	const q = (p.get('query') ?? '').replace(/^"|"$/g, '');
	const kinds = folderKinds(p);
	const kind = kinds.length === 1 ? kinds[0] : undefined;
	const artistCount = p.int('artistCount', 20, 1000);
	const albumCount = p.int('albumCount', 20, 1000);
	const songCount = p.int('songCount', 20, 1000);

	// empty query = everything, apps use that to sync the whole library
	if (!q.trim()) {
		const [artists, albums, songs] = await Promise.all([
			artistsOf(kinds),
			listAlbums({
				where: inArray(album.kind, kinds),
				sort: 'artist',
				limit: albumCount,
				offset: p.int('albumOffset', 0)
			}),
			listTracks({
				where: inArray(item.kind, kinds),
				order: [asc(item.albumId), asc(item.discNo), asc(item.trackNo)],
				limit: songCount,
				offset: p.int('songOffset', 0)
			})
		]);
		const artistOffset = p.int('artistOffset', 0);
		return {
			artist: artists.slice(artistOffset, artistOffset + artistCount).map((a) => artistId3(a, ctx)),
			album: albums.map((a) => albumId3(a, ctx)),
			song: songs.map((t) => child(t, ctx))
		};
	}
	const limit = Math.max(artistCount, albumCount, songCount) + 100;
	const r = await search(q, { limit, kind });
	const slice = <T>(list: T[], offset: string, n: number) =>
		list.slice(p.int(offset, 0), p.int(offset, 0) + n);
	return {
		artist: slice(r.artists, 'artistOffset', artistCount).map((a) => artistId3(a, ctx)),
		album: slice(r.albums, 'albumOffset', albumCount).map((a) => albumId3(a, ctx)),
		song: slice(
			r.tracks.filter((t) => t.kind !== 'video'),
			'songOffset',
			songCount
		).map((t) => child(t, ctx))
	};
}

function starHandler(on: boolean): Handler {
	return async (p, ctx) => {
		await setStar(ctx.user.id, 'item', p.all('id'), on);
		await setStar(ctx.user.id, 'album', p.all('albumId'), on);
		await setStar(ctx.user.id, 'artist', p.all('artistId'), on);
		return {};
	};
}

/** Handlers that never report starred state, so the starred sets aren't loaded for them. */
const NO_STARS = new Set([
	'ping',
	'stream',
	'download',
	'getCoverArt',
	'scrobble',
	'savePlayQueue',
	'star',
	'unstar'
]);

/** Entry point for /rest/<method>[.view] */
export async function handleSubsonic(request: Request, url: URL, method: string) {
	const name = method.replace(/\.view$/, '');
	let format: string | null = url.searchParams.get('f');
	try {
		const p = await readParams(request, url);
		format = p.get('f');
		const handler = handlers[name];
		if (!handler) throw new SubsonicError(0, `Unknown method: ${name}`);
		const u = await authenticate(p);
		const [starredItems, starredAlbums, starredArtists] = NO_STARS.has(name)
			? [new Map(), new Map(), new Map()]
			: await Promise.all([
					starredIds(u.id, 'item'),
					starredIds(u.id, 'album'),
					starredIds(u.id, 'artist')
				]);
		const result = await handler(
			p,
			{ user: u, starredItems, starredAlbums, starredArtists },
			request
		);
		return result instanceof Response ? result : respond(format, result);
	} catch (e) {
		if (e instanceof SubsonicError) return respondError(format, e);
		// SvelteKit errors (e.g. file missing)
		const status = (e as { status?: number }).status;
		if (status === 404) return respondError(format, ERR.notFound());
		console.error(`[stream] subsonic ${name} failed`, e);
		return respondError(format, ERR.generic((e as Error).message));
	}
}
