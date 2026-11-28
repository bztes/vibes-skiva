<script lang="ts">
	import { uploadCover } from './manage';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import { updateItem } from '#lib/remote/manage.remote.js';
	import type { Track } from '#lib/types.js';
	import { ImageUp } from '@lucide/svelte';

	interface Props {
		track: Track | null;
		onsaved: () => void;
	}

	let { track = $bindable(), onsaved }: Props = $props();

	let open = $state(false);
	let title = $state('');
	let artistName = $state('');
	let trackNo = $state('');
	let discNo = $state('');
	let busy = $state(false);
	let fileInput = $state<HTMLInputElement>();

	$effect(() => {
		if (track) {
			title = track.title;
			artistName = track.artistName ?? '';
			trackNo = track.trackNo ? String(track.trackNo) : '';
			discNo = track.discNo ? String(track.discNo) : '';
			open = true;
		}
	});

	const num = (s: string) => (s.trim() ? Number(s) : null);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!track) return;
		busy = true;
		try {
			await updateItem({
				id: track.id,
				title,
				artistName: artistName || null,
				trackNo: num(trackNo),
				discNo: num(discNo)
			});
			toast.success('Saved');
			open = false;
			onsaved();
		} catch (err) {
			toast.error('Could not save', err);
		} finally {
			busy = false;
		}
	}

	async function upload(file: File) {
		if (!track) return;
		busy = true;
		try {
			await uploadCover(track.id, file, { item: true });
			toast.success('Thumbnail updated');
			onsaved();
		} catch (err) {
			toast.error('Upload failed', err);
		} finally {
			busy = false;
		}
	}
</script>

<Dialog
	bind:open
	title="Edit details"
	description={track?.path}
	size="md"
	onclose={() => (track = null)}
>
	<form id="item-form" class="grid gap-4" onsubmit={save}>
		<Field label="Title" hint={track?.kind === 'video' ? 'Also renames the file.' : undefined}>
			<Input bind:value={title} required />
		</Field>
		{#if track?.kind !== 'video'}
			<Field label="Artist"><Input bind:value={artistName} /></Field>
			<div class="grid grid-cols-2 gap-4">
				<Field label="Track"><Input bind:value={trackNo} inputmode="numeric" /></Field>
				<Field label="Disc"><Input bind:value={discNo} inputmode="numeric" /></Field>
			</div>
		{:else}
			<Button
				size="sm"
				class="justify-self-start"
				onclick={() => fileInput?.click()}
				disabled={busy}
			>
				<ImageUp /> Upload thumbnail
			</Button>
			<input
				bind:this={fileInput}
				type="file"
				accept="image/*"
				class="hidden"
				onchange={(e) => {
					const f = e.currentTarget.files?.[0];
					if (f) void upload(f);
				}}
			/>
		{/if}
	</form>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>Cancel</Button>
		<Button type="submit" form="item-form" variant="primary" loading={busy}>Save</Button>
	{/snippet}
</Dialog>
