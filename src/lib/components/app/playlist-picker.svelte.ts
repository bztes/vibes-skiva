import type { Track } from '#lib/types.js';

/** State of the global "Add to playlist" dialog. */
export const picker = $state<{ tracks: Track[] | null }>({ tracks: null });

export function addToPlaylist(tracks: Track[]) {
	picker.tracks = tracks;
}
