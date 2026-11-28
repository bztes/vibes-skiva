import { describe, expect, it } from 'vitest';
import { progressByItem, resumePoint, type ProgressRow } from './resume';

const row = (itemId: string, position: number, finished = false, at = 0): ProgressRow => ({
	itemId,
	position,
	finished,
	updatedAt: new Date(at)
});

describe('resumePoint', () => {
	const ids = ['a', 'b', 'c'];

	it('starts from the beginning without progress', () => {
		expect(resumePoint(ids, [])).toBeNull();
	});

	it('continues the most recently played unfinished file', () => {
		expect(resumePoint(ids, [row('a', 50, false, 1), row('c', 20, false, 2)])).toEqual({
			index: 2,
			position: 20
		});
	});

	it('continues with the first unfinished file after finished ones', () => {
		expect(resumePoint(ids, [row('a', 0, true), row('b', 0, true)])).toEqual({
			index: 2,
			position: 0
		});
	});

	it('starts over when everything is finished', () => {
		expect(
			resumePoint(
				ids,
				ids.map((id) => row(id, 0, true))
			)
		).toBeNull();
	});

	it('ignores progress of files that are not part of the book', () => {
		expect(resumePoint(ids, [row('x', 99, false, 5), row('b', 10, false, 1)])).toEqual({
			index: 1,
			position: 10
		});
	});
});

describe('progressByItem', () => {
	it('marks finished items with -1', () => {
		expect(progressByItem([row('a', 30), row('b', 70, true)])).toEqual({ a: 30, b: -1 });
	});
});
