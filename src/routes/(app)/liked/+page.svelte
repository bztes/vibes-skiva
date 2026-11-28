<script lang="ts">
	import { Heart } from '@lucide/svelte';
	import { getLiked } from '#lib/remote/library.remote.js';
	import Hero from '#lib/components/app/Hero.svelte';
	import TrackList from '#lib/components/app/TrackList.svelte';
	import PlayButton from '#lib/components/app/PlayButton.svelte';
	import MediaCard from '#lib/components/app/MediaCard.svelte';
	import CardGrid from '#lib/components/app/CardGrid.svelte';
	import { playAlbum } from '#lib/components/app/play.js';
	import { liked } from '#lib/components/app/likes.svelte.js';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import { albumHref, plural } from '#lib/format.js';
	import { player } from '#lib/player.svelte.js';

	const data = $derived(await getLiked());
	// unliking on this page hides the entry right away
	const tracks = $derived(data.tracks.filter((t) => liked.has(t.id)));
</script>

<svelte:head><title>Liked · Stream</title></svelte:head>

<Hero cover={null} label="Collection" title="Liked">
	{#snippet art()}
		<div
			class="grid size-48 place-items-center rounded-lg bg-linear-to-br from-accent-800 via-accent-500 to-accent-200 shadow-2xl shadow-black/40 md:size-56"
		>
			<Heart class="size-20 text-white" fill="currentColor" />
		</div>
	{/snippet}
	{#snippet meta()}<span>{plural(tracks.length, 'track')}</span>{/snippet}
</Hero>

<div class="px-4 pb-12 md:px-6">
	{#if tracks.length}
		<div class="py-5"><PlayButton onclick={() => player.play(tracks)} /></div>
		<TrackList {tracks} />
	{:else}
		<EmptyState
			icon={Heart}
			title="Nothing liked yet"
			description="Tap the heart on songs, chapters or videos to collect them here."
		/>
	{/if}

	{#if data.albums.length}
		<h2 class="mt-10 mb-1 px-2.5 text-xl font-bold">Liked albums</h2>
		<CardGrid>
			{#each data.albums as a (a.id)}
				<MediaCard
					href={albumHref(a.kind, a.id)}
					cover={a.cover}
					kind={a.kind}
					title={a.title}
					subtitle={a.artistName}
					onplay={a.kind === 'music' ? () => playAlbum(a.id) : undefined}
				/>
			{/each}
		</CardGrid>
	{/if}
</div>
