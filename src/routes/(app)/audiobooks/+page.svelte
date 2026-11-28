<script lang="ts">
	import { BookAudio } from '@lucide/svelte';
	import { page } from '$app/state';
	import { getAlbums } from '#lib/remote/library.remote.js';
	import MediaCard from '#lib/components/app/MediaCard.svelte';
	import CardGrid from '#lib/components/app/CardGrid.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import { formatDuration } from '#lib/format.js';

	const sort = $derived(page.url.searchParams.get('sort') === 'newest' ? 'newest' : 'title');
	const books = $derived(
		await getAlbums({ kind: 'audiobook', sort: sort === 'newest' ? 'newest' : 'artist' })
	);
</script>

<svelte:head><title>Audiobooks · Stream</title></svelte:head>

<div class="px-3.5 pt-8 pb-12 md:px-5">
	<h1 class="px-2.5 text-3xl font-black tracking-tight">Audiobooks</h1>
	<Tabs
		class="mt-5 mb-4 px-2.5"
		value={sort}
		tabs={[
			{ value: 'title', label: 'By author', href: '/audiobooks' },
			{ value: 'newest', label: 'Recently added', href: '/audiobooks?sort=newest' }
		]}
	/>
	{#if books.length}
		<CardGrid>
			{#each books as b (b.id)}
				<MediaCard
					href="/audiobooks/{b.id}"
					cover={b.cover}
					kind="audiobook"
					title={b.title}
					subtitle="{b.artistName} · {formatDuration(b.duration)}"
				/>
			{/each}
		</CardGrid>
	{:else}
		<EmptyState
			icon={BookAudio}
			title="No audiobooks"
			description="Put books into the audiobooks folder of the import directory, one folder per book."
		/>
	{/if}
</div>
