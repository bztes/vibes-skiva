<script lang="ts">
	import { Search } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { search } from '#lib/remote/library.remote.js';
	import MediaCard from '#lib/components/app/MediaCard.svelte';
	import CardGrid from '#lib/components/app/CardGrid.svelte';
	import TrackList from '#lib/components/app/TrackList.svelte';
	import { playAlbum } from '#lib/components/app/play.js';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import { plural } from '#lib/format.js';

	const initial = page.url.searchParams.get('q') ?? '';
	let q = $state(initial);
	let debounced = $state(initial);
	let timer: ReturnType<typeof setTimeout>;
	let input: HTMLInputElement;

	$effect(() => {
		const value = q;
		clearTimeout(timer);
		timer = setTimeout(() => {
			debounced = value;
			const url = new URL(page.url.href);
			if (value) url.searchParams.set('q', value);
			else url.searchParams.delete('q');
			void goto(url, { replace: true, reset: false });
		}, 250);
	});

	$effect(() => input.focus());

	const results = $derived(await search(debounced));
	const tracks = $derived(results.tracks.filter((t) => t.kind !== 'video'));
	const videos = $derived(results.tracks.filter((t) => t.kind === 'video'));
	const albums = $derived(results.albums.filter((a) => a.kind === 'music'));
	const books = $derived(results.albums.filter((a) => a.kind === 'audiobook'));
	const nothing = $derived(
		debounced.trim() && !results.artists.length && !results.albums.length && !results.tracks.length
	);
</script>

<svelte:head><title>Search · Stream</title></svelte:head>

<div class="px-3.5 pt-6 pb-12 md:px-5">
	<div class="sticky top-0 z-10 -mx-3.5 bg-surface/90 px-6 py-3 backdrop-blur md:-mx-5 md:px-7">
		<label class="relative block max-w-md">
			<Search
				class="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted"
			/>
			<input
				bind:this={input}
				bind:value={q}
				type="search"
				placeholder="What do you want to play?"
				class="h-12 w-full rounded-full border border-line bg-raised pr-4 pl-12 text-fg placeholder:text-muted focus:border-fg/40 focus:outline-none"
			/>
		</label>
	</div>

	{#if !debounced.trim()}
		<EmptyState
			icon={Search}
			title="Search your library"
			description="Songs, albums, artists, audiobooks and videos."
		/>
	{:else if nothing}
		<EmptyState
			icon={Search}
			title="No results for “{debounced}”"
			description="Check the spelling or try fewer words."
		/>
	{:else}
		<div class="mt-4 grid gap-10">
			{#if tracks.length}
				<section>
					<h2 class="mb-3 px-2.5 text-xl font-bold">Songs and chapters</h2>
					<TrackList tracks={tracks.slice(0, 10)} />
				</section>
			{/if}
			{#if results.artists.length}
				<section>
					<h2 class="mb-1 px-2.5 text-xl font-bold">Artists and authors</h2>
					<CardGrid>
						{#each results.artists as a (a.id)}
							<MediaCard
								href={a.kind === 'music'
									? `/music/artist/${a.id}`
									: `/search?q=${encodeURIComponent(a.name)}`}
								cover={a.cover}
								kind="artist"
								title={a.name}
								subtitle={a.kind === 'music' ? plural(a.albumCount, 'album') : 'Author'}
							/>
						{/each}
					</CardGrid>
				</section>
			{/if}
			{#if albums.length}
				<section>
					<h2 class="mb-1 px-2.5 text-xl font-bold">Albums</h2>
					<CardGrid>
						{#each albums as a (a.id)}
							<MediaCard
								href="/music/album/{a.id}"
								cover={a.cover}
								title={a.title}
								subtitle={a.artistName}
								onplay={() => playAlbum(a.id)}
							/>
						{/each}
					</CardGrid>
				</section>
			{/if}
			{#if books.length}
				<section>
					<h2 class="mb-1 px-2.5 text-xl font-bold">Audiobooks</h2>
					<CardGrid>
						{#each books as a (a.id)}
							<MediaCard
								href="/audiobooks/{a.id}"
								cover={a.cover}
								kind="audiobook"
								title={a.title}
								subtitle={a.artistName}
							/>
						{/each}
					</CardGrid>
				</section>
			{/if}
			{#if videos.length}
				<section>
					<h2 class="mb-1 px-2.5 text-xl font-bold">Videos</h2>
					<CardGrid wide>
						{#each videos as v (v.id)}
							<MediaCard href="/videos/{v.id}" cover={v.cover} kind="video" title={v.title} />
						{/each}
					</CardGrid>
				</section>
			{/if}
		</div>
	{/if}
</div>
