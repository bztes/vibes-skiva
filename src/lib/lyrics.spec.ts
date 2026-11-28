import { describe, expect, it } from 'vitest';
import { activeLine, isLrc, lrcTime, parseLyrics, toLrc } from './lyrics';

describe('parseLyrics', () => {
	it('keeps plain text with empty lines', () => {
		const r = parseLyrics('Line one\r\n\r\nLine two\n');
		expect(r.synced).toBe(false);
		expect(r.lines).toEqual([
			{ time: null, text: 'Line one' },
			{ time: null, text: '' },
			{ time: null, text: 'Line two' }
		]);
	});

	it('parses LRC, drops metadata and sorts', () => {
		const r = parseLyrics('[ar:Someone]\n[ti:Song]\n[00:12.50]Second\n[00:01.00]First\nno time');
		expect(r.synced).toBe(true);
		expect(r.lines).toEqual([
			{ time: 1, text: 'First' },
			{ time: 12.5, text: 'Second' }
		]);
	});

	it('handles repeated timestamps, offset and word timing', () => {
		const r = parseLyrics('[offset:500]\n[00:10.00][01:10.00]<00:10.00>Hey <00:10.50>you');
		expect(r.lines).toEqual([
			{ time: 9.5, text: 'Hey you' },
			{ time: 69.5, text: 'Hey you' }
		]);
	});

	it('accepts mm:ss without fraction and three digit milliseconds', () => {
		expect(parseLyrics('[02:03]a\n[02:04.250]b').lines.map((l) => l.time)).toEqual([123, 124.25]);
	});
});

describe('lrc helpers', () => {
	it('detects LRC', () => {
		expect(isLrc('[00:01.00]x')).toBe(true);
		expect(isLrc('Chorus [x2]')).toBe(false);
	});

	it('formats times and round trips', () => {
		expect(lrcTime(83.456)).toBe('[01:23.46]');
		const lines = [
			{ time: 1, text: 'a' },
			{ time: 61.5, text: 'b' }
		];
		expect(parseLyrics(toLrc(lines)).lines).toEqual(lines);
	});

	it('finds the active line', () => {
		const lines = [0, 5, 10].map((time) => ({ time, text: '' }));
		expect(activeLine([{ time: 2, text: '' }], 1)).toBe(-1);
		expect(activeLine(lines, 0)).toBe(0);
		expect(activeLine(lines, 7)).toBe(1);
		expect(activeLine(lines, 99)).toBe(2);
	});
});
