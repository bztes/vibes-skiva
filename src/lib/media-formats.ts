import type { Kind } from './types';

const AUDIO: Record<string, string> = {
	mp3: 'audio/mpeg',
	m4a: 'audio/mp4',
	m4b: 'audio/mp4',
	aac: 'audio/aac',
	flac: 'audio/flac',
	ogg: 'audio/ogg',
	oga: 'audio/ogg',
	opus: 'audio/ogg',
	wav: 'audio/wav',
	aif: 'audio/aiff',
	aiff: 'audio/aiff',
	wma: 'audio/x-ms-wma',
	ape: 'audio/x-ape',
	wv: 'audio/x-wavpack',
	mka: 'audio/x-matroska',
	mpc: 'audio/x-musepack'
};

const VIDEO: Record<string, string> = {
	mp4: 'video/mp4',
	m4v: 'video/mp4',
	mov: 'video/quicktime',
	webm: 'video/webm',
	mkv: 'video/x-matroska',
	avi: 'video/x-msvideo',
	wmv: 'video/x-ms-wmv',
	ts: 'video/mp2t',
	mpg: 'video/mpeg',
	mpeg: 'video/mpeg'
};

export const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp']);

/** Formats all current browsers play natively. Everything else is transcoded for the web player. */
const WEB_AUDIO = new Set(['mp3', 'm4a', 'm4b', 'aac', 'flac', 'ogg', 'oga', 'opus', 'wav']);
const WEB_VIDEO = new Set(['mp4', 'm4v', 'webm', 'mov']);

export const ext = (file: string) => file.slice(file.lastIndexOf('.') + 1).toLowerCase();

export const isAudio = (file: string) => ext(file) in AUDIO;
export const isVideo = (file: string) => ext(file) in VIDEO;
export const isMedia = (file: string) => isAudio(file) || isVideo(file);
export const isImage = (file: string) => IMAGE_EXT.has(ext(file));

export const mimeOf = (file: string) =>
	AUDIO[ext(file)] ?? VIDEO[ext(file)] ?? 'application/octet-stream';

/** Whether the web player has to get a transcoded stream. */
export function needsTranscode(suffix: string, videoCodec?: string | null) {
	if (suffix in VIDEO) {
		if (!WEB_VIDEO.has(suffix)) return true;
		// mp4/mov with codecs like hevc or mpeg4 part 2 don't play everywhere
		return !!videoCodec && !/^(h264|avc|vp8|vp9|av1)/i.test(videoCodec);
	}
	return !WEB_AUDIO.has(suffix);
}

/** Top level library folder per kind. */
export const KIND_DIRS: Record<Kind, string> = {
	music: 'music',
	audiobook: 'audiobooks',
	video: 'videos'
};

export function kindFromDir(dir: string | undefined): Kind | undefined {
	const d = dir?.toLowerCase();
	if (!d) return undefined;
	if (d === 'music' || d === 'musik') return 'music';
	if (['audiobooks', 'audiobook', 'hoerbuecher', 'hörbücher', 'books'].includes(d))
		return 'audiobook';
	if (['videos', 'video', 'movies', 'films', 'filme'].includes(d)) return 'video';
	return undefined;
}

/** Best guess when the folder doesn't tell. */
export function guessKind(file: string, genre?: string | null, duration?: number): Kind {
	if (isVideo(file)) return 'video';
	if (ext(file) === 'm4b') return 'audiobook';
	if (genre && /audio ?book|hörbuch|hoerbuch|spoken|speech|podcast/i.test(genre))
		return 'audiobook';
	// single files longer than 1.5h are rarely songs
	if (duration && duration > 90 * 60) return 'audiobook';
	return 'music';
}
