import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';

let available: Promise<boolean> | undefined;

/** ffmpeg is optional: without it there are no video thumbnails and no transcoding. */
export function hasFfmpeg() {
	available ??= new Promise((resolve) => {
		const p = spawn('ffmpeg', ['-version'], { stdio: 'ignore' });
		p.on('error', () => resolve(false));
		p.on('exit', (code) => resolve(code === 0));
	});
	return available;
}

function run(cmd: string, args: string[], timeout = 60_000) {
	return new Promise<Buffer>((resolve, reject) => {
		const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
		const out: Buffer[] = [];
		let err = '';
		const timer = setTimeout(() => p.kill('SIGKILL'), timeout);
		p.stdout.on('data', (d: Buffer) => out.push(d));
		p.stderr.on('data', (d: Buffer) => (err = (err + d.toString()).slice(-2000)));
		p.on('error', reject);
		p.on('close', (code) => {
			clearTimeout(timer);
			if (code === 0) resolve(Buffer.concat(out));
			else reject(new Error(`${cmd} exited with ${code}: ${err.trim().split('\n').at(-1)}`));
		});
	});
}

export interface FfprobeResult {
	duration: number;
	bitrate: number | null;
	width: number | null;
	height: number | null;
	videoCodec: string | null;
	audioCodec: string | null;
}

export async function ffprobe(file: string): Promise<FfprobeResult | null> {
	if (!(await hasFfmpeg())) return null;
	try {
		const out = await run('ffprobe', [
			'-v',
			'error',
			'-print_format',
			'json',
			'-show_format',
			'-show_streams',
			file
		]);
		const json = JSON.parse(out.toString()) as {
			format?: { duration?: string; bit_rate?: string };
			streams?: { codec_type: string; codec_name: string; width?: number; height?: number }[];
		};
		const video = json.streams?.find((s) => s.codec_type === 'video');
		const audio = json.streams?.find((s) => s.codec_type === 'audio');
		return {
			duration: Number(json.format?.duration) || 0,
			bitrate: json.format?.bit_rate ? Math.round(Number(json.format.bit_rate) / 1000) : null,
			width: video?.width ?? null,
			height: video?.height ?? null,
			videoCodec: video?.codec_name ?? null,
			audioCodec: audio?.codec_name ?? null
		};
	} catch {
		return null;
	}
}

/** One frame as jpeg, for video thumbnails. */
export async function videoFrame(file: string, at: number) {
	if (!(await hasFfmpeg())) return null;
	try {
		return await run('ffmpeg', [
			'-v',
			'error',
			'-ss',
			String(Math.max(0, at)),
			'-i',
			file,
			'-frames:v',
			'1',
			'-vf',
			'scale=960:-2',
			'-f',
			'image2',
			'-c:v',
			'mjpeg',
			'pipe:1'
		]);
	} catch {
		return null;
	}
}

export interface TranscodeOptions {
	/** seconds to start at */
	start?: number;
	/** kbit/s for audio */
	bitrate?: number;
	format?: 'mp3' | 'opus';
	/** copy the video stream (h264) instead of encoding it */
	copyVideo?: boolean;
	signal?: AbortSignal;
}

/** Spawns ffmpeg and returns its output as web stream. */
function stream(args: string[], signal?: AbortSignal): ReadableStream<Uint8Array> {
	const p = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'ignore'] });
	const kill = () => p.kill('SIGKILL');
	signal?.addEventListener('abort', kill, { once: true });
	p.on('close', () => signal?.removeEventListener('abort', kill));
	// a cancelled response destroys stdout, ffmpeg then stops on the broken pipe
	return Readable.toWeb(p.stdout) as ReadableStream<Uint8Array>;
}

export function transcodeAudio(file: string, opts: TranscodeOptions = {}) {
	const format = opts.format ?? 'mp3';
	const bitrate = Math.min(Math.max(opts.bitrate || 192, 32), 320);
	const args = ['-v', 'error'];
	if (opts.start) args.push('-ss', String(opts.start));
	args.push('-i', file, '-map', '0:a:0', '-vn', '-map_metadata', '-1');
	if (format === 'opus') args.push('-c:a', 'libopus', '-b:a', `${bitrate}k`, '-f', 'ogg');
	else args.push('-c:a', 'libmp3lame', '-b:a', `${bitrate}k`, '-f', 'mp3');
	args.push('pipe:1');
	return {
		body: stream(args, opts.signal),
		mime: format === 'opus' ? 'audio/ogg' : 'audio/mpeg'
	};
}

/** Fragmented mp4 (h264/aac) that browsers can play while it is being written. */
export function transcodeVideo(file: string, opts: TranscodeOptions = {}) {
	const args = ['-v', 'error'];
	if (opts.start) args.push('-ss', String(opts.start));
	args.push('-i', file, '-map', '0:v:0', '-map', '0:a:0?', '-sn');
	if (opts.copyVideo) args.push('-c:v', 'copy');
	else
		args.push(
			'-c:v',
			'libx264',
			'-preset',
			'veryfast',
			'-crf',
			'23',
			'-pix_fmt',
			'yuv420p',
			'-vf',
			"scale='min(1920,iw)':-2"
		);
	args.push(
		'-c:a',
		'aac',
		'-b:a',
		'160k',
		'-ac',
		'2',
		'-movflags',
		'frag_keyframe+empty_moov+default_base_moof',
		'-f',
		'mp4',
		'pipe:1'
	);
	return { body: stream(args, opts.signal), mime: 'video/mp4' };
}
