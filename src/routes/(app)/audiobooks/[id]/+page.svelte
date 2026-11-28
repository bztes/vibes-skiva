<script lang="ts">
	import { goto } from '$app/navigation';
	import { Check, Pencil, RotateCcw } from '@lucide/svelte';
	import { page } from '$app/state';
	import { getAlbumDetail, markFinished } from '#lib/remote/library.remote.js';
	import { getMe } from '#lib/remote/auth.remote.js';
	import { confirmDeleteItem } from '#lib/components/app/manage.js';
	import Hero from '#lib/components/app/Hero.svelte';
	import TrackList from '#lib/components/app/TrackList.svelte';
	import PlayButton from '#lib/components/app/PlayButton.svelte';
	import AlbumEditor from '#lib/components/app/AlbumEditor.svelte';
	import ItemEditor from '#lib/components/app/ItemEditor.svelte';
	import Equalizer from '#lib/components/app/Equalizer.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import { formatDuration, formatTime, plural } from '#lib/format.js';
	import { player } from '#lib/player.svelte.js';
	import type { Track } from '#lib/types.js';

	const query = $derived(getAlbumDetail(page.params.id!));
	const data = $derived(await query);
	const me = $derived(await getMe());
	const book = $derived(data.album);
	const tracks = $derived(data.tracks);

	let editing = $state(false);
	let editTrack = $state<Track | null>(null);

	const allFinished = $derived(
		tracks.length > 0 && tracks.every((t) => data.progress[t.id] === -1)
	);
	const resume = $derived(data.resume);

	// live progress while this book plays
	const playingIndex = $derived(tracks.findIndex((t) => t.id === player.current?.id));
	const done = $derived.by(() => {
		const index = playingIndex >= 0 ? playingIndex : (resume?.index ?? 0);
		const pos = playingIndex >= 0 ? player.time : (resume?.position ?? 0);
		if (allFinished) return book.duration;
		return tracks.slice(0, index).reduce((s, t) => s + t.duration, 0) + pos;
	});
	const fraction = $derived(book.duration ? Math.min(1, done / book.duration) : 0);

	const chapters = $derived(
		tracks.length === 1 && tracks[0].chapters?.length ? tracks[0].chapters : null
	);

	function play() {
		if (playingIndex >= 0) return player.toggle();
		player.play(tracks, resume?.index ?? 0, resume?.position ?? 0);
	}

	async function setFinished(finished: boolean) {
		await markFinished({ itemIds: tracks.map((t) => t.id), finished }).catch((e) =>
			toast.error('Could not save', e)
		);
		void query.refresh();
	}

	async function removeTrack(t: Track) {
		if (!(await confirmDeleteItem(t))) return;
		// the book is removed with its last file
		if (tracks.length === 1) await goto('/audiobooks');
		else void query.refresh();
	}
</script>

<svelte:head><title>{book.title} · Stream</title></svelte:head>

<Hero cover={book.cover} kind="audiobook" label="Audiobook" title={book.title}>
	{#snippet meta()}
		<span class="font-semibold text-fg">{book.artistName}</span>
		{#if book.year}<span>• {book.year}</span>{/if}
		<span>• {formatDuration(book.duration)}</span>
		{#if tracks.length > 1}<span>• {plural(tracks.length, 'file')}</span>{/if}
	{/snippet}
</Hero>

<div class="px-4 pb-12 md:px-6">
	<div class="flex flex-wrap items-center gap-4 py-5">
		<PlayButton
			playing={playingIndex >= 0 && !player.paused}
			onclick={play}
			label={resume ? 'Continue' : 'Play'}
		/>
		<div class="min-w-48 flex-1">
			<p class="text-sm font-semibold">
				{#if allFinished}Finished{:else if fraction > 0}{formatDuration(book.duration - done)} left{:else}Not
					started{/if}
			</p>
			<div class="mt-2 h-1 max-w-sm overflow-hidden rounded-full bg-line">
				<div class="h-full bg-primary transition-[width]" style:width="{fraction * 100}%"></div>
			</div>
		</div>
		{#if allFinished}
			<Button size="sm" onclick={() => setFinished(false)}>
				<RotateCcw /> Mark as not started
			</Button>
		{:else}
			<Button size="sm" onclick={() => setFinished(true)}><Check /> Mark as finished</Button>
		{/if}
		{#if me?.role === 'admin'}
			<button class="ctl size-10" onclick={() => (editing = true)} aria-label="Edit audiobook">
				<Pencil class="size-5" />
			</button>
		{/if}
	</div>

	{#if chapters}
		<h2 class="mb-2 px-4 text-lg font-bold">Chapters</h2>
		<div class="grid">
			{#each chapters as c, i (i)}
				{@const next = chapters[i + 1]?.start ?? tracks[0].duration}
				{@const active = playingIndex === 0 && player.time >= c.start && player.time < next}
				<button
					class="group flex items-center gap-4 rounded-lg px-4 py-2.5 text-left hover:bg-raised/70"
					onclick={() =>
						playingIndex === 0 ? player.seek(c.start) : player.play(tracks, 0, c.start)}
				>
					<span class="w-6 text-right text-sm text-muted tabular-nums">
						{#if active}<Equalizer playing={!player.paused} />{:else}{i + 1}{/if}
					</span>
					<span class={['min-w-0 flex-1 truncate font-medium', active && 'text-primary']}>
						{c.title}
					</span>
					<span class="text-sm text-muted tabular-nums">{formatTime(next - c.start)}</span>
				</button>
			{/each}
		</div>
	{:else}
		<TrackList
			{tracks}
			variant="album"
			progress={data.progress}
			onplay={(i) => player.play(tracks, i, Math.max(0, data.progress[tracks[i].id] ?? 0))}
			onedit={me?.role === 'admin' ? (t) => (editTrack = t) : undefined}
			ondelete={me?.role === 'admin' ? removeTrack : undefined}
		/>
	{/if}
</div>

{#if me?.role === 'admin'}
	<AlbumEditor bind:open={editing} album={book} onsaved={() => void query.refresh()} />
	<ItemEditor bind:track={editTrack} onsaved={() => void query.refresh()} />
{/if}
