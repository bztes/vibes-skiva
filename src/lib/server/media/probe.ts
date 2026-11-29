import { parseFile, selectCover, type ICommonTagsResult } from 'music-metadata/node';
import type { Chapter } from '../db/schema';
import type { Tags } from './clean';
import { ffprobe } from './ffmpeg';
import { isVideo } from '../../media-formats';

export interface Probe {
	duration: number;
	bitrate: number | null;
	sampleRate: number | null;
	channels: number | null;
	width: number | null;
	height: number | null;
	videoCodec: string | null;
	tags: Tags;
	picture: { data: Uint8Array; format: string } | null;
	chapters: Chapter[] | null;
}

const first = (v: unknown) => (Array.isArray(v) ? v[0] : v) as string | undefined;

const toTags = (common: ICommonTagsResult): Tags => ({
	title: common.title,
	artist: common.artist ?? first(common.artists),
	albumArtist: common.albumArtist,
	album: common.album,
	trackNo: common.trackNumber,
	discNo: common.discNumber,
	year: common.year ?? (common.date ? Number(common.date.slice(0, 4)) : undefined),
	genre: first(common.genres),
	compilation: common.compilation
});

/** Only the tags of an audio file (fast: no cover, no duration). Empty if unreadable. */
export async function readTags(file: string): Promise<Tags> {
	try {
		const { common } = await parseFile(file, { duration: false, skipCovers: true });
		return toTags(common);
	} catch {
		return {};
	}
}

/** Reads technical info, tags, the embedded cover and chapters of a media file. */
export async function probe(file: string): Promise<Probe> {
	const result: Probe = {
		duration: 0,
		bitrate: null,
		sampleRate: null,
		channels: null,
		width: null,
		height: null,
		videoCodec: null,
		tags: {},
		picture: null,
		chapters: null
	};

	try {
		const meta = await parseFile(file, { duration: false, includeChapters: true });
		const { format, common } = meta;
		result.duration = format.duration ?? 0;
		result.bitrate = format.bitrate ? Math.round(format.bitrate / 1000) : null;
		result.sampleRate = format.sampleRate ?? null;
		result.channels = format.numberOfChannels ?? null;
		result.tags = toTags(common);
		const cover = selectCover(common.picture);
		if (cover) result.picture = { data: cover.data, format: cover.format };
		if (format.chapters?.length) {
			result.chapters = format.chapters.map((c, i) => ({
				title: c.title || `Chapter ${i + 1}`,
				start: c.start / (c.timeScale ?? 1)
			}));
		}
		const video = format.trackInfo?.find((t) => t.video);
		if (video?.video) {
			result.width = video.video.pixelWidth ?? null;
			result.height = video.video.pixelHeight ?? null;
			result.videoCodec = video.codecName ?? null;
		}
	} catch (e) {
		// unreadable tags are not fatal: the file name is used instead
		if (!isVideo(file))
			console.warn(`[stream] could not read tags of ${file}:`, (e as Error).message);
	}

	// ffprobe knows video files (and odd audio formats) better
	if (isVideo(file) || !result.duration) {
		const info = await ffprobe(file);
		if (info) {
			result.duration = info.duration || result.duration;
			result.bitrate ??= info.bitrate;
			result.width = info.width ?? result.width;
			result.height = info.height ?? result.height;
			result.videoCodec = info.videoCodec ?? result.videoCodec;
		}
	}
	return result;
}
