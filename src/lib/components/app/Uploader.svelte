<script lang="ts">
	import {
		CircleAlert,
		CircleCheck,
		Clock,
		FileAudio,
		FolderUp,
		LoaderCircle,
		Upload
	} from '@lucide/svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import { formatBytes } from '#lib/format.js';
	import { isImage, isMedia } from '#lib/media-formats.js';

	let { ondone }: { ondone: () => void } = $props();

	type Kind = 'auto' | 'music' | 'audiobook' | 'video';
	interface Entry {
		file: File;
		path: string;
		status: 'queued' | 'uploading' | 'done' | 'failed';
		progress: number;
		error?: string;
	}

	let kind = $state<Kind>('auto');
	let entries = $state<Entry[]>([]);
	let dragging = $state(false);
	let running = $state(false);
	let filesInput: HTMLInputElement;
	let folderInput: HTMLInputElement;

	const done = $derived(entries.filter((e) => e.status === 'done').length);
	const failed = $derived(entries.filter((e) => e.status === 'failed').length);
	const totalBytes = $derived(entries.reduce((s, e) => s + e.file.size, 0));
	const sentBytes = $derived(entries.reduce((s, e) => s + e.file.size * e.progress, 0));
	const order = { uploading: 0, failed: 1, queued: 2, done: 3 } as const;
	/** Active and failed uploads on top, then the queue, then finished ones (newest first). */
	const sorted = $derived(
		entries
			.map((e, i) => ({ e, i }))
			.sort(
				(a, b) =>
					order[a.e.status] - order[b.e.status] || (a.e.status === 'done' ? b.i - a.i : a.i - b.i)
			)
			.map(({ e }) => e)
	);

	function add(files: { file: File; path: string }[]) {
		const usable = files.filter((f) => isMedia(f.file.name) || isImage(f.file.name));
		const skipped = files.length - usable.length;
		if (skipped)
			toast.info(`${skipped} files skipped`, 'Only audio, video and cover images are uploaded.');
		// covers first, so the import finds them next to the files
		usable.sort(
			(a, b) =>
				Number(isMedia(a.file.name)) - Number(isMedia(b.file.name)) ||
				a.path.localeCompare(b.path, undefined, { numeric: true })
		);
		entries.push(...usable.map((f) => ({ ...f, status: 'queued' as const, progress: 0 })));
		if (!running) void run();
	}

	function upload(entry: Entry) {
		return new Promise<void>((resolve) => {
			const xhr = new XMLHttpRequest();
			xhr.open('PUT', '/api/upload');
			xhr.setRequestHeader('x-kind', kind);
			xhr.setRequestHeader('x-path', encodeURIComponent(entry.path));
			xhr.upload.onprogress = (e) => {
				if (e.lengthComputable) entry.progress = e.loaded / e.total;
			};
			xhr.onload = () => {
				if (xhr.status < 300) {
					entry.status = 'done';
					entry.progress = 1;
					// the server imports it right away: refresh to show the import progress
					if (isMedia(entry.file.name)) ondone();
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
			entry.status = 'uploading';
			xhr.send(entry.file);
		});
	}

	async function run() {
		running = true;
		let next: Entry | undefined;
		while ((next = entries.find((e) => e.status === 'queued'))) await upload(next);
		running = false;
		await fetch('/api/upload', { method: 'POST' });
		toast.success('Upload finished', 'The last files are being imported now.');
		ondone();
	}

	/** Reads dropped folders recursively. */
	async function fromDrop(items: DataTransferItemList) {
		const out: { file: File; path: string }[] = [];
		const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
			if (entry.isFile) {
				const file = await new Promise<File>((res, rej) =>
					(entry as FileSystemFileEntry).file(res, rej)
				);
				out.push({ file, path: prefix + file.name });
			} else if (entry.isDirectory) {
				const reader = (entry as FileSystemDirectoryEntry).createReader();
				let batch: FileSystemEntry[];
				do {
					batch = await new Promise((res, rej) => reader.readEntries(res, rej));
					for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
				} while (batch.length);
			}
		};
		const roots = [...items]
			.map((i) => i.webkitGetAsEntry())
			.filter((e): e is FileSystemEntry => !!e);
		for (const root of roots) await walk(root, '');
		return out;
	}

	const fromInput = (list: FileList | null) =>
		[...(list ?? [])].map((file) => ({ file, path: file.webkitRelativePath || file.name }));
</script>

<div class="grid grid-cols-1 gap-4">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<Tabs
			value={kind}
			onchange={(v) => (kind = v as Kind)}
			tabs={[
				{ value: 'auto', label: 'Detect' },
				{ value: 'music', label: 'Music' },
				{ value: 'audiobook', label: 'Audiobook' },
				{ value: 'video', label: 'Video' }
			]}
		/>
		<div class="flex gap-2">
			<Button size="sm" onclick={() => filesInput.click()}><FileAudio /> Files</Button>
			<Button size="sm" onclick={() => folderInput.click()}><FolderUp /> Folder</Button>
		</div>
	</div>

	<button
		class={[
			'grid place-items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors',
			dragging ? 'border-primary bg-primary/5' : 'border-line hover:border-muted/50'
		]}
		ondragover={(e) => {
			e.preventDefault();
			dragging = true;
		}}
		ondragleave={() => (dragging = false)}
		ondrop={async (e) => {
			e.preventDefault();
			dragging = false;
			if (e.dataTransfer) add(await fromDrop(e.dataTransfer.items));
		}}
		onclick={() => filesInput.click()}
	>
		<Upload class="size-8 text-muted" />
		<span class="font-semibold">Drop files or folders here</span>
		<span class="max-w-md text-sm text-muted">
			Folders are kept together: one folder per album or audiobook works best. Tags are cleaned up
			and covers added during the import.
		</span>
	</button>

	<input
		bind:this={filesInput}
		type="file"
		multiple
		class="hidden"
		onchange={(e) => {
			add(fromInput(e.currentTarget.files));
			e.currentTarget.value = '';
		}}
	/>
	<input
		bind:this={folderInput}
		type="file"
		webkitdirectory
		class="hidden"
		onchange={(e) => {
			add(fromInput(e.currentTarget.files));
			e.currentTarget.value = '';
		}}
	/>

	{#if entries.length}
		<div class="grid grid-cols-1 overflow-hidden rounded-xl border border-line bg-raised/40">
			<div class="grid grid-cols-1 gap-2 px-4 pt-4 pb-3">
				<div class="flex items-center gap-3 text-sm">
					{#if running}
						<LoaderCircle class="size-4 shrink-0 animate-spin text-primary" />
					{:else if failed}
						<CircleAlert class="size-4 shrink-0 text-danger" />
					{:else}
						<CircleCheck class="size-4 shrink-0 text-primary" />
					{/if}
					<span class="min-w-0 flex-1 truncate font-medium">
						{#if running}Uploading {Math.min(done + failed + 1, entries.length)} of {entries.length}{:else}{done}
							of {entries.length} uploaded{/if}
						{#if failed}<span class="text-danger"> · {failed} failed</span>{/if}
					</span>
					<span class="shrink-0 text-xs text-muted tabular-nums">
						{formatBytes(sentBytes)} / {formatBytes(totalBytes)}
					</span>
					{#if !running}
						<Button size="xs" variant="ghost" class="shrink-0" onclick={() => (entries = [])}>
							Clear
						</Button>
					{/if}
				</div>
				<div class="h-1.5 overflow-hidden rounded-full bg-line">
					<div
						class={['h-full transition-[width]', failed && !running ? 'bg-danger' : 'bg-primary']}
						style:width="{totalBytes ? (sentBytes / totalBytes) * 100 : 0}%"
					></div>
				</div>
			</div>
			<div class="grid max-h-72 grid-cols-1 overflow-y-auto border-t border-line px-2 py-2">
				{#each sorted as e (e.path + e.file.size)}
					{@const slash = e.path.lastIndexOf('/')}
					<div class="flex items-start gap-3 rounded-lg px-3 py-2 text-sm hover:bg-raised">
						{#if e.status === 'done'}
							<CircleCheck class="mt-0.5 size-4 shrink-0 text-primary" />
						{:else if e.status === 'failed'}
							<CircleAlert class="mt-0.5 size-4 shrink-0 text-danger" />
						{:else if e.status === 'uploading'}
							<LoaderCircle class="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
						{:else}
							<Clock class="mt-0.5 size-4 shrink-0 text-muted/60" />
						{/if}
						<div class="min-w-0 flex-1">
							<p
								class={['truncate font-medium', e.status === 'queued' && 'text-muted']}
								title={e.path}
							>
								{e.path.slice(slash + 1)}
							</p>
							{#if e.status === 'failed'}
								<p class="truncate text-xs text-danger" title={e.error}>{e.error}</p>
							{:else if slash > 0}
								<p class="truncate text-xs text-muted" title={e.path}>{e.path.slice(0, slash)}</p>
							{/if}
							{#if e.status === 'uploading'}
								<div class="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
									<div
										class="h-full bg-primary transition-[width]"
										style:width="{e.progress * 100}%"
									></div>
								</div>
							{/if}
						</div>
						<span class="shrink-0 text-xs text-muted tabular-nums">
							{#if e.status === 'uploading'}{Math.round(e.progress * 100)}% ·
							{/if}{formatBytes(e.file.size)}
						</span>
					</div>
				{/each}
			</div>
		</div>
	{/if}
</div>
