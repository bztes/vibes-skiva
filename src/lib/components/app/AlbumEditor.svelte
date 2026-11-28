<script lang="ts">
	import { uploadCover } from './manage';
	import { ImageUp, Search, Sparkles, Trash2 } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import { confirm } from '#lib/components/ui/confirm.svelte.js';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import {
		cleanAlbum,
		deleteAlbum,
		searchCovers,
		setCoverFromUrl,
		updateAlbum
	} from '#lib/remote/manage.remote.js';
	import { albumHref } from '#lib/format.js';
	import type { AlbumCard } from '#lib/types.js';
	import Cover from './Cover.svelte';

	interface Props {
		open: boolean;
		album: AlbumCard;
		onsaved: () => void;
	}

	let { open = $bindable(), album, onsaved }: Props = $props();

	let title = $state('');
	let artistName = $state('');
	let year = $state('');
	let genre = $state('');
	let busy = $state(false);
	let candidates = $state<Awaited<ReturnType<typeof searchCovers>> | null>(null);
	let searching = $state(false);
	let fileInput: HTMLInputElement;

	const book = $derived(album.kind === 'audiobook');

	$effect(() => {
		if (open) {
			title = album.title;
			artistName = album.artistName;
			year = album.year ? String(album.year) : '';
			genre = album.genre ?? '';
			candidates = null;
		}
	});

	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			const target = await updateAlbum({
				id: album.id,
				title,
				artistName,
				year: year ? Number(year) : null,
				genre: genre || null
			});
			toast.success('Saved');
			open = false;
			if (target !== album.id) await goto(albumHref(album.kind, target));
			onsaved();
		} catch (err) {
			toast.error('Could not save', err);
		} finally {
			busy = false;
		}
	}

	async function findCovers() {
		searching = true;
		try {
			candidates = await searchCovers({ kind: album.kind, artist: artistName, title });
		} catch (err) {
			toast.error('Search failed', err);
		} finally {
			searching = false;
		}
	}

	async function pick(url: string) {
		busy = true;
		try {
			await setCoverFromUrl({ albumId: album.id, url });
			toast.success('Cover updated');
			candidates = null;
			onsaved();
		} catch (err) {
			toast.error('Could not set the cover', err);
		} finally {
			busy = false;
		}
	}

	async function upload(file: File) {
		busy = true;
		try {
			await uploadCover(album.id, file);
			toast.success('Cover updated');
			onsaved();
		} catch (err) {
			toast.error('Upload failed', err);
		} finally {
			busy = false;
		}
	}

	async function clean() {
		if (
			!(await confirm({
				title: 'Clean up metadata?',
				description:
					'Reads the tags of all files again, applies the cleanup rules and replaces manual changes.',
				confirmLabel: 'Clean up'
			}))
		)
			return;
		busy = true;
		try {
			await cleanAlbum(album.id);
			toast.success('Cleaned up');
			open = false;
			onsaved();
		} catch (err) {
			toast.error('Cleanup failed', err);
		} finally {
			busy = false;
		}
	}

	async function remove() {
		const ok = await confirm({
			title: `Delete ${book ? 'audiobook' : 'album'}?`,
			description: `All ${album.itemCount} files of "${album.title}" are deleted from disk.`,
			confirmLabel: 'Delete files',
			danger: true,
			typeToConfirm: 'delete'
		});
		if (!ok) return;
		busy = true;
		try {
			await deleteAlbum(album.id);
			toast.success('Deleted');
			open = false;
			await goto(book ? '/audiobooks' : '/music');
		} catch (err) {
			toast.error('Could not delete', err);
		} finally {
			busy = false;
		}
	}
</script>

<Dialog bind:open title="Edit {book ? 'audiobook' : 'album'}" size="lg">
	<div class="grid gap-6 sm:grid-cols-[10rem_1fr]">
		<div class="grid content-start gap-2">
			<Cover hash={album.cover} kind={album.kind} size={300} class="aspect-square rounded-lg" />
			<Button size="sm" onclick={() => fileInput.click()} disabled={busy}>
				<ImageUp /> Upload
			</Button>
			<Button size="sm" onclick={findCovers} loading={searching} disabled={busy}>
				<Search /> Find online
			</Button>
			<input
				bind:this={fileInput}
				type="file"
				accept="image/*"
				class="hidden"
				onchange={(e) => {
					const f = e.currentTarget.files?.[0];
					if (f) void upload(f);
					e.currentTarget.value = '';
				}}
			/>
		</div>

		<form id="album-form" class="grid content-start gap-4" onsubmit={save}>
			<Field label="Title"><Input bind:value={title} required /></Field>
			<Field label={book ? 'Author' : 'Album artist'}>
				<Input bind:value={artistName} required />
			</Field>
			<div class="grid grid-cols-2 gap-4">
				<Field label="Year">
					<Input bind:value={year} inputmode="numeric" pattern={'\\d{4}'} />
				</Field>
				<Field label="Genre"><Input bind:value={genre} /></Field>
			</div>
		</form>
	</div>

	{#if candidates}
		<div class="mt-6">
			<p class="mb-2 text-sm font-medium">Pick a cover</p>
			{#if candidates.length}
				<div class="grid grid-cols-3 gap-3 sm:grid-cols-5">
					{#each candidates as c (c.url)}
						<button
							class="group text-left disabled:opacity-50"
							disabled={busy}
							onclick={() => pick(c.url)}
						>
							<img
								src={c.thumb}
								alt={c.title}
								loading="lazy"
								class="aspect-square w-full rounded-md bg-raised object-cover ring-primary group-hover:ring-2"
							/>
							<span class="mt-1 block truncate text-xs">{c.title}</span>
							<span class="block truncate text-xs text-muted">{c.source} · {c.artist}</span>
						</button>
					{/each}
				</div>
			{:else}
				<p class="text-sm text-muted">Nothing found. Try another title or artist above.</p>
			{/if}
		</div>
	{/if}

	{#snippet footer()}
		<Button variant="danger-ghost" class="mr-auto" onclick={remove} disabled={busy}>
			<Trash2 /> Delete
		</Button>
		<Button variant="ghost" onclick={clean} disabled={busy}><Sparkles /> Clean up</Button>
		<Button type="submit" form="album-form" variant="primary" loading={busy}>Save</Button>
	{/snippet}
</Dialog>
