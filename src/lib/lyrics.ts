/** Lyrics shapes and LRC parsing, shared by server and browser. */

import type { Kind } from './types';

export interface LyricsLine {
	/** start in seconds; null for unsynced lyrics */
	time: number | null;
	text: string;
}

export interface Lyrics {
	synced: boolean;
	lines: LyricsLine[];
	source: LyricsSource;
}

export type LyricsSource = 'embedded' | 'online' | 'edit';

/** Only songs have lyrics (not audiobooks or videos). */
export const hasLyrics = (kind: Kind) => kind === 'music';

/** mm:ss(.xx), minutes and seconds captured */
const STAMP = String.raw`(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)`;
const TIME = new RegExp(String.raw`\[${STAMP}\]`, 'g');
const LRC_LINE = new RegExp(String.raw`^\s*\[${STAMP}\]`, 'm');
/** word timing of "enhanced" LRC: <00:12.34> */
const WORD_TIME = new RegExp(`<${STAMP}>`, 'g');
const META = /^\[(ar|ti|al|au|by|length|offset|re|ve|tool|#):?([^\]]*)\]\s*$/i;

const seconds = (min: string, sec: string) => Number(min) * 60 + Number(sec.replace(':', '.'));

/** True if the text has LRC timestamps at line starts. */
export function isLrc(text: string) {
	return LRC_LINE.test(text);
}

/** Unix line breaks, trimmed. */
export const normalizeLyrics = (text: string) => text.replace(/\r\n?/g, '\n').trim();

/**
 * Parses LRC ([mm:ss.xx]text, several timestamps per line allowed, [offset:ms]) or plain text.
 * Lines are sorted by time; synced lyrics drop metadata tags and lines without a timestamp.
 */
export function parseLyrics(text: string): { synced: boolean; lines: LyricsLine[] } {
	const raw = normalizeLyrics(text);
	if (!isLrc(raw)) {
		return {
			synced: false,
			lines: raw.split('\n').map((l) => ({ time: null, text: l.trim() }))
		};
	}
	let offset = 0;
	const lines: LyricsLine[] = [];
	for (const line of raw.split('\n')) {
		const meta = META.exec(line.trim());
		if (meta) {
			if (meta[1].toLowerCase() === 'offset') offset = Number(meta[2]) / 1000 || 0;
			continue;
		}
		const times = [...line.matchAll(TIME)];
		if (!times.length) continue;
		const content = line
			.slice(line.lastIndexOf(']') + 1)
			.replace(WORD_TIME, '')
			.trim();
		for (const t of times) lines.push({ time: seconds(t[1], t[2]), text: content });
	}
	// a positive offset shifts the lyrics earlier
	for (const l of lines) l.time = Math.max(0, l.time! - offset);
	lines.sort((a, b) => a.time! - b.time!);
	return { synced: lines.length > 0, lines };
}

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

/** [mm:ss.xx] */
export function lrcTime(sec: number) {
	const cs = Math.round(sec * 100);
	return `[${pad(Math.floor(cs / 6000))}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}]`;
}

export function toLrc(lines: LyricsLine[]) {
	return lines.map((l) => (l.time === null ? l.text : `${lrcTime(l.time)}${l.text}`)).join('\n');
}

/** Plain text without timestamps. */
export const plainLyrics = (lines: LyricsLine[]) => lines.map((l) => l.text).join('\n');

/** Index of the line being sung at `time`, -1 before the first one. */
export function activeLine(lines: LyricsLine[], time: number) {
	let lo = 0;
	let hi = lines.length - 1;
	let found = -1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if ((lines[mid].time ?? Infinity) <= time) {
			found = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return found;
}
