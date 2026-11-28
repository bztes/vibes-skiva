<script lang="ts">
	import { ListPlus, Plus } from '@lucide/svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import { addToPlaylist, createPlaylist, getPlaylists } from '#lib/remote/playlists.remote.js';
	import { plural } from '#lib/format.js';
	import Cover from './Cover.svelte';
	import { picker } from './playlist-picker.svelte';

	let open = $state(false);
	let name = $state('');
	let busy = $state(false);

	$effect(() => {
		if (picker.tracks) open = true;
	});

	const lists = $derived(open ? getPlaylists() : null);

	async function add(id: string, label: string) {
		const tracks = picker.tracks ?? [];
		busy = true;
		try {
			await addToPlaylist({ id, itemIds: tracks.map((t) => t.id) });
			toast.success(`Added to ${label}`);
			open = false;
		} catch (e) {
			toast.error('Could not add', e);
		} finally {
			busy = false;
		}
	}

	async function create(e: SubmitEvent) {
		e.preventDefault();
		if (!name.trim()) return;
		busy = true;
		try {
			await createPlaylist({ name, itemIds: (picker.tracks ?? []).map((t) => t.id) });
			toast.success(`Created ${name}`);
			name = '';
			open = false;
		} catch (err) {
			toast.error('Could not create the playlist', err);
		} finally {
			busy = false;
		}
	}
</script>

<Dialog
	bind:open
	size="sm"
	title="Add to playlist"
	description={picker.tracks ? plural(picker.tracks.length, 'track') : ''}
	onclose={() => (picker.tracks = null)}
>
	<form class="mb-4 flex gap-2" onsubmit={create}>
		<Input bind:value={name} placeholder="New playlist" aria-label="New playlist name" />
		<Button
			type="submit"
			variant="primary"
			size="icon"
			disabled={!name.trim()}
			loading={busy}
			aria-label="Create"
		>
			<Plus />
		</Button>
	</form>
	<div class="-mx-2 grid max-h-80 gap-0.5 overflow-y-auto">
		{#each (lists?.current ?? []).filter((l) => l.mine) as l (l.id)}
			<button
				class="flex items-center gap-3 rounded-lg p-2 text-left hover:bg-raised disabled:opacity-50"
				disabled={busy}
				onclick={() => add(l.id, l.name)}
			>
				<Cover hash={l.covers[0]} kind="playlist" size={64} class="size-10 shrink-0 rounded" />
				<span class="min-w-0 flex-1">
					<span class="block truncate text-sm font-medium">{l.name}</span>
					<span class="block text-xs text-muted">{plural(l.itemCount, 'track')}</span>
				</span>
				<ListPlus class="size-4 text-muted" />
			</button>
		{:else}
			<p class="px-2 py-4 text-center text-sm text-muted">No playlists yet.</p>
		{/each}
	</div>
</Dialog>
