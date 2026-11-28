import { getAlbumDetail } from '#lib/remote/library.remote.js';
import { player } from '#lib/player.svelte.js';
import { toast } from '#lib/components/ui/toast.svelte.js';

/** Plays a whole album (from a card's play button). */
export async function playAlbum(id: string) {
	try {
		player.play((await getAlbumDetail(id)).tracks);
	} catch (e) {
		toast.error('Could not play', e);
	}
}
