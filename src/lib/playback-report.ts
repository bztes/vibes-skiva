import { saveProgress, scrobble } from '#lib/remote/library.remote.js';
import type { Track } from './types';

/** How often the position is saved while playing. */
const SAVE_EVERY = 10_000;

/** Books and videos are resumed where they were left; songs only count as finished. */
const resumable = (t: Track) => t.kind !== 'music';

/**
 * Tells the server what is played: resume positions and play counts.
 * One per media element (the global player, the video page).
 */
export class PlaybackReport {
	#lastSaved = 0;
	#scrobbled: string | null = null;

	/** On every `timeupdate`. */
	progress(t: Track, time: number, playing: boolean) {
		// a play counts once per track, after half of it (at most 4 min)
		if (t.id !== this.#scrobbled && time > 10 && time >= Math.min(t.duration / 2, 240)) {
			this.#scrobbled = t.id;
			void scrobble(t.id).catch(() => undefined);
		}
		if (playing && Date.now() - this.#lastSaved > SAVE_EVERY) this.#save(t, time);
	}

	/**
	 * On `pause`. Browsers also fire `pause` right before `ended`: skipped then, or the
	 * position could reach the server after "finished" and undo it.
	 */
	paused(t: Track, time: number, ended: boolean) {
		if (!ended) this.#save(t, time);
	}

	/** On `ended`. */
	ended(t: Track) {
		this.#save(t, 0, true);
	}

	#save(t: Track, position: number, finished = false) {
		if (!finished && !resumable(t)) return;
		this.#lastSaved = Date.now();
		void saveProgress({ itemId: t.id, position, finished }).catch(() => undefined);
	}
}
