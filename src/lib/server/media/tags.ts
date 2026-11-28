import { updateFile, UnsupportedFormatError, type TagPatch } from 'music-metadata/node';
import type { CleanedTags } from './clean';
import { isVideo } from '../../media-formats';

export interface WriteTagsInput extends Partial<CleanedTags> {
	/** jpeg data to embed as front cover */
	cover?: Uint8Array | null;
	/** LRC or plain text; null removes the lyrics */
	lyrics?: string | null;
}

/**
 * Writes tags (and optionally a cover) into an audio file.
 * Returns false for formats that can't be written (the db keeps the values anyway).
 */
export async function writeTags(file: string, tags: WriteTagsInput) {
	if (isVideo(file)) return false;
	const patch: TagPatch = {};
	if (tags.title !== undefined) patch.title = tags.title;
	if (tags.artist !== undefined) patch.artist = tags.artist;
	if (tags.albumArtist !== undefined) patch.albumArtist = tags.albumArtist;
	if (tags.album !== undefined) patch.album = tags.album;
	if (tags.trackNo !== undefined) patch.track = { no: tags.trackNo };
	if (tags.discNo !== undefined) patch.disk = { no: tags.discNo };
	if (tags.year !== undefined) patch.date = tags.year ? String(tags.year) : null;
	if (tags.genre !== undefined) patch.genres = tags.genre;
	if (tags.lyrics !== undefined) patch.lyrics = tags.lyrics ? [{ text: tags.lyrics }] : null;
	if (tags.cover) {
		patch.picture = [{ format: 'image/jpeg', data: tags.cover, type: 'Cover (front)' }];
	}
	try {
		await updateFile(file, patch);
		return true;
	} catch (e) {
		if (e instanceof UnsupportedFormatError) return false;
		console.warn(`[stream] could not write tags of ${file}:`, (e as Error).message);
		return false;
	}
}
