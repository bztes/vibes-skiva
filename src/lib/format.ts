/** 3:07 / 1:02:07 */
export function formatTime(seconds: number) {
	if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
	const s = Math.floor(seconds % 60);
	const m = Math.floor((seconds / 60) % 60);
	const h = Math.floor(seconds / 3600);
	return h
		? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
		: `${m}:${String(s).padStart(2, '0')}`;
}

/** 3 h 12 min / 42 min */
export function formatDuration(seconds: number) {
	const h = Math.floor(seconds / 3600);
	const m = Math.round((seconds % 3600) / 60);
	if (h) return m ? `${h} h ${m} min` : `${h} h`;
	return `${Math.max(m, seconds > 0 ? 1 : 0)} min`;
}

export function formatBytes(bytes: number) {
	if (!bytes) return '0 B';
	const units = ['B', 'KB', 'MB', 'GB', 'TB'];
	const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
	return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

export function formatDate(d: Date | string) {
	return new Date(d).toLocaleDateString('en', {
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	});
}

export function relativeTime(d: Date | string) {
	const diff = (Date.now() - new Date(d).getTime()) / 1000;
	const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
	if (diff < 60) return rtf.format(-Math.round(diff), 'second');
	if (diff < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
	if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
	return rtf.format(-Math.round(diff / 86400), 'day');
}

export const coverUrl = (hash: string | null | undefined, size = 300) =>
	hash ? `/api/cover/${hash}?s=${size}` : null;

/** Page of an album or audiobook. */
export const albumHref = (kind: string, id: string) =>
	kind === 'audiobook' ? `/audiobooks/${id}` : `/music/album/${id}`;

/** Stream URL; transcoded streams can't seek and start at an offset instead. */
export const streamUrl = (t: { id: string; transcode?: boolean }, at = 0) =>
	t.transcode && at > 0 ? `/api/stream/${t.id}?t=${Math.floor(at)}` : `/api/stream/${t.id}`;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
