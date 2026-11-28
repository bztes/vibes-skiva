import { streamUrl } from './format';
import type { Track } from './types';

/**
 * Loads tracks into an <audio>/<video> element and seeks in them. Transcoded streams
 * can't seek: they are restarted at an offset, and `time` adds that offset back.
 */
export class StreamControl {
	#offset = 0;

	constructor(readonly el: HTMLMediaElement) {}

	/** Loads a track, starting at `at` seconds. Doesn't start playback. */
	load(t: Track, at = 0) {
		const el = this.el;
		el.src = streamUrl(t, at);
		this.#offset = t.transcode ? at : 0;
		if (!t.transcode && at > 0) {
			el.addEventListener('loadedmetadata', () => (el.currentTime = at), { once: true });
		}
	}

	/** Jumps to `at` seconds. Returns true when the stream was reloaded (playback stopped). */
	seek(t: Track, at: number) {
		if (t.transcode) {
			this.load(t, at);
			return true;
		}
		this.el.currentTime = at;
		return false;
	}

	/** Position in the file, in seconds. */
	get time() {
		return this.#offset + this.el.currentTime;
	}

	/** End of the buffered range, in seconds of the file. */
	get buffered() {
		const b = this.el.buffered;
		return b.length ? this.#offset + b.end(b.length - 1) : 0;
	}
}
