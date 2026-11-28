<script lang="ts">
	import type { AlbumCard } from '#lib/types.js';
	import {
		BookAudio,
		CircleAlert,
		CircleCheck,
		Clapperboard,
		Copy as CopyIcon,
		Disc3,
		FolderInput,
		ImageOff,
		LoaderCircle,
		RefreshCw,
		ScanSearch,
		Sparkles
	} from '@lucide/svelte';
	import { onMount } from 'svelte';
	import {
		fetchMissingCovers,
		getImportLog,
		getIssues,
		getLibraryStatus,
		clearImportFiles,
		runImport,
		skipImportFile,
		startScan,
		stopImport
	} from '#lib/remote/manage.remote.js';
	import FileProgressList, {
		isOpen,
		type FileRow
	} from '#lib/components/app/FileProgressList.svelte';
	import Uploader from '#lib/components/app/Uploader.svelte';
	import MediaCard from '#lib/components/app/MediaCard.svelte';
	import Shelf from '#lib/components/app/Shelf.svelte';
	import Alert from '#lib/components/ui/Alert.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import { albumHref, formatBytes, relativeTime } from '#lib/format.js';

	const status = getLibraryStatus();
	const log = getImportLog();
	const issues = getIssues();
	const s = $derived(await status);
	const busy = $derived(
		!!(s.jobs.scanning || s.jobs.importing || s.jobs.coverQueue || s.jobs.hashQueue)
	);

	// files of the current / last "Import now"
	const importRows = $derived(s.jobs.importFiles.map((r): FileRow => ({ key: r.path, ...r })));
	const importListed = $derived(importRows.some((r) => isOpen(r.status)));

	let logFilter = $state<'all' | 'failed'>('all');
	const entries = $derived(
		(log.current ?? []).filter((e) => logFilter === 'all' || e.status !== 'imported')
	);

	// poll while something runs, slowly otherwise
	onMount(() => {
		let wasBusy = false;
		const id = setInterval(async () => {
			const running = busy;
			if (running || Date.now() % 15000 < 2000) {
				await status.refresh();
				if (running || wasBusy) void log.refresh();
				if (wasBusy && !running) void issues.refresh();
			}
			wasBusy = running;
		}, 2000);
		return () => clearInterval(id);
	});

	/** runs a command; toasts the message (if any) or the error */
	async function act(fn: () => Promise<unknown>, message?: string) {
		try {
			await fn();
			if (message) toast.success(message);
			void status.refresh();
		} catch (e) {
			toast.error('Failed', e);
		}
	}

	const kinds = [
		{ key: 'music', label: 'Music', icon: Disc3 },
		{ key: 'audiobook', label: 'Audiobooks', icon: BookAudio },
		{ key: 'video', label: 'Videos', icon: Clapperboard }
	] as const;
	type KindKey = (typeof kinds)[number]['key'];

	/** what "Import now" picks up from the import folder */
	let importKinds = $state<KindKey[]>(kinds.map((k) => k.key));

	function toggleImportKind(key: KindKey) {
		importKinds = importKinds.includes(key)
			? importKinds.filter((k) => k !== key)
			: [...importKinds, key];
	}
</script>

<svelte:head><title>Library · Stream</title></svelte:head>

<div class="mx-auto grid max-w-5xl grid-cols-1 gap-6 px-4 pt-8 pb-12 md:px-6">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<div>
			<h1 class="text-3xl font-black tracking-tight">Library</h1>
			<p class="mt-1 text-sm text-muted">Add media, import it and fix metadata.</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<Button
				size="sm"
				onclick={() => act(() => startScan(false), 'Scan started')}
				disabled={s.jobs.scanning}
			>
				<ScanSearch /> Scan
			</Button>
			<Button
				size="sm"
				variant="ghost"
				onclick={() => act(() => startScan(true), 'Full rescan started')}
				disabled={s.jobs.scanning}
				title="Reads all files again, not only changed ones"
			>
				<RefreshCw /> Full rescan
			</Button>
		</div>
	</div>

	<div class="grid gap-3 sm:grid-cols-3">
		{#each kinds as k (k.key)}
			{@const c = s.counts[k.key]}
			<div class="flex items-center gap-4 rounded-2xl bg-raised/50 p-4">
				<span class="grid size-11 place-items-center rounded-full bg-primary/15 text-link">
					<k.icon class="size-5" />
				</span>
				<div>
					<p class="text-2xl font-bold tabular-nums">{c?.files ?? 0}</p>
					<p class="text-xs text-muted">{k.label} files · {formatBytes(c?.size ?? 0)}</p>
				</div>
			</div>
		{/each}
	</div>

	{#if busy}
		<div
			class="grid grid-cols-1 gap-2 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm"
		>
			{#if s.jobs.scanning}
				<p class="flex items-center gap-2">
					<LoaderCircle class="size-4 animate-spin text-primary" /> Scanning the library: {s.jobs
						.scanned} files
				</p>
			{/if}
			{#if s.jobs.importing && !importListed}
				<p class="flex items-center gap-2">
					<LoaderCircle class="size-4 shrink-0 animate-spin text-primary" />
					<span class="min-w-0 truncate" title={s.jobs.importCurrent}>
						Importing {s.jobs.importCurrent}
					</span>
					{#if s.jobs.importQueue}<span class="shrink-0 text-muted">
							({s.jobs.importQueue} more)
						</span>{/if}
				</p>
			{/if}
			{#if s.jobs.hashQueue}
				<p class="flex items-center gap-2">
					<LoaderCircle class="size-4 animate-spin text-primary" /> Hashing files for duplicate detection:
					{s.jobs.hashQueue} left
				</p>
			{/if}
			{#if s.jobs.coverQueue}
				<p class="flex items-center gap-2">
					<LoaderCircle class="size-4 animate-spin text-primary" /> Looking up covers: {s.jobs
						.coverQueue} left
				</p>
			{/if}
		</div>
	{/if}

	{#if !s.ffmpeg}
		<Alert tone="warning" title="ffmpeg not found">
			Without ffmpeg there are no video thumbnails, and formats browsers can't play (wma, mkv, avi,
			...) can't be converted. The docker image includes it.
		</Alert>
	{/if}

	<Card class="bg-raised/50" title="Upload">
		<Uploader ondone={() => void status.refresh()} />
	</Card>

	<Card class="bg-raised/50" title="Import folder">
		{#snippet actions()}
			<Button
				size="sm"
				variant="primary"
				onclick={() => act(() => runImport(importKinds), 'Import started')}
				disabled={s.jobs.importing || !importKinds.length}
			>
				<FolderInput /> Import now
			</Button>
		{/snippet}
		<div class="grid grid-cols-1 gap-3 text-sm">
			<div class="flex flex-wrap items-center gap-2" role="group" aria-label="Types to import">
				<span class="text-muted">Import:</span>
				{#each kinds as k (k.key)}
					{@const on = importKinds.includes(k.key)}
					<button
						type="button"
						class={[
							'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors [&_svg]:size-4',
							on ? 'bg-fg text-bg' : 'bg-raised text-muted hover:bg-line hover:text-fg'
						]}
						aria-pressed={on}
						onclick={() => toggleImportKind(k.key)}
					>
						<k.icon />
						{k.label}
					</button>
				{/each}
			</div>
			<p class="text-muted">
				Copy files into this folder, e.g. with a network share or <code class="font-mono text-xs">
					rsync
				</code>. Click <strong>Import now</strong> when the copy is complete. Subfolders
				<code class="font-mono text-xs">music</code>,
				<code class="font-mono text-xs">audiobooks</code>
				and <code class="font-mono text-xs">videos</code> set the type; elsewhere it is detected. Files
				of types not selected stay in the folder.
			</p>
			<div class="flex items-center gap-2">
				<code
					title={s.importDir}
					class="min-w-0 flex-1 truncate rounded-lg bg-surface px-3 py-2 font-mono text-xs"
				>
					{s.importDir}
				</code>
				<Button
					size="icon-sm"
					aria-label="Copy path"
					onclick={() =>
						navigator.clipboard.writeText(s.importDir).then(() => toast.success('Path copied'))}
				>
					<CopyIcon />
				</Button>
			</div>
			{#if importRows.length}
				<FileProgressList
					rows={importRows}
					verb="Importing"
					doneVerb="imported"
					oncancel={() => act(() => stopImport(), 'Import stops after the current file')}
					onclear={() => act(() => clearImportFiles())}
					onremove={(path) => act(() => skipImportFile(path))}
				/>
			{/if}
		</div>
	</Card>

	<Card class="bg-raised/50" title="Recent imports" flush>
		{#snippet actions()}
			<Tabs
				value={logFilter}
				onchange={(v) => (logFilter = v as 'all' | 'failed')}
				tabs={[
					{ value: 'all', label: 'All' },
					{ value: 'failed', label: 'Problems' }
				]}
			/>
		{/snippet}
		<div class="max-h-96 overflow-y-auto px-2 py-3">
			{#each entries as e (e.id)}
				<div class="flex items-start gap-3 rounded-lg px-3 py-2 text-sm hover:bg-raised">
					{#if e.status === 'imported'}
						<CircleCheck class="mt-0.5 size-4 shrink-0 text-primary" />
					{:else if e.status === 'duplicate'}
						<CopyIcon class="mt-0.5 size-4 shrink-0 text-warning" />
					{:else}
						<CircleAlert class="mt-0.5 size-4 shrink-0 text-danger" />
					{/if}
					<div class="min-w-0 flex-1">
						<p class="truncate font-medium" title={e.file}>{e.file}</p>
						{#if e.message}<p class="truncate text-xs text-muted" title={e.message}>
								{e.status === 'imported' ? '→ ' : ''}{e.message}
							</p>{/if}
					</div>
					<span class="shrink-0 text-xs text-muted">{relativeTime(e.createdAt)}</span>
				</div>
			{:else}
				<p class="px-3 py-6 text-center text-sm text-muted">Nothing imported yet.</p>
			{/each}
		</div>
		{#if entries.some((e) => e.status !== 'imported')}
			<p class="border-t border-line px-5 py-3 text-xs text-muted">
				Failed files are moved to <code class="font-mono">_failed</code>, duplicates to
				<code class="font-mono">_duplicates</code> in the import folder.
			</p>
		{/if}
	</Card>

	{#if issues.current}
		{@const i = issues.current}
		{#if i.noCover.length || i.unknown.length || i.videosNoCover.length}
			<section class="grid grid-cols-1 gap-6">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h2 class="flex items-center gap-2 text-xl font-bold">
						<Sparkles class="size-5 text-primary" /> Needs a look
					</h2>
					{#if i.noCover.length}
						<Button
							size="sm"
							onclick={() => act(() => fetchMissingCovers(), 'Looking up covers')}
							disabled={!!s.jobs.coverQueue}
						>
							<ImageOff /> Find missing covers
						</Button>
					{/if}
				</div>
				{@render albumShelf('Without cover', i.noCover)}
				{@render albumShelf('Unknown artist or album', i.unknown)}
				{#if i.videosNoCover.length}
					<Shelf title="Videos without thumbnail" wide>
						{#each i.videosNoCover as v (v.id)}
							<MediaCard href="/videos/{v.id}" cover={null} kind="video" title={v.title} />
						{/each}
					</Shelf>
				{/if}
				<p class="px-2.5 text-xs text-muted">
					<Badge>Tip</Badge> Open an album and use the pencil to edit tags, pick a cover or run the cleanup
					again.
				</p>
			</section>
		{/if}
	{/if}
</div>

{#snippet albumShelf(title: string, albums: AlbumCard[])}
	{#if albums.length}
		<Shelf title="{title} ({albums.length})">
			{#each albums as a (a.id)}
				<MediaCard
					href={albumHref(a.kind, a.id)}
					cover={a.cover}
					kind={a.kind}
					title={a.title}
					subtitle={a.artistName}
				/>
			{/each}
		</Shelf>
	{/if}
{/snippet}
