<script lang="ts">
	import { page } from '$app/state';
	import { getAlbumDetail, getArtistDetail } from '#lib/remote/library.remote.js';
	import Hero from '#lib/components/app/Hero.svelte';
	import MediaCard from '#lib/components/app/MediaCard.svelte';
	import CardGrid from '#lib/components/app/CardGrid.svelte';
	import TrackList from '#lib/components/app/TrackList.svelte';
	import PlayButton from '#lib/components/app/PlayButton.svelte';
	import { playAlbum } from '#lib/components/app/play.js';
	import { plural } from '#lib/format.js';
	import { player } from '#lib/player.svelte.js';

	const data = $derived(await getArtistDetail(page.params.id!));
	const cover = $derived(data.albums.find((a) => a.cover)?.cover ?? null);

	async function playAll() {
		const all = await Promise.all(data.albums.map((a) => getAlbumDetail(a.id)));
		player.play(all.flatMap((a) => a.tracks));
	}
</script>

<svelte:head><title>{data.artist.name} · Stream</title></svelte:head>

<Hero {cover} kind="artist" label="Artist" title={data.artist.name}>
	{#snippet meta()}<span>{plural(data.albums.length, 'album')}</span>{/snippet}
</Hero>

<div class="px-3.5 pb-12 md:px-5">
	<div class="px-2.5 py-5"><PlayButton onclick={playAll} /></div>

	{#if data.top.length}
		<h2 class="mb-3 px-2.5 text-xl font-bold">Popular</h2>
		<TrackList tracks={data.top} />
		<div class="h-8"></div>
	{/if}

	<h2 class="mb-1 px-2.5 text-xl font-bold">Albums</h2>
	<CardGrid>
		{#each data.albums as a (a.id)}
			<MediaCard
				href="/music/album/{a.id}"
				cover={a.cover}
				title={a.title}
				subtitle={a.year ? String(a.year) : 'Album'}
				onplay={() => playAlbum(a.id)}
			/>
		{/each}
	</CardGrid>
</div>
