<script lang="ts">
	import { goto } from '$app/navigation';
	import { Heart, ListPlus, Pencil, Shuffle } from '@lucide/svelte';
	import { page } from '$app/state';
	import { getAlbumDetail, toggleStar } from '#lib/remote/library.remote.js';
	import { getMe } from '#lib/remote/auth.remote.js';
	import { confirmDeleteItem } from '#lib/components/app/manage.js';
	import Hero from '#lib/components/app/Hero.svelte';
	import TrackList from '#lib/components/app/TrackList.svelte';
	import PlayButton from '#lib/components/app/PlayButton.svelte';
	import AlbumEditor from '#lib/components/app/AlbumEditor.svelte';
	import ItemEditor from '#lib/components/app/ItemEditor.svelte';
	import { addToPlaylist } from '#lib/components/app/playlist-picker.svelte.js';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import { formatDuration, plural } from '#lib/format.js';
	import { player } from '#lib/player.svelte.js';
	import type { Track } from '#lib/types.js';

	const query = $derived(getAlbumDetail(page.params.id!));
	const data = $derived(await query);
	const me = $derived(await getMe());
	const album = $derived(data.album);

	// writable: toggled right away, reset when the data reloads
	let starred = $derived(data.starred);
	let editing = $state(false);
	let editTrack = $state<Track | null>(null);

	const isCurrent = $derived(data.tracks.some((t) => t.id === player.current?.id));
	const refresh = () => void query.refresh();

	async function star() {
		starred = !starred;
		await toggleStar({ type: 'album', id: album.id, on: starred }).catch((e) =>
			toast.error('Could not save', e)
		);
	}

	async function removeTrack(t: Track) {
		if (!(await confirmDeleteItem(t))) return;
		// the album is removed with its last file
		if (data.tracks.length === 1) await goto('/music');
		else refresh();
	}
</script>

<svelte:head><title>{album.title} · Stream</title></svelte:head>

<Hero cover={album.cover} label="Album" title={album.title}>
	{#snippet meta()}
		{#if album.artistId}
			<a href="/music/artist/{album.artistId}" class="font-semibold text-fg hover:underline">
				{album.artistName}
			</a>
		{:else}
			<span class="font-semibold text-fg">{album.artistName}</span>
		{/if}
		{#if album.year}<span>• {album.year}</span>{/if}
		<span>• {plural(album.itemCount, 'song')}, {formatDuration(album.duration)}</span>
	{/snippet}
</Hero>

<div class="px-4 pb-12 md:px-6">
	<div class="flex items-center gap-4 py-5">
		<PlayButton
			playing={isCurrent && !player.paused}
			onclick={() => (isCurrent ? player.toggle() : player.play(data.tracks))}
		/>
		<button
			class="ctl size-10"
			onclick={() => player.shufflePlay(data.tracks)}
			aria-label="Shuffle play"
		>
			<Shuffle class="size-6" />
		</button>
		<button
			class={['ctl size-10', starred && 'text-primary!']}
			onclick={star}
			aria-label={starred ? 'Unlike album' : 'Like album'}
		>
			<Heart class="size-6" fill={starred ? 'currentColor' : 'none'} />
		</button>
		<button
			class="ctl size-10"
			onclick={() => addToPlaylist(data.tracks)}
			aria-label="Add to playlist"
		>
			<ListPlus class="size-6" />
		</button>
		{#if me?.role === 'admin'}
			<button class="ctl size-10" onclick={() => (editing = true)} aria-label="Edit album">
				<Pencil class="size-5" />
			</button>
		{/if}
	</div>

	<TrackList
		tracks={data.tracks}
		variant="album"
		onplay={(i) => player.play(data.tracks, i)}
		onedit={me?.role === 'admin' ? (t) => (editTrack = t) : undefined}
		ondelete={me?.role === 'admin' ? removeTrack : undefined}
	/>

	{#if album.genre}
		<p class="mt-8 px-4 text-sm text-muted">
			Genre: <a class="hover:underline" href="/music?genre={encodeURIComponent(album.genre)}">
				{album.genre}
			</a>
		</p>
	{/if}
</div>

{#if me?.role === 'admin'}
	<AlbumEditor bind:open={editing} {album} onsaved={refresh} />
	<ItemEditor bind:track={editTrack} onsaved={refresh} />
{/if}
