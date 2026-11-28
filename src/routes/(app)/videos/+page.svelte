<script lang="ts">
	import { Clapperboard } from '@lucide/svelte';
	import { getVideos } from '#lib/remote/library.remote.js';
	import MediaCard from '#lib/components/app/MediaCard.svelte';
	import CardGrid from '#lib/components/app/CardGrid.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import { formatDuration } from '#lib/format.js';

	const data = $derived(await getVideos());
</script>

<svelte:head><title>Videos · Stream</title></svelte:head>

<div class="px-3.5 pt-8 pb-12 md:px-5">
	<h1 class="mb-4 px-2.5 text-3xl font-black tracking-tight">Videos</h1>
	{#if data.videos.length}
		<CardGrid wide>
			{#each data.videos as v (v.id)}
				{@const pos = data.progress[v.id]}
				<MediaCard
					href="/videos/{v.id}"
					cover={v.cover}
					kind="video"
					title={v.title}
					subtitle={[
						formatDuration(v.duration),
						v.height ? `${v.height}p` : null,
						pos === -1 ? 'Watched' : null
					]
						.filter(Boolean)
						.join(' · ')}
					progress={pos && pos > 0 ? pos / v.duration : null}
				/>
			{/each}
		</CardGrid>
	{:else}
		<EmptyState icon={Clapperboard} title="No videos" description="Videos you add show up here." />
	{/if}
</div>
