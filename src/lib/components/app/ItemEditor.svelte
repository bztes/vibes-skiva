<script lang="ts">
	import { uploadCover } from './manage';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Field from '#lib/components/ui/Field.svelte';
	import Input, { input } from '#lib/components/ui/Input.svelte';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import { hasLyrics } from '#lib/lyrics.js';
	import { getLyrics } from '#lib/remote/library.remote.js';
	import { getLyricsText, updateItem } from '#lib/remote/manage.remote.js';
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
	let lyrics = $state('');
	/** as loaded, to save only changed lyrics; null while loading */
	let lyricsBefore = $state<string | null>(null);
	let busy = $state(false);
	let fileInput = $state<HTMLInputElement>();

	$effect(() => {
		if (track) {
			title = track.title;
			artistName = track.artistName ?? '';
			trackNo = track.trackNo ? String(track.trackNo) : '';
			discNo = track.discNo ? String(track.discNo) : '';
			lyrics = '';
			lyricsBefore = null;
			if (hasLyrics(track.kind)) void loadLyrics(track.id);
			open = true;
		}
	});

	async function loadLyrics(id: string) {
		const text = await getLyricsText(id).catch(() => null);
		if (track?.id === id && text !== null) lyrics = lyricsBefore = text;
	}

	const num = (s: string) => (s.trim() ? Number(s) : null);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!track) return;
		busy = true;
		try {
			const lyricsChanged = lyricsBefore !== null && lyrics !== lyricsBefore;
			await updateItem({
				id: track.id,
				title,
				artistName: artistName || null,
				trackNo: num(trackNo),
				discNo: num(discNo),
				lyrics: lyricsChanged ? lyrics : undefined
			});
			if (lyricsChanged) void getLyrics(track.id).refresh();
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
			{#if track && hasLyrics(track.kind)}
				<Field
					label="Lyrics"
					hint="Plain text, or LRC ([01:23.45] line) for lyrics that follow the song. Empty removes them."
				>
					<textarea
						bind:value={lyrics}
						class={input({ mono: true, class: 'h-48 resize-y py-2' })}
						disabled={lyricsBefore === null}
						placeholder={lyricsBefore === null ? 'Loading…' : 'No lyrics'}
						spellcheck="false"></textarea>
				</Field>
			{/if}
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
