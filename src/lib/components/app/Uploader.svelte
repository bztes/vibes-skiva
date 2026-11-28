<script lang="ts">
	import { FileAudio, FolderUp, Upload } from '@lucide/svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import FileProgressList, { type FileRow } from '#lib/components/app/FileProgressList.svelte';
	import { uploads, type UploadKind } from '#lib/components/app/uploads.svelte.js';

	let { ondone }: { ondone: () => void } = $props();

	$effect(() => uploads.onchange(() => ondone()));

	let dragging = $state(false);
	let filesInput: HTMLInputElement;
	let folderInput: HTMLInputElement;

	const shown = {
		queued: 'queued',
		hashing: 'active',
		uploading: 'active',
		done: 'done',
		duplicate: 'duplicate',
		failed: 'failed'
	} as const;
	const rows = $derived(
		uploads.entries.map((e): FileRow => ({
			key: String(e.id),
			path: e.path,
			size: e.file.size,
			status: shown[e.status],
			progress: e.status === 'uploading' ? e.progress : undefined,
			message: e.status === 'hashing' ? 'Checking for duplicates' : e.error
		}))
	);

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
			value={uploads.kind}
			onchange={(v) => (uploads.kind = v as UploadKind)}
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
			if (e.dataTransfer) uploads.add(await fromDrop(e.dataTransfer.items));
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
			uploads.add(fromInput(e.currentTarget.files));
			e.currentTarget.value = '';
		}}
	/>
	<input
		bind:this={folderInput}
		type="file"
		webkitdirectory
		class="hidden"
		onchange={(e) => {
			uploads.add(fromInput(e.currentTarget.files));
			e.currentTarget.value = '';
		}}
	/>

	{#if uploads.entries.length}
		<FileProgressList
			{rows}
			verb="Uploading"
			doneVerb="uploaded"
			oncancel={() => uploads.cancel()}
			onclear={() => uploads.clear()}
			onremove={(key) => uploads.remove(Number(key))}
		/>
	{/if}
</div>
