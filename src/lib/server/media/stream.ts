import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { item, type Item } from '../db/schema';
import { hasFfmpeg, transcodeAudio, transcodeVideo } from './ffmpeg';
import { needsTranscode } from '../../media-formats';
import { itemFile } from './library';

/** Loads a library item, or throws a 404. */
export async function getItemOr404(id: string) {
	const [it] = await db.select().from(item).where(eq(item.id, id));
	if (!it) error(404, 'Not found');
	return it;
}

/** Serves the original file as an attachment. */
export function downloadItem(request: Request, it: Item) {
	const name = encodeURIComponent(it.path.split('/').pop()!);
	return serveFile(request, itemFile(it), it.mime, {
		'content-disposition': `attachment; filename*=UTF-8''${name}`
	});
}

/** Serves a file with range requests (seeking). */
export async function serveFile(
	request: Request,
	file: string,
	mime: string,
	headers: Record<string, string> = {}
) {
	const info = await stat(file).catch(() => null);
	if (!info?.isFile()) error(404, 'File not found');
	const size = info.size;
	const base = {
		'content-type': mime,
		'accept-ranges': 'bytes',
		'last-modified': info.mtime.toUTCString(),
		'cache-control': 'private, max-age=3600',
		...headers
	};

	const range = request.headers.get('range');
	const m = range?.match(/bytes=(\d*)-(\d*)/);
	if (m && (m[1] || m[2])) {
		let start = m[1] ? Number(m[1]) : size - Number(m[2]);
		let end = m[1] && m[2] ? Number(m[2]) : size - 1;
		start = Math.max(0, start);
		end = Math.min(end, size - 1);
		if (start > end || start >= size) {
			return new Response(null, {
				status: 416,
				headers: { ...base, 'content-range': `bytes */${size}` }
			});
		}
		const body = request.method === 'HEAD' ? null : toWeb(file, start, end);
		return new Response(body, {
			status: 206,
			headers: {
				...base,
				'content-length': String(end - start + 1),
				'content-range': `bytes ${start}-${end}/${size}`
			}
		});
	}
	const body = request.method === 'HEAD' ? null : toWeb(file, 0, size - 1);
	return new Response(body, { headers: { ...base, 'content-length': String(size) } });
}

const toWeb = (file: string, start: number, end: number) =>
	Readable.toWeb(
		createReadStream(file, { start, end, highWaterMark: 256 * 1024 })
	) as ReadableStream;

export interface StreamOptions {
	/** transcode formats the browser can't play */
	web?: boolean;
	/** Subsonic: requested format and max bitrate */
	format?: string | null;
	maxBitRate?: number;
	/** seconds, for transcoded streams */
	start?: number;
}

/** Streams an item: the original file, or transcoded where needed/requested. */
export async function streamItem(request: Request, it: Item, opts: StreamOptions = {}) {
	const file = itemFile(it);
	const ffmpeg = await hasFfmpeg();
	const isVideo = it.kind === 'video';

	const wantsFormat = opts.format && opts.format !== 'raw' && opts.format !== it.suffix;
	const tooBig = !!opts.maxBitRate && !!it.bitrate && it.bitrate > opts.maxBitRate * 1.1;
	const transcode =
		ffmpeg &&
		((opts.web && needsTranscode(it.suffix, it.videoCodec)) ||
			(!isVideo && (wantsFormat || tooBig)));

	if (!transcode) return serveFile(request, file, it.mime);

	const headers = { 'cache-control': 'no-store', 'x-content-duration': String(it.duration) };
	if (isVideo) {
		const { body, mime } = transcodeVideo(file, {
			start: opts.start,
			copyVideo: /^(h264|avc)/i.test(it.videoCodec ?? ''),
			signal: request.signal
		});
		return new Response(body, { headers: { ...headers, 'content-type': mime } });
	}
	const { body, mime } = transcodeAudio(file, {
		start: opts.start,
		bitrate: opts.maxBitRate || 192,
		format: opts.format === 'opus' ? 'opus' : 'mp3',
		signal: request.signal
	});
	return new Response(body, { headers: { ...headers, 'content-type': mime } });
}
