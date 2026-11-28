import { createSHA256 } from 'hash-wasm';
import { toast } from '#lib/components/ui/toast.svelte.js';
import { plural } from '#lib/format.js';
import { isImage, isMedia } from '#lib/media-formats.js';

export type UploadKind = 'auto' | 'music' | 'audiobook' | 'video';

export interface UploadEntry {
	id: number;
	file: File;
	path: string;
	kind: UploadKind;
	status: 'queued' | 'hashing' | 'uploading' | 'done' | 'duplicate' | 'failed';
	progress: number;
	/** SHA-256 of media files, to skip files the library already has */
	hash?: string;
	/** failed: why; duplicate: the library file it duplicates */
	error?: string;
}

/** not finished yet */
export const isOpen = (e: UploadEntry) =>
	e.status === 'queued' || e.status === 'hashing' || e.status === 'uploading';

const CHUNK = 8 * 1024 * 1024;

/** SHA-256 like the server's. hash-wasm, as crypto.subtle is missing on plain http (LAN). */
async function sha256(file: File) {
	const h = await createSHA256();
	for (let at = 0; at < file.size; at += CHUNK) {
		h.update(new Uint8Array(await file.slice(at, at + CHUNK).arrayBuffer()));
	}
	return h.digest('hex');
}

/**
 * The upload queue lives here, not in the Uploader component, so uploads keep running
 * (and stay visible) when navigating away from the library page.
 */
class Uploads {
	kind = $state<UploadKind>('auto');
	entries = $state<UploadEntry[]>([]);
	running = $state(false);

	duplicates = $derived(this.entries.filter((e) => e.status === 'duplicate').length);
	/** uploaded, failed or skipped */
	finished = $derived(this.entries.filter((e) => !isOpen(e)).length);
	/** overall, 0..1 (by bytes) */
	progress = $derived.by(() => {
		let total = 0;
		let sent = 0;
		for (const e of this.entries) {
			total += e.file.size;
			sent += e.file.size * e.progress;
		}
		return total ? sent / total : 0;
	});

	#nextId = 0;
	#xhr: XMLHttpRequest | null = null;
	#canceled = false;
	#listeners = new Set<() => void>();
	/** started hashes, so the next file is hashed while the current one uploads */
	#hashes = new WeakMap<File, Promise<string>>();

	/** Called when a media file finished uploading (the server imports it) and when a batch ends. */
	onchange(fn: () => void) {
		this.#listeners.add(fn);
		return () => void this.#listeners.delete(fn);
	}

	#notify() {
		for (const fn of this.#listeners) fn();
	}

	add(files: { file: File; path: string }[]) {
		const usable = files.filter((f) => isMedia(f.file.name) || isImage(f.file.name));
		const skipped = files.length - usable.length;
		if (skipped)
			toast.info(
				`${plural(skipped, 'file')} skipped`,
				'Only audio, video and cover images are uploaded.'
			);
		// covers first, so the import finds them next to the files
		usable.sort(
			(a, b) =>
				Number(isMedia(a.file.name)) - Number(isMedia(b.file.name)) ||
				a.path.localeCompare(b.path, undefined, { numeric: true })
		);
		const kind = this.kind;
		this.entries.push(
			...usable.map((f) => ({
				...f,
				id: this.#nextId++,
				kind,
				status: 'queued' as const,
				progress: 0
			}))
		);
		if (!this.running) void this.#run();
	}

	/** Removes a file from the list; a queued one is not uploaded. */
	remove(id: number) {
		const i = this.entries.findIndex((e) => e.id === id && (e.status === 'queued' || !isOpen(e)));
		if (i !== -1) this.entries.splice(i, 1);
	}

	/** Stops the upload: the file being sent is aborted, the queued ones are dropped. */
	cancel() {
		if (!this.running) return;
		this.#canceled = true;
		this.entries = this.entries.filter((e) => e.status !== 'queued');
		this.#xhr?.abort();
	}

	/** Finished entries are removed; a running upload keeps its queue. */
	clear() {
		this.entries = this.entries.filter(isOpen);
	}

	#upload(entry: UploadEntry) {
		return new Promise<void>((resolve) => {
			const xhr = new XMLHttpRequest();
			xhr.open('PUT', '/api/upload');
			xhr.setRequestHeader('x-kind', entry.kind);
			xhr.setRequestHeader('x-path', encodeURIComponent(entry.path));
			xhr.upload.onprogress = (e) => {
				// whole percents: every update re-renders the list
				const p = e.lengthComputable ? Math.floor((e.loaded / e.total) * 100) / 100 : 0;
				if (p !== entry.progress) entry.progress = p;
			};
			xhr.onload = () => {
				if (xhr.status < 300) {
					entry.status = 'done';
					entry.progress = 1;
					// the server imports it right away: refresh to show the import progress
					if (isMedia(entry.file.name)) this.#notify();
				} else {
					entry.status = 'failed';
					try {
						entry.error = JSON.parse(xhr.responseText).message;
					} catch {
						entry.error = xhr.statusText;
					}
				}
				resolve();
			};
			xhr.onerror = () => {
				entry.status = 'failed';
				entry.error = 'Network error';
				resolve();
			};
			xhr.onabort = () => {
				entry.status = 'failed';
				entry.error = 'Canceled';
				resolve();
			};
			xhr.onloadend = () => (this.#xhr = null);
			this.#xhr = xhr;
			entry.status = 'uploading';
			xhr.send(entry.file);
		});
	}

	#hash(file: File) {
		let h = this.#hashes.get(file);
		if (!h) this.#hashes.set(file, (h = sha256(file)));
		return h;
	}

	/** Hashes a media file; true if the library (or this upload) already has it. */
	async #isDuplicate(entry: UploadEntry) {
		entry.status = 'hashing';
		try {
			const hash = await this.#hash(entry.file);
			const twin = this.entries.find(
				(e) => e !== entry && e.hash === hash && (e.status === 'done' || e.status === 'uploading')
			);
			entry.hash = hash;
			if (twin) {
				entry.error = `Same as ${twin.path}`;
				return true;
			}
			const res = await fetch(`/api/upload?hash=${hash}`);
			if (!res.ok) return false;
			const { path } = (await res.json()) as { path?: string };
			if (path) {
				entry.error = `Already in the library: ${path}`;
				return true;
			}
		} catch {
			// can't tell: upload it, the import checks again
		}
		return false;
	}

	async #run() {
		this.running = true;
		this.#canceled = false;
		let next: UploadEntry | undefined;
		while (!this.#canceled && (next = this.entries.find((e) => e.status === 'queued'))) {
			const dup = isMedia(next.file.name) && (await this.#isDuplicate(next));
			if (this.#canceled) {
				next.status = 'failed';
				next.error = 'Canceled';
				break;
			}
			if (dup) {
				next.status = 'duplicate';
				next.progress = 1;
				continue;
			}
			const after = this.entries.find((e) => e.status === 'queued' && isMedia(e.file.name));
			if (after) void this.#hash(after.file).catch(() => undefined);
			await this.#upload(next);
		}
		this.running = false;
		await fetch('/api/upload', { method: 'POST' });
		this.#notify();
		if (this.#canceled) return toast.info('Upload canceled');
		const skipped = this.duplicates
			? ` ${plural(this.duplicates, 'file')} already in the library ${this.duplicates === 1 ? 'was' : 'were'} skipped.`
			: '';
		toast.success('Upload finished', `The last files are being imported now.${skipped}`);
	}
}

export const uploads = new Uploads();

if (typeof window !== 'undefined') {
	// a full page load (reload, closing the tab) would still cancel the upload
	window.addEventListener('beforeunload', (e) => {
		if (uploads.running) e.preventDefault();
	});
}
