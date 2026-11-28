<script lang="ts">
	import { Disc3 } from '@lucide/svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { getAlbums, getArtists, getGenres, getSongs } from '#lib/remote/library.remote.js';
	import MediaCard from '#lib/components/app/MediaCard.svelte';
	import CardGrid from '#lib/components/app/CardGrid.svelte';
	import TrackList from '#lib/components/app/TrackList.svelte';
	import { playAlbum } from '#lib/components/app/play.js';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Select from '#lib/components/ui/Select.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { plural } from '#lib/format.js';
	import type { Track } from '#lib/types.js';

	type Sort = 'newest' | 'title' | 'artist' | 'year' | 'random' | 'frequent' | 'recent';

	const tab = $derived(page.url.searchParams.get('tab') ?? 'albums');
	const sort = $derived((page.url.searchParams.get('sort') ?? 'artist') as Sort);
	const genre = $derived(page.url.searchParams.get('genre'));

	const albums = $derived(tab === 'albums' ? await getAlbums({ kind: 'music', sort }) : []);
	const shownAlbums = $derived(genre ? albums.filter((a) => a.genre === genre) : albums);
	const artists = $derived(tab === 'artists' ? await getArtists('music') : []);
	const genres = $derived(tab === 'genres' ? await getGenres() : []);

	let songs = $state<Track[]>([]);
	let songPage = $state(0);
	let more = $state(false);
	let loadingSongs = $state(false);
	async function loadSongs(reset = false) {
		loadingSongs = true;
		if (reset) songPage = 0;
		const res = await getSongs({ page: songPage });
		songs = reset ? res.tracks : [...songs, ...res.tracks];
		more = res.more;
		songPage++;
		loadingSongs = false;
	}
	$effect(() => {
		if (tab === 'songs' && !songs.length) void loadSongs(true);
	});

	const setParam = (key: string, value: string | null) => {
		const url = new URL(page.url.href);
		if (value) url.searchParams.set(key, value);
		else url.searchParams.delete(key);
		void goto(url, { replace: true, reset: false });
	};
</script>

<svelte:head><title>Music · Stream</title></svelte:head>

<div class="px-3.5 pt-8 pb-12 md:px-5">
	<div class="flex flex-wrap items-center justify-between gap-4 px-2.5">
		<h1 class="text-3xl font-black tracking-tight">Music</h1>
		{#if tab === 'albums'}
			<div class="w-44">
				<Select
					size="sm"
					value={sort}
					onchange={(e) => setParam('sort', e.currentTarget.value)}
					aria-label="Sort"
				>
					<option value="artist">Artist</option>
					<option value="title">Title</option>
					<option value="newest">Recently added</option>
					<option value="year">Year</option>
					<option value="recent">Recently played</option>
					<option value="frequent">Most played</option>
					<option value="random">Random</option>
				</Select>
			</div>
		{/if}
	</div>

	<Tabs
		class="mt-5 mb-4 px-2.5"
		value={tab}
		tabs={[
			{ value: 'albums', label: 'Albums', href: '/music' },
			{ value: 'artists', label: 'Artists', href: '/music?tab=artists' },
			{ value: 'songs', label: 'Songs', href: '/music?tab=songs' },
			{ value: 'genres', label: 'Genres', href: '/music?tab=genres' }
		]}
	/>

	{#if tab === 'albums'}
		{#if genre}
			<p class="mb-2 px-2.5 text-sm text-muted">
				Genre <strong class="text-fg">{genre}</strong> ·
				<button class="underline" onclick={() => setParam('genre', null)}>show all</button>
			</p>
		{/if}
		{#if shownAlbums.length}
			<CardGrid>
				{#each shownAlbums as a (a.id)}
					<MediaCard
						href="/music/album/{a.id}"
						cover={a.cover}
						title={a.title}
						subtitle={[a.year, a.artistName].filter(Boolean).join(' · ')}
						onplay={() => playAlbum(a.id)}
					/>
				{/each}
			</CardGrid>
		{:else}
			<EmptyState icon={Disc3} title="No albums" description="Music you add shows up here." />
		{/if}
	{:else if tab === 'artists'}
		<CardGrid>
			{#each artists as a (a.id)}
				<MediaCard
					href="/music/artist/{a.id}"
					cover={a.cover}
					kind="artist"
					title={a.name}
					subtitle={plural(a.albumCount, 'album')}
				/>
			{/each}
		</CardGrid>
	{:else if tab === 'songs'}
		<TrackList tracks={songs} />
		{#if more}
			<div class="mt-6 flex justify-center">
				<Button onclick={() => loadSongs()} loading={loadingSongs}>Load more</Button>
			</div>
		{/if}
	{:else if tab === 'genres'}
		<div class="grid grid-cols-2 gap-3 px-2.5 sm:grid-cols-3 lg:grid-cols-5">
			{#each genres as g, i (g.name)}
				<a
					href="/music?genre={encodeURIComponent(g.name ?? '')}"
					class="relative h-24 overflow-hidden rounded-xl p-4 font-bold transition-transform hover:scale-[1.02]"
					style:background="oklch(0.5 0.13 {(i * 47) % 360})"
				>
					<span class="text-lg text-white">{g.name}</span>
					<span class="absolute right-3 bottom-2 text-xs font-medium text-white/70">
						{plural(g.albumCount, 'album')}
					</span>
				</a>
			{/each}
		</div>
	{/if}
</div>
