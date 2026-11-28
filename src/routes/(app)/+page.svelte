<script lang="ts">
	import { FolderUp, Music } from '@lucide/svelte';
	import { getAlbumDetail, getHome } from '#lib/remote/library.remote.js';
	import { getMe } from '#lib/remote/auth.remote.js';
	import MediaCard from '#lib/components/app/MediaCard.svelte';
	import Shelf from '#lib/components/app/Shelf.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { player } from '#lib/player.svelte.js';
	import { playAlbum } from '#lib/components/app/play.js';

	const home = $derived(await getHome());
	const me = $derived(await getMe());

	const hour = new Date().getHours();
	const greeting =
		hour < 5
			? 'Good night'
			: hour < 12
				? 'Good morning'
				: hour < 18
					? 'Good afternoon'
					: 'Good evening';

	const empty = $derived(
		!home.recentAlbums.length && !home.recentBooks.length && !home.recentVideos.length
	);

	/** same place the book's page continues at */
	async function resumeBook(albumId: string) {
		const { tracks, resume } = await getAlbumDetail(albumId);
		player.play(tracks, resume?.index ?? 0, resume?.position ?? 0);
	}
</script>

<svelte:head><title>Home · Stream</title></svelte:head>

<div class="bg-linear-to-b from-primary/15 to-transparent to-60% px-3.5 pt-8 pb-12 md:px-5">
	<h1 class="mb-8 px-2.5 text-3xl font-black tracking-tight">{greeting}</h1>

	{#if empty}
		<EmptyState
			icon={Music}
			title="Your library is empty"
			description={me?.role === 'admin'
				? 'Upload files or copy them into the import folder. They are tagged, get covers and show up here.'
				: 'Nothing here yet. Ask the admin to add some music, books or videos.'}
		>
			{#if me?.role === 'admin'}
				<Button variant="primary" href="/library"><FolderUp /> Add media</Button>
			{/if}
		</EmptyState>
	{/if}

	<div class="grid gap-10">
		{#if home.continueBooks.length}
			<Shelf title="Continue listening">
				{#each home.continueBooks as c (c.track.id)}
					{@const total = c.book?.duration || c.track.duration}
					<MediaCard
						href="/audiobooks/{c.track.albumId}"
						cover={c.book?.cover ?? c.track.cover}
						kind="audiobook"
						title={c.book?.title ?? c.track.title}
						subtitle={c.book?.artistName}
						progress={total ? c.position / c.track.duration : null}
						playing={player.current?.id === c.track.id && !player.paused}
						onplay={() =>
							player.current?.id === c.track.id ? player.toggle() : resumeBook(c.track.albumId!)}
					/>
				{/each}
			</Shelf>
		{/if}

		{#if home.continueVideos.length}
			<Shelf title="Continue watching" wide>
				{#each home.continueVideos as c (c.track.id)}
					<MediaCard
						href="/videos/{c.track.id}"
						cover={c.track.cover}
						kind="video"
						title={c.track.title}
						progress={c.track.duration ? c.position / c.track.duration : null}
					/>
				{/each}
			</Shelf>
		{/if}

		{#if home.played.length}
			<Shelf title="Recently played" href="/music?sort=recent">
				{#each home.played as a (a.id)}
					<MediaCard
						href="/music/album/{a.id}"
						cover={a.cover}
						title={a.title}
						subtitle={a.artistName}
						onplay={() => playAlbum(a.id)}
					/>
				{/each}
			</Shelf>
		{/if}

		{#if home.recentAlbums.length}
			<Shelf title="New music" href="/music?sort=newest">
				{#each home.recentAlbums as a (a.id)}
					<MediaCard
						href="/music/album/{a.id}"
						cover={a.cover}
						title={a.title}
						subtitle={a.artistName}
						onplay={() => playAlbum(a.id)}
					/>
				{/each}
			</Shelf>
		{/if}

		{#if home.recentBooks.length}
			<Shelf title="New audiobooks" href="/audiobooks">
				{#each home.recentBooks as a (a.id)}
					<MediaCard
						href="/audiobooks/{a.id}"
						cover={a.cover}
						kind="audiobook"
						title={a.title}
						subtitle={a.artistName}
					/>
				{/each}
			</Shelf>
		{/if}

		{#if home.recentVideos.length}
			<Shelf title="New videos" href="/videos" wide>
				{#each home.recentVideos as v (v.id)}
					<MediaCard href="/videos/{v.id}" cover={v.cover} kind="video" title={v.title} />
				{/each}
			</Shelf>
		{/if}
	</div>
</div>
