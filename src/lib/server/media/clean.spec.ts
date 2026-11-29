import { describe, expect, it } from 'vitest';
import {
	cleanTags,
	cleanText,
	fixCase,
	groupArtist,
	parseFileName,
	parseFolderName,
	safeSegment,
	splitTrackPrefix,
	UNKNOWN_ALBUM,
	VARIOUS
} from './clean';

describe('cleanText', () => {
	it('removes junk and urls', () => {
		expect(cleanText('Song Title (Official Video)')).toBe('Song Title');
		expect(cleanText('Song Title [HQ] [320 kbps]')).toBe('Song Title');
		expect(cleanText('Song - www.mp3site.com')).toBe('Song');
		expect(cleanText('Song (Official Music Video) (www.site.ru)')).toBe('Song');
	});
	it('keeps meaningful brackets', () => {
		expect(cleanText('Song (Live at Wembley)')).toBe('Song (Live at Wembley)');
		expect(cleanText('Song (Remix)')).toBe('Song (Remix)');
	});
	it('collapses whitespace and returns null for empty', () => {
		expect(cleanText('  a   b  ')).toBe('a b');
		expect(cleanText('   ')).toBeNull();
		expect(cleanText(undefined)).toBeNull();
	});
});

describe('fixCase', () => {
	it('title cases all lower or all upper text', () => {
		expect(fixCase('the dark side of the moon')).toBe('The Dark Side of the Moon');
		expect(fixCase('BOHEMIAN RHAPSODY')).toBe('Bohemian Rhapsody');
	});
	it('keeps mixed case', () => {
		expect(fixCase('AC/DC')).toBe('AC/DC');
		expect(fixCase('iPhone Song')).toBe('iPhone Song');
	});
});

describe('splitTrackPrefix', () => {
	it('splits track numbers', () => {
		expect(splitTrackPrefix('01 - Intro')).toEqual({ rest: 'Intro', trackNo: 1, discNo: null });
		expect(splitTrackPrefix('1-03. Song')).toEqual({ rest: 'Song', trackNo: 3, discNo: 1 });
		expect(splitTrackPrefix('07 Song')).toEqual({ rest: 'Song', trackNo: 7, discNo: null });
	});
	it('keeps years and numeric titles', () => {
		expect(splitTrackPrefix('1984').trackNo).toBeNull();
		expect(splitTrackPrefix('999 Problems').trackNo).toBeNull();
	});
});

describe('parseFileName / parseFolderName', () => {
	it('parses artist and title', () => {
		expect(parseFileName('03 - Daft Punk - One More Time')).toMatchObject({
			artist: 'Daft Punk',
			title: 'One More Time',
			trackNo: 3
		});
		expect(parseFileName('Daft_Punk_-_Around_The_World')).toMatchObject({
			artist: 'Daft Punk',
			title: 'Around The World'
		});
	});
	it('parses folders', () => {
		expect(parseFolderName('Daft Punk - Discovery (2001)')).toEqual({
			artist: 'Daft Punk',
			album: 'Discovery',
			year: 2001
		});
		expect(parseFolderName('Discovery [FLAC]')).toEqual({
			artist: null,
			album: 'Discovery',
			year: null
		});
	});
});

describe('cleanTags', () => {
	it('fills missing tags from file and folder names', () => {
		const tags = cleanTags(
			{},
			{ kind: 'music', fileName: '02 - Aerodynamic', folders: ['Daft Punk', 'Discovery (2001)'] }
		);
		expect(tags).toMatchObject({
			title: 'Aerodynamic',
			artist: 'Daft Punk',
			albumArtist: 'Daft Punk',
			album: 'Discovery',
			trackNo: 2,
			year: 2001
		});
	});
	it('cleans existing tags', () => {
		const tags = cleanTags(
			{
				title: '05 - digital love (Official Audio)',
				artist: 'daft punk',
				trackNo: 5,
				genre: 'electronic;house'
			},
			{ kind: 'music', fileName: 'x', folders: [] }
		);
		expect(tags).toMatchObject({
			title: 'Digital Love',
			artist: 'Daft Punk',
			album: UNKNOWN_ALBUM,
			trackNo: 5,
			genre: 'Electronic'
		});
	});
	it('detects disc folders and various artists', () => {
		const tags = cleanTags(
			{ artist: 'Someone', albumArtist: 'VA' },
			{ kind: 'music', fileName: '03 Song', folders: ['Best of 2020', 'CD2'] }
		);
		expect(tags).toMatchObject({ albumArtist: VARIOUS, album: 'Best of 2020', discNo: 2 });
	});
	it('fixes the case of folder names and numbers-only file names', () => {
		const tags = cleanTags(
			{},
			{ kind: 'audiobook', fileName: '02', folders: ['max mustermann - zweites buch'] }
		);
		expect(tags).toMatchObject({
			title: 'Chapter 2',
			trackNo: 2,
			albumArtist: 'Max Mustermann',
			album: 'Zweites Buch'
		});
	});
	it('keeps mix tapes together', () => {
		const ctx = { kind: 'music' as const, fileName: 'x', folders: ['Mixtape'] };
		expect(
			cleanTags({ artist: 'A', album: 'Mix' }, { ...ctx, groupArtist: VARIOUS })
		).toMatchObject({ artist: 'A', albumArtist: VARIOUS });
		expect(cleanTags({ artist: 'A', album: 'Mix', compilation: true }, ctx)).toMatchObject({
			albumArtist: VARIOUS
		});
		// the album artist tag and artist folders win
		expect(
			cleanTags(
				{ artist: 'A', albumArtist: 'DJ X', album: 'Mix' },
				{ ...ctx, groupArtist: VARIOUS }
			)
		).toMatchObject({ albumArtist: 'DJ X' });
		expect(
			cleanTags(
				{ artist: 'A', album: 'Mix' },
				{ ...ctx, folders: ['DJ X', 'Mix'], groupArtist: VARIOUS }
			)
		).toMatchObject({ albumArtist: 'DJ X' });
		expect(cleanTags({ artist: 'A' }, { ...ctx, folders: ['VA - Mix'] })).toMatchObject({
			albumArtist: VARIOUS,
			album: 'Mix'
		});
	});
	it('uses the title as book for single file audiobooks', () => {
		const tags = cleanTags(
			{ title: 'The Hobbit', artist: 'J.R.R. Tolkien' },
			{ kind: 'audiobook', fileName: 'hobbit', folders: [] }
		);
		expect(tags).toMatchObject({ album: 'The Hobbit', albumArtist: 'J.R.R. Tolkien' });
	});
});

describe('safeSegment', () => {
	it('removes forbidden characters', () => {
		expect(safeSegment('AC/DC: Live?')).toBe('AC_DC_ Live_');
		expect(safeSegment('...')).toBe('_');
	});
});

describe('groupArtist', () => {
	const song = (artist: string, album = 'Mix') => ({ artist, album });
	it('is various artists for songs of different artists', () => {
		const files = [song('A'), song('B'), song('C')];
		expect(groupArtist(files[0], files)).toBe(VARIOUS);
		expect(groupArtist(song('A'), [song('A'), song('B')])).toBe(VARIOUS);
	});
	it('is the main artist if most songs are by them', () => {
		const files = [song('A'), song('A feat. B'), song('A'), song('A (ft. C)')];
		expect(groupArtist(files[1], files)).toBe('A');
		expect(groupArtist(song('A'), [song('A'), song('A'), song('D')])).toBe('A');
	});
	it('leaves albums alone that need no grouping', () => {
		// one artist, a single song, album artist tags, no album, other albums in the folder
		expect(groupArtist(song('A'), [song('A'), song('a')])).toBeNull();
		expect(groupArtist(song('A'), [song('A')])).toBeNull();
		expect(groupArtist(song('A'), [song('A'), { ...song('B'), albumArtist: 'B' }])).toBeNull();
		expect(groupArtist({ artist: 'A' }, [{ artist: 'A' }, { artist: 'B' }])).toBeNull();
		expect(groupArtist(song('A'), [song('A'), song('B', 'Other')])).toBeNull();
	});
	it('follows the compilation flag', () => {
		expect(groupArtist(song('A'), [song('A'), { ...song('A'), compilation: true }])).toBe(VARIOUS);
	});
});
