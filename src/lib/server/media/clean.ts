/**
 * Metadata cleanup rules. Pure functions, used for imports, scans and the
 * "Clean up" action. Missing values are derived from file and folder names.
 */
import type { Kind } from '../db/schema';

export interface Tags {
	title?: string | null;
	artist?: string | null;
	albumArtist?: string | null;
	album?: string | null;
	trackNo?: number | null;
	discNo?: number | null;
	year?: number | null;
	genre?: string | null;
	/** compilation flag (TCMP / cpil): a various artists album */
	compilation?: boolean;
}

export interface FileContext {
	kind: Kind;
	/** file name without extension */
	fileName: string;
	/** names of the folders between the kind root and the file, outermost first */
	folders: string[];
	/** album artist from the other files of the album, see `groupArtist` */
	groupArtist?: string | null;
}

export interface CleanedTags {
	title: string;
	artist: string;
	albumArtist: string;
	album: string | null;
	trackNo: number | null;
	discNo: number | null;
	year: number | null;
	genre: string | null;
}

export const UNKNOWN_ARTIST = 'Unknown Artist';
export const UNKNOWN_AUTHOR = 'Unknown Author';
export const UNKNOWN_ALBUM = 'Unknown Album';
export const VARIOUS = 'Various Artists';

const JUNK_WORDS =
	'official(?: music| lyrics?)? (?:video|audio|visuali[sz]er)|music video|lyrics?(?: video)?|audio(?: only)?|visuali[sz]er|explicit|clean|hd|hq|4k|full album|free download|out now';

const JUNK: RegExp[] = [
	// (Official Video), [HQ], 【Lyrics】 ...
	new RegExp(String.raw`\s*[([【](?:${JUNK_WORDS})[)\]】]`, 'gi'),
	// [320kbps], (128 kbit/s)
	/\s*[([]\s*\d{2,4}\s?(?:kbps|kbit\/s|kb\/s)\s*[)\]]/gi,
	// URLs and "- www.site.com" suffixes
	/\s*[-–|]?\s*[([]?(?:https?:\/\/)?www\.[^\s)\]]+[)\]]?/gi,
	/\s*[([](?:https?:\/\/)?[\w-]+\.(?:com|net|org|ru|to|cc|info|me|fm)[^\s)\]]*[)\]]/gi
];

/** Collapses whitespace and removes junk like "(Official Video)" or URLs. */
export function cleanText(value: string | null | undefined): string | null {
	if (value == null) return null;
	// eslint-disable-next-line no-control-regex -- null bytes from broken ID3 tags
	let s = String(value).replace(/\u0000/g, '');
	for (const re of JUNK) s = s.replace(re, '');
	s = s
		.replace(/[\s\u00a0]+/g, ' ')
		.replace(/^[\s\-–_.,;:|]+|[\s\-–_,;:|]+$/g, '')
		.trim();
	return s || null;
}

const SMALL_WORDS = new Set(
	'a an and as at but by for in nor of on or the to vs via der die das und von zu im am'.split(' ')
);

/** Title case, only for text that is all lowercase or ALL CAPS (keeps "AC/DC", "iPhone", ...). */
export function fixCase(value: string): string {
	const letters = value.replace(/[^\p{L}]/gu, '');
	if (letters.length < 4) return value;
	const allLower = letters === letters.toLowerCase();
	// single upper case words are usually names: "ABBA", "AC/DC"
	const allUpper = letters === letters.toUpperCase() && value.trim().includes(' ');
	if (!allLower && !allUpper) return value;
	return value
		.toLowerCase()
		.split(' ')
		.map((word, i) =>
			i > 0 && SMALL_WORDS.has(word)
				? word
				: word.replace(/^([("'[]*)(\p{L})/u, (_, pre: string, c: string) => pre + c.toUpperCase())
		)
		.join(' ');
}

const tidy = (value: string | null | undefined) => {
	const s = cleanText(value);
	return s ? fixCase(s) : null;
};

const TRACK_PREFIX = /^\s*(?:(\d{1,2})[-.])?(\d{1,3})\s*(?:[-._)]\s*|\s+(?=\D))/;

/** "01 - Title", "1-03. Title", "07 Title" → { track, disc, rest } */
export function splitTrackPrefix(name: string) {
	const m = name.match(TRACK_PREFIX);
	if (!m) return { rest: name, trackNo: null, discNo: null };
	const rest = name.slice(m[0].length);
	// "1984" is a title, not a track number
	if (!rest.trim() || (m[2].length === 3 && Number(m[2]) > 199)) {
		return { rest: name, trackNo: null, discNo: null };
	}
	return {
		rest,
		trackNo: Number(m[2]),
		discNo: m[1] ? Number(m[1]) : null
	};
}

/** Parses a file name like "01 - Artist - Title" or "Artist_-_Title". */
export function parseFileName(fileName: string) {
	let name = fileName;
	if (!name.includes(' ') && /[_.]/.test(name)) name = name.replace(/[_.]+/g, ' ');
	name = name.replace(/_/g, ' ');
	const { rest, trackNo, discNo } = splitTrackPrefix(name);
	const parts = rest
		.split(/\s+[-–]\s+/)
		.map((p) => cleanText(p))
		.filter(Boolean) as string[];
	if (parts.length >= 2) {
		return { artist: parts[0], title: parts.slice(1).join(' - '), trackNo, discNo };
	}
	return { artist: null, title: cleanText(rest) ?? cleanText(fileName), trackNo, discNo };
}

/** "Artist - Album (2001)" / "Album [2001]" / "2001 - Album" → parts */
export function parseFolderName(folder: string) {
	let name = folder.replace(/_/g, ' ');
	let year: number | null = null;
	const ym = name.match(/\s*[([](\d{4})[)\]]\s*$/) ?? name.match(/^(\d{4})\s*[-–.]\s+/);
	if (ym) {
		year = validYear(Number(ym[1]));
		name = name.replace(ym[0], ' ');
	}
	// drop format notes like "[FLAC]", "(320)"
	name = name.replace(/\s*[([](?:flac|mp3|aac|m4a|m4b|\d{3}|cd\s?\d?|web|vinyl)[)\]]/gi, '');
	const parts = name
		.split(/\s+[-–]\s+/)
		.map((p) => cleanText(p))
		.filter(Boolean) as string[];
	if (parts.length >= 2) return { artist: parts[0], album: parts.slice(1).join(' - '), year };
	return { artist: null, album: cleanText(name), year };
}

const DISC_FOLDER = /^(?:cd|disc|disk|teil|part)\s*(\d{1,2})$/i;

function validYear(y: number | null | undefined) {
	return y && y >= 1000 && y <= 2100 ? y : null;
}

export function normalizeArtist(name: string | null): string | null {
	if (!name) return null;
	if (
		/^(?:va|v\.a\.?|various|various artists?|diverse|verschiedene(?: interpreten)?)$/i.test(name)
	) {
		return VARIOUS;
	}
	return name;
}

function normalizeGenre(genre: string | null | undefined) {
	// eslint-disable-next-line no-control-regex -- multiple genres are null separated in ID3v2.4
	const g = cleanText(genre?.split(/[;/]|\u0000/)[0]);
	if (!g) return null;
	// ID3v1 numeric genres like "(17)" are useless without a table
	if (/^\(?\d+\)?$/.test(g)) return null;
	return g.length <= 3 ? g.toUpperCase() : fixCase(g.charAt(0).toUpperCase() + g.slice(1));
}

/** Disc number, album folder and artist folder from the folder names. */
function folderParts(names: string[]) {
	const folders = [...names];
	let disc: number | null = null;
	// ".../Album/CD2/file" → disc 2, album folder is the parent
	const dm = folders.at(-1)?.match(DISC_FOLDER);
	if (dm) {
		disc = Number(dm[1]);
		folders.pop();
	}
	const albumFolder = folders.length ? parseFolderName(folders.at(-1)!) : null;
	const artistFolder = folders.length >= 2 ? cleanText(folders.at(-2)) : null;
	const raw = albumFolder?.artist ?? artistFolder;
	return { disc, albumFolder, folderArtist: normalizeArtist(raw ? fixCase(raw) : null) };
}

/** Artist named by the folders ("Artist/Album/file", "Artist - Album/file"), if any. */
export const folderArtist = (folders: string[]) => folderParts(folders).folderArtist;

/** Lookup key of a name: case, unicode form and spacing don't matter. */
export const keyOf = (s: string) => s.toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();

/** "Artist feat. Other" → "Artist" */
const mainArtist = (artist: string) =>
	artist.replace(/\s*[([]?\s*\b(?:feat|ft|featuring)\b\.?\s.*$/i, '').trim() || artist;

/**
 * Album artist of an album without album artist tags, from the tags of the files of the
 * same album (`files`, the file itself included): Various Artists for a mix tape, else the
 * artist of most tracks (so tracks "feat." someone stay on the album). Null if the album
 * artist tags or the track artists already decide it.
 */
export function groupArtist(tags: Tags, files: Tags[]): string | null {
	const albumOf = (t: Tags) => {
		const a = tidy(t.album);
		return a ? keyOf(a) : null;
	};
	const key = albumOf(tags);
	if (!key) return null;
	const same = files.filter((t) => albumOf(t) === key);
	if (same.some((t) => t.compilation)) return VARIOUS;
	if (same.length < 2 || same.some((t) => cleanText(t.albumArtist))) return null;
	const counts = new Map<string, { name: string; n: number }>();
	const full = new Set<string>();
	let total = 0;
	for (const t of same) {
		const artist = normalizeArtist(tidy(t.artist));
		if (!artist) continue;
		total++;
		full.add(keyOf(artist));
		const name = mainArtist(artist);
		const c = counts.get(keyOf(name)) ?? { name, n: 0 };
		c.n++;
		counts.set(keyOf(name), c);
	}
	if (full.size < 2) return null;
	const top = [...counts.values()].reduce((a, b) => (b.n > a.n ? b : a));
	return top.n * 2 > total ? top.name : VARIOUS;
}

/**
 * Cleans the tags of one file and fills missing values from its file and folder names.
 * Folder conventions: music/<Artist>/<Album>/file, audiobooks/<Author>/<Book>/file
 * (and "Artist - Album" folder names).
 */
export function cleanTags(tags: Tags, ctx: FileContext): CleanedTags {
	const fromFile = parseFileName(ctx.fileName);
	const { disc, albumFolder, folderArtist } = folderParts(ctx.folders);

	let title = tidy(tags.title);
	let trackNo = tags.trackNo || null;
	let discNo = tags.discNo || disc;

	if (title) {
		// "01 - Title" in the title tag itself
		const split = splitTrackPrefix(title);
		if (split.trackNo !== null && (!trackNo || split.trackNo === trackNo)) {
			title = tidy(split.rest) ?? title;
			trackNo ??= split.trackNo;
		}
	} else if (/^\s*\d{1,3}\s*$/.test(ctx.fileName)) {
		// "01.mp3": only a number
		trackNo ??= Number(ctx.fileName);
		title = `${ctx.kind === 'audiobook' ? 'Chapter' : 'Track'} ${Number(ctx.fileName)}`;
	} else {
		title = fromFile.title ? fixCase(fromFile.title) : ctx.fileName;
	}
	trackNo ??= fromFile.trackNo;
	discNo ??= fromFile.discNo;

	let artist = normalizeArtist(tidy(tags.artist));
	let albumArtist = normalizeArtist(tidy(tags.albumArtist));
	let album = tidy(tags.album);
	let year = validYear(tags.year);

	artist ??= albumArtist ?? (fromFile.artist ? fixCase(fromFile.artist) : null) ?? folderArtist;
	albumArtist ??= (tags.compilation ? VARIOUS : null) ?? folderArtist ?? ctx.groupArtist ?? artist;
	album ??= albumFolder?.album ? fixCase(albumFolder.album) : null;
	year ??= albumFolder?.year ?? null;

	if (ctx.kind === 'audiobook') {
		// a book without album tag or folder is a single file book
		album ??= title;
	}
	// every song belongs to an album, so apps that browse by album find it
	if (ctx.kind === 'music') album ??= UNKNOWN_ALBUM;

	const unknown = ctx.kind === 'audiobook' ? UNKNOWN_AUTHOR : UNKNOWN_ARTIST;
	return {
		title: title.slice(0, 300),
		artist: (artist ?? albumArtist ?? unknown).slice(0, 200),
		albumArtist: (albumArtist ?? artist ?? unknown).slice(0, 200),
		album: album?.slice(0, 300) ?? null,
		trackNo: trackNo && trackNo > 0 && trackNo < 1000 ? trackNo : null,
		discNo: discNo && discNo > 0 && discNo < 100 ? discNo : null,
		year,
		genre: normalizeGenre(tags.genre)
	};
}

/** Removes characters that are not allowed in file names on common file systems. */
export function safeSegment(value: string, max = 120) {
	const s = value
		// eslint-disable-next-line no-control-regex -- control characters are invalid in file names
		.replace(/[/\\:*?"<>|\u0000-\u001f]/g, '_')
		.replace(/\s+/g, ' ')
		.replace(/^[.\s]+|[.\s]+$/g, '')
		.slice(0, max)
		.trim();
	return s || '_';
}
