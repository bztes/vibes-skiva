import { PlaybackReport } from './playback-report';
import { StreamControl } from './stream-control';
import type { Track } from './types';

export type Repeat = 'off' | 'all' | 'one';

const STORAGE_KEY = 'stream-player';

/**
 * Global audio player: queue, playback state and the <audio> element
 * (rendered by PlayerBar). Videos have their own page and pause this player.
 */
class Player {
	queue = $state<Track[]>([]);
	index = $state(-1);
	paused = $state(true);
	/** absolute position in seconds (includes the offset of transcoded streams) */
	time = $state(0);
	buffered = $state(0);
	volume = $state(1);
	muted = $state(false);
	rate = $state(1);
	shuffle = $state(false);
	repeat = $state<Repeat>('off');
	/** side panel next to the player (one at a time) */
	panel = $state<'queue' | 'lyrics' | null>(null);
	/** sleep timer: pause at this time (ms) or at the end of the current file */
	sleepAt = $state<number | 'end' | null>(null);

	togglePanel(panel: 'queue' | 'lyrics') {
		this.panel = this.panel === panel ? null : panel;
	}

	current = $derived<Track | null>(this.queue[this.index] ?? null);
	duration = $derived(this.current?.duration ?? 0);
	isBook = $derived(this.current?.kind === 'audiobook');
	/** index of the current chapter of a file with embedded chapters (m4b), else -1 */
	chapterIndex = $derived(
		this.current?.chapters?.length
			? this.current.chapters.findLastIndex((c) => c.start <= this.time + 0.5)
			: -1
	);
	chapter = $derived(this.current?.chapters?.[this.chapterIndex] ?? null);

	#audio: HTMLAudioElement | null = null;
	#stream: StreamControl | null = null;
	#report = new PlaybackReport();
	/** play order with shuffle on */
	#order: number[] = [];

	attach(audio: HTMLAudioElement) {
		this.#audio = audio;
		this.#stream = new StreamControl(audio);
		audio.volume = this.volume;
		audio.muted = this.muted;
		if (this.current) this.#load(this.time, false);
	}

	#load(at = 0, autoplay = true) {
		const a = this.#audio;
		const t = this.current;
		if (!a || !this.#stream || !t) return;
		this.#stream.load(t, at);
		// a new source resets the rate
		a.playbackRate = this.rate;
		this.time = at;
		if (autoplay) void this.#play();
	}

	async #play() {
		try {
			await this.#audio?.play();
		} catch (e) {
			// autoplay blocked or src changed in between: not an error
			if ((e as DOMException).name !== 'AbortError') this.paused = true;
		}
	}

	/** Replaces the queue and starts playing. */
	play(tracks: Track[], start = 0, at = 0) {
		if (!tracks.length) return;
		this.queue = tracks;
		this.index = Math.max(0, Math.min(start, tracks.length - 1));
		this.#reshuffle();
		this.#load(at);
	}

	/** Turns shuffle on and starts at a random track. */
	shufflePlay(tracks: Track[]) {
		if (!this.shuffle) this.toggleShuffle();
		this.play(tracks, Math.floor(Math.random() * tracks.length));
	}

	toggle() {
		const a = this.#audio;
		if (!a || !this.current) return;
		if (a.paused) void this.#play();
		else a.pause();
	}

	pause() {
		this.#audio?.pause();
	}

	jump(index: number) {
		if (index < 0 || index >= this.queue.length) return;
		this.index = index;
		this.#load(0);
	}

	next(auto = false) {
		if (!this.queue.length) return;
		// files with chapters: next chapter first, then the next file
		const chapters = this.current?.chapters;
		if (!auto && chapters?.length) {
			const following = chapters[this.chapterIndex + 1];
			if (following) return this.seek(following.start);
		}
		if (auto && this.repeat === 'one' && !this.isBook) return this.#load(0);
		const n = this.#neighbor(1);
		if (n === null) {
			// end of queue
			this.pause();
			if (auto) this.time = 0;
			return;
		}
		this.jump(n);
	}

	prev() {
		const chapters = this.current?.chapters;
		const ci = this.chapterIndex;
		if (chapters?.length && ci >= 0) {
			// restart the chapter unless it just began, else the previous chapter
			const start = chapters[ci].start;
			if (this.time - start > 4) return this.seek(start);
			if (ci > 0) return this.seek(chapters[ci - 1].start);
			// first chapter just began: previous file
		}
		// restart the track unless it just began
		if (this.time > 4) return this.seek(0);
		const p = this.#neighbor(-1);
		if (p === null) this.seek(0);
		else this.jump(p);
	}

	#neighbor(dir: 1 | -1) {
		const len = this.queue.length;
		// books always play in order
		if (this.shuffle && !this.isBook && this.#order.length === len) {
			const pos = this.#order.indexOf(this.index) + dir;
			if (pos >= 0 && pos < len) return this.#order[pos];
			return this.repeat === 'all' ? this.#order[(pos + len) % len] : null;
		}
		const i = this.index + dir;
		if (i >= 0 && i < len) return i;
		return this.repeat === 'all' ? (i + len) % len : null;
	}

	#reshuffle() {
		const rest = this.queue.map((_, i) => i).filter((i) => i !== this.index);
		for (let i = rest.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[rest[i], rest[j]] = [rest[j], rest[i]];
		}
		this.#order = [this.index, ...rest];
	}

	toggleShuffle() {
		this.shuffle = !this.shuffle;
		if (this.shuffle) this.#reshuffle();
	}

	cycleRepeat() {
		this.repeat = this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off';
	}

	seek(seconds: number) {
		const a = this.#audio;
		const t = this.current;
		if (!a || !this.#stream || !t) return;
		const at = Math.max(0, Math.min(seconds, this.duration || seconds));
		const playing = !a.paused;
		if (this.#stream.seek(t, at)) {
			a.playbackRate = this.rate;
			if (playing) void this.#play();
		}
		this.time = at;
	}

	skip(seconds: number) {
		this.seek(this.time + seconds);
	}

	setVolume(v: number) {
		this.volume = Math.max(0, Math.min(1, v));
		this.muted = this.volume === 0;
		if (this.#audio) {
			this.#audio.volume = this.volume;
			this.#audio.muted = this.muted;
		}
	}

	toggleMute() {
		this.muted = !this.muted;
		if (this.#audio) this.#audio.muted = this.muted;
	}

	setRate(rate: number) {
		this.rate = rate;
		if (this.#audio) this.#audio.playbackRate = rate;
	}

	/** Adds tracks after the current one. */
	playNext(tracks: Track[]) {
		if (!this.current) return this.play(tracks);
		this.queue.splice(this.index + 1, 0, ...tracks);
		this.#reshuffle();
	}

	enqueue(tracks: Track[]) {
		if (!this.current) return this.play(tracks);
		this.queue.push(...tracks);
		this.#reshuffle();
	}

	remove(i: number) {
		if (i === this.index) {
			this.queue.splice(i, 1);
			if (!this.queue.length) return this.clear();
			this.index = Math.min(i, this.queue.length - 1);
			this.#load(0, !this.paused);
		} else {
			this.queue.splice(i, 1);
			if (i < this.index) this.index--;
		}
		this.#reshuffle();
	}

	move(from: number, to: number) {
		const [t] = this.queue.splice(from, 1);
		this.queue.splice(to, 0, t);
		if (this.index === from) this.index = to;
		else if (from < this.index && to >= this.index) this.index--;
		else if (from > this.index && to <= this.index) this.index++;
	}

	clear() {
		this.pause();
		this.queue = [];
		this.index = -1;
		this.time = 0;
		if (this.#audio) this.#audio.removeAttribute('src');
	}

	// --- events from the <audio> element ---

	ontimeupdate() {
		const a = this.#audio;
		if (!a || !this.#stream) return;
		this.time = this.#stream.time;
		this.buffered = this.#stream.buffered;
		if (this.current) this.#report.progress(this.current, this.time, !a.paused);
		if (typeof this.sleepAt === 'number' && Date.now() >= this.sleepAt) {
			this.sleepAt = null;
			a.pause();
		}
	}

	onended() {
		if (this.current) this.#report.ended(this.current);
		if (this.sleepAt === 'end') {
			this.sleepAt = null;
			this.paused = true;
			return;
		}
		this.next(true);
	}

	onplaystate(paused: boolean) {
		this.paused = paused;
		if (paused && this.current) this.#report.paused(this.current, this.time, !!this.#audio?.ended);
	}

	// --- persistence (per browser) ---

	save() {
		try {
			localStorage.setItem(
				STORAGE_KEY,
				JSON.stringify({
					queue: this.queue.slice(0, 500),
					index: this.index,
					time: this.time,
					volume: this.volume,
					rate: this.rate,
					shuffle: this.shuffle,
					repeat: this.repeat
				})
			);
		} catch {
			/* storage full or blocked */
		}
	}

	restore() {
		try {
			const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
			if (!s) return;
			this.queue = s.queue ?? [];
			this.index = s.index ?? -1;
			this.time = s.time ?? 0;
			this.volume = s.volume ?? 1;
			this.rate = s.rate ?? 1;
			this.shuffle = !!s.shuffle;
			this.repeat = s.repeat ?? 'off';
			this.#reshuffle();
		} catch {
			/* ignore */
		}
	}
}

export const player = new Player();
