<script lang="ts">
	import {
		ArrowDown,
		ArrowUp,
		Globe,
		ListMusic,
		ListX,
		Lock,
		Pencil,
		Shuffle,
		Trash2
	} from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import {
		deletePlaylist,
		editPlaylistEntry,
		getPlaylistDetail,
		renamePlaylist,
		setPublic
	} from '#lib/remote/playlists.remote.js';
	import Hero from '#lib/components/app/Hero.svelte';
	import TrackList from '#lib/components/app/TrackList.svelte';
	import PlayButton from '#lib/components/app/PlayButton.svelte';
	import Cover from '#lib/components/app/Cover.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { confirm } from '#lib/components/ui/confirm.svelte.js';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import { formatDuration, plural } from '#lib/format.js';
	import { player } from '#lib/player.svelte.js';

	const id = $derived(page.params.id!);
	const data = $derived(await getPlaylistDetail(id));
	const tracks = $derived(data.tracks);
	const covers = $derived(
		[...new Set(tracks.map((t) => t.cover).filter(Boolean))].slice(0, 4) as string[]
	);
	const isCurrent = $derived(tracks.some((t) => t.id === player.current?.id));

	let renaming = $state(false);
	let name = $state('');

	async function rename(e: SubmitEvent) {
		e.preventDefault();
		await renamePlaylist({ id, name }).then(
			() => (renaming = false),
			(err) => toast.error('Could not rename', err)
		);
	}

	async function remove() {
		if (
			!(await confirm({
				title: 'Delete playlist?',
				description: `"${data.playlist.name}" is deleted. The songs stay in the library.`,
				confirmLabel: 'Delete',
				danger: true
			}))
		)
			return;
		await deletePlaylist(id);
		await goto('/');
	}

	async function togglePublic() {
		const next = !data.playlist.public;
		await setPublic({ id, public: next }).then(
			() => toast.success(next ? 'Everybody can see this playlist now' : 'Only you can see it now'),
			(e) => toast.error('Could not change it', e)
		);
	}

	const edit = (index: number, moveTo?: number) =>
		editPlaylistEntry({ id, index, moveTo }).catch((e) =>
			toast.error('Could not change the playlist', e)
		);
</script>

<svelte:head><title>{data.playlist.name} · Stream</title></svelte:head>

<Hero cover={covers[0] ?? null} kind="playlist" label="Playlist" title={data.playlist.name}>
	{#snippet art()}
		{#if covers.length >= 4}
			<div
				class="grid size-48 grid-cols-2 overflow-hidden rounded-lg shadow-2xl shadow-black/40 md:size-56"
			>
				{#each covers as c (c)}<Cover hash={c} size={256} class="aspect-square" />{/each}
			</div>
		{:else}
			<Cover
				hash={covers[0]}
				kind="playlist"
				size={512}
				class="size-48 rounded-lg shadow-2xl shadow-black/40 md:size-56"
			/>
		{/if}
	{/snippet}
	{#snippet meta()}
		{#if !data.mine}
			<span>By {data.owner} ·</span>
		{:else if data.playlist.public}
			<span>Public ·</span>
		{/if}
		<span>
			{plural(tracks.length, 'track')}{tracks.length
				? `, ${formatDuration(tracks.reduce((s, t) => s + t.duration, 0))}`
				: ''}
		</span>
	{/snippet}
</Hero>

<div class="px-4 pb-12 md:px-6">
	<div class="flex items-center gap-4 py-5">
		{#if tracks.length}
			<PlayButton
				playing={isCurrent && !player.paused}
				onclick={() => (isCurrent ? player.toggle() : player.play(tracks))}
			/>
			<button
				class="ctl size-10"
				onclick={() => player.shufflePlay(tracks)}
				aria-label="Shuffle play"
			>
				<Shuffle class="size-6" />
			</button>
		{/if}
		{#if data.mine}
			<button
				class="ctl size-10"
				onclick={togglePublic}
				aria-label={data.playlist.public ? 'Make private' : 'Make public'}
				title={data.playlist.public
					? 'Public: all users can see it. Click to make it private.'
					: 'Private: only you can see it. Click to make it public.'}
			>
				{#if data.playlist.public}<Globe class="size-5" />{:else}<Lock class="size-5" />{/if}
			</button>
			<button
				class="ctl size-10"
				onclick={() => ((name = data.playlist.name), (renaming = true))}
				aria-label="Rename"
			>
				<Pencil class="size-5" />
			</button>
			<button class="ctl size-10 hover:text-danger!" onclick={remove} aria-label="Delete playlist">
				<Trash2 class="size-5" />
			</button>
		{/if}
	</div>

	{#if tracks.length}
		<TrackList
			{tracks}
			menu={(_t, i) =>
				!data.mine
					? []
					: [
							'separator',
							{ label: 'Move up', icon: ArrowUp, onclick: () => edit(i, i - 1), hidden: i === 0 },
							{
								label: 'Move down',
								icon: ArrowDown,
								onclick: () => edit(i, i + 1),
								hidden: i === tracks.length - 1
							},
							{ label: 'Remove from playlist', icon: ListX, onclick: () => edit(i) }
						]}
		/>
	{:else}
		<EmptyState
			icon={ListMusic}
			title="This playlist is empty"
			description={data.mine
				? 'Add songs with the ⋮ menu next to any track, or the + on an album.'
				: 'Nothing in here yet.'}
		/>
	{/if}
</div>

<Dialog bind:open={renaming} title="Rename playlist" size="sm">
	<form id="rename-form" onsubmit={rename}>
		<Input bind:value={name} required maxlength={100} />
	</form>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (renaming = false)}>Cancel</Button>
		<Button type="submit" form="rename-form" variant="primary">Save</Button>
	{/snippet}
</Dialog>
