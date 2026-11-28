import {
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex
} from 'drizzle-orm/sqlite-core';

const id = () =>
	text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
	integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date());

export const KINDS = ['music', 'audiobook', 'video'] as const;
export type Kind = (typeof KINDS)[number];

export const user = sqliteTable('user', {
	id: id(),
	username: text('username').notNull().unique(),
	passwordHash: text('password_hash').notNull(),
	role: text('role', { enum: ['admin', 'user'] })
		.notNull()
		.default('user'),
	/**
	 * Password for third-party apps (Subsonic API). Random and revocable; stored in
	 * plain text because Subsonic's token auth needs it (md5(password + salt)).
	 */
	apiKey: text('api_key')
		.notNull()
		.unique()
		.$defaultFn(() => crypto.randomUUID().replaceAll('-', '')),
	createdAt: createdAt()
});

export const session = sqliteTable('session', {
	id: text('id').primaryKey(),
	userId: text('user_id')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' }),
	expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull()
});

/** App settings (signup, metadata options, ...), see lib/server/settings.ts */
export const setting = sqliteTable('setting', {
	key: text('key').primaryKey(),
	value: text('value', { mode: 'json' }).notNull()
});

/** Music artists and audiobook authors. */
export const artist = sqliteTable(
	'artist',
	{
		id: id(),
		kind: text('kind', { enum: KINDS }).notNull(),
		name: text('name').notNull(),
		/** lowercased name, for grouping */
		key: text('key').notNull(),
		createdAt: createdAt()
	},
	(t) => [uniqueIndex('artist_kind_key').on(t.kind, t.key)]
);

/** Music albums and audiobooks (a book is an album of chapter files). */
export const album = sqliteTable(
	'album',
	{
		id: id(),
		kind: text('kind', { enum: KINDS }).notNull(),
		title: text('title').notNull(),
		key: text('key').notNull(),
		artistId: text('artist_id').references(() => artist.id, { onDelete: 'set null' }),
		artistName: text('artist_name').notNull(),
		year: integer('year'),
		genre: text('genre'),
		/** cover hash, see lib/server/media/covers.ts */
		cover: text('cover'),
		coverSource: text('cover_source', {
			enum: ['embedded', 'folder', 'online', 'upload']
		}),
		/** last online cover lookup, so albums without a match aren't looked up again */
		coverCheckedAt: integer('cover_checked_at', { mode: 'timestamp' }),
		/** the user changed title/artist/year/genre by hand: rescans keep these */
		edited: integer('edited', { mode: 'boolean' }).notNull().default(false),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('album_kind_key').on(t.kind, t.key),
		index('album_artist').on(t.artistId),
		index('album_created').on(t.createdAt)
	]
);

export type Chapter = { title: string; start: number };

/** A media file: song, audiobook chapter/file or video. */
export const item = sqliteTable(
	'item',
	{
		id: id(),
		kind: text('kind', { enum: KINDS }).notNull(),
		/** relative to LIBRARY_DIR, with forward slashes */
		path: text('path').notNull().unique(),
		size: integer('size').notNull(),
		mtime: integer('mtime').notNull(),
		suffix: text('suffix').notNull(),
		mime: text('mime').notNull(),
		duration: real('duration').notNull().default(0),
		bitrate: integer('bitrate'),
		sampleRate: integer('sample_rate'),
		channels: integer('channels'),
		width: integer('width'),
		height: integer('height'),
		videoCodec: text('video_codec'),
		title: text('title').notNull(),
		artistName: text('artist_name'),
		albumName: text('album_name'),
		albumId: text('album_id').references(() => album.id, { onDelete: 'set null' }),
		artistId: text('artist_id').references(() => artist.id, { onDelete: 'set null' }),
		trackNo: integer('track_no'),
		discNo: integer('disc_no'),
		year: integer('year'),
		genre: text('genre'),
		cover: text('cover'),
		chapters: text('chapters', { mode: 'json' }).$type<Chapter[]>(),
		playCount: integer('play_count').notNull().default(0),
		lastPlayedAt: integer('last_played_at', { mode: 'timestamp' }),
		edited: integer('edited', { mode: 'boolean' }).notNull().default(false),
		createdAt: createdAt()
	},
	(t) => [
		index('item_album').on(t.albumId),
		index('item_artist').on(t.artistId),
		index('item_kind_created').on(t.kind, t.createdAt)
	]
);

/**
 * SHA-256 of every content an item's file had (as imported, after tags were written, after
 * edits), so any of these versions is recognized as a duplicate.
 */
export const itemHash = sqliteTable(
	'item_hash',
	{
		itemId: text('item_id')
			.notNull()
			.references(() => item.id, { onDelete: 'cascade' }),
		hash: text('hash').notNull()
	},
	(t) => [primaryKey({ columns: [t.itemId, t.hash] }), index('item_hash_hash').on(t.hash)]
);

/**
 * Lyrics of an item, looked up the first time they are requested (lib/server/media/lyrics.ts).
 * A row without text means none were found (looked up again after a while).
 */
export const lyrics = sqliteTable('lyrics', {
	itemId: text('item_id')
		.primaryKey()
		.references(() => item.id, { onDelete: 'cascade' }),
	/** LRC when synced, else plain text; null = none found or removed by hand */
	text: text('text'),
	source: text('source', { enum: ['embedded', 'online', 'edit'] }),
	checkedAt: integer('checked_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const playlist = sqliteTable('playlist', {
	id: id(),
	userId: text('user_id')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	/** visible to all users (read only for them) */
	public: integer('public', { mode: 'boolean' }).notNull().default(false),
	createdAt: createdAt(),
	updatedAt: integer('updated_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const playlistItem = sqliteTable(
	'playlist_item',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		playlistId: text('playlist_id')
			.notNull()
			.references(() => playlist.id, { onDelete: 'cascade' }),
		itemId: text('item_id')
			.notNull()
			.references(() => item.id, { onDelete: 'cascade' }),
		position: integer('position').notNull()
	},
	(t) => [index('playlist_item_playlist').on(t.playlistId, t.position)]
);

/** Favorites ("starred" in Subsonic). */
export const star = sqliteTable(
	'star',
	{
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		type: text('type', { enum: ['item', 'album', 'artist'] }).notNull(),
		targetId: text('target_id').notNull(),
		createdAt: createdAt()
	},
	(t) => [primaryKey({ columns: [t.userId, t.type, t.targetId] })]
);

/** Resume position per user, for audiobooks and videos (Subsonic bookmarks). */
export const progress = sqliteTable(
	'progress',
	{
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		itemId: text('item_id')
			.notNull()
			.references(() => item.id, { onDelete: 'cascade' }),
		/** seconds */
		position: real('position').notNull(),
		finished: integer('finished', { mode: 'boolean' }).notNull().default(false),
		updatedAt: integer('updated_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [primaryKey({ columns: [t.userId, t.itemId] })]
);

/** Subsonic play queue, so apps can continue on another device. */
export const playQueue = sqliteTable('play_queue', {
	userId: text('user_id')
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),
	itemIds: text('item_ids', { mode: 'json' }).$type<string[]>().notNull(),
	current: text('current'),
	/** seconds */
	position: real('position').notNull().default(0),
	changedBy: text('changed_by'),
	updatedAt: integer('updated_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

/** What happened to files from the import folder and uploads. */
export const importLog = sqliteTable('import_log', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	file: text('file').notNull(),
	status: text('status', { enum: ['imported', 'duplicate', 'failed'] }).notNull(),
	message: text('message'),
	itemId: text('item_id'),
	createdAt: createdAt()
});

export type User = typeof user.$inferSelect;
export type Album = typeof album.$inferSelect;
export type Artist = typeof artist.$inferSelect;
export type Item = typeof item.$inferSelect;
