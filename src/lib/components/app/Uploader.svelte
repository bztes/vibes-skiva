<script lang="ts">
	import {
		CircleAlert,
		CircleCheck,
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
		toast.success('Upload finished', 'The files are being imported now.');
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

<div class="grid gap-4">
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
		<div class="rounded-xl bg-raised/50 p-4">
			<div class="flex items-center justify-between text-sm">
				<span class="font-medium">
					{#if running}Uploading {done + 1} of {entries.length}{:else}{done} uploaded{#if failed}, {failed}
							failed{/if}{/if}
				</span>
				<span class="text-muted tabular-nums">
					{formatBytes(sentBytes)} / {formatBytes(totalBytes)}
				</span>
			</div>
			<div class="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
				<div
					class="h-full bg-primary transition-[width]"
					style:width="{totalBytes ? (sentBytes / totalBytes) * 100 : 0}%"
				></div>
			</div>
			<div class="mt-3 grid max-h-56 gap-1 overflow-y-auto text-sm">
				{#each entries.toReversed() as e (e.path + e.file.size)}
					<div class="flex items-center gap-2">
						{#if e.status === 'done'}
							<CircleCheck class="size-4 shrink-0 text-primary" />
						{:else if e.status === 'failed'}
							<CircleAlert class="size-4 shrink-0 text-danger" />
						{:else if e.status === 'uploading'}
							<LoaderCircle class="size-4 shrink-0 animate-spin text-muted" />
						{:else}
							<span class="size-4 shrink-0"></span>
						{/if}
						<span class="min-w-0 flex-1 truncate">{e.path}</span>
						<span class="shrink-0 text-xs text-muted">{e.error ?? formatBytes(e.file.size)}</span>
					</div>
				{/each}
			</div>
			{#if !running}
				<Button size="xs" variant="ghost" class="mt-2" onclick={() => (entries = [])}>
					Clear list
				</Button>
			{/if}
		</div>
	{/if}
</div>
