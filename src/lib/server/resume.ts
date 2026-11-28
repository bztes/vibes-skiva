/** Resume positions as the pages use them. */

export interface ProgressRow {
	itemId: string;
	position: number;
	finished: boolean;
	updatedAt: Date;
}

/** Position per item: seconds played, or -1 when finished (what TrackList and cards show). */
export function progressByItem(rows: ProgressRow[]): Record<string, number> {
	return Object.fromEntries(rows.map((p) => [p.itemId, p.finished ? -1 : p.position]));
}

/**
 * Where to continue a book (its files in order): the most recently played unfinished
 * file at its position, else the first file not finished yet. Null means: from the start.
 */
export function resumePoint(
	trackIds: string[],
	rows: ProgressRow[]
): { index: number; position: number } | null {
	const latest = rows
		.filter((p) => !p.finished && p.position > 0 && trackIds.includes(p.itemId))
		.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
	if (latest) return { index: trackIds.indexOf(latest.itemId), position: latest.position };

	const finished = new Set(rows.filter((p) => p.finished).map((p) => p.itemId));
	const index = trackIds.findIndex((id) => !finished.has(id));
	return index > 0 ? { index, position: 0 } : null;
}
