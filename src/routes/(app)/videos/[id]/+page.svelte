<script lang="ts">
	import { ArrowLeft, Download, Pencil, Trash2 } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { getVideo } from '#lib/remote/library.remote.js';
	import { getMe } from '#lib/remote/auth.remote.js';
	import { confirmDeleteItem } from '#lib/components/app/manage.js';
	import LikeButton from '#lib/components/app/LikeButton.svelte';
	import ItemEditor from '#lib/components/app/ItemEditor.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Slider from '#lib/components/ui/Slider.svelte';
	import { formatBytes, formatDate, formatTime } from '#lib/format.js';
	import { PlaybackReport } from '#lib/playback-report.js';
	import { player } from '#lib/player.svelte.js';
	import { StreamControl } from '#lib/stream-control.js';
	import type { Track } from '#lib/types.js';

	const query = $derived(getVideo(page.params.id!));
	const data = $derived(await query);
	const me = $derived(await getMe());
	const t = $derived(data.track);

	let video = $state<HTMLVideoElement>();
	let editTrack = $state<Track | null>(null);
	let stream: StreamControl | undefined;
	const report = new PlaybackReport();
	/** position in the file (the video's own clock restarts with transcoded streams) */
	let time = $state(0);

	// load when the page opens or another video is opened; refreshed data (edits) don't reload
	$effect(() => {
		void t.id;
		if (!video) return;
		untrack(() => {
			player.pause();
			stream ??= new StreamControl(video!);
			stream.load(t, data.position);
			time = data.position;
		});
	});

	/** custom bar for transcoded streams, the native one can't seek in them */
	function seekTranscoded(to: number) {
		if (!stream || !video) return;
		const at = Math.max(0, Math.min(to, t.duration - 1));
		if (stream.seek(t, at)) void video.play().catch(() => undefined);
		time = at;
	}

	async function remove() {
		if (await confirmDeleteItem(t)) await goto('/videos');
	}
</script>

<svelte:head><title>{t.title} · Stream</title></svelte:head>

<div class="px-4 pt-4 pb-12 md:px-6">
	<a
		href="/videos"
		class="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-fg"
	>
		<ArrowLeft class="size-4" /> Videos
	</a>

	<div class="overflow-hidden rounded-xl bg-black shadow-2xl">
		<!-- svelte-ignore a11y_media_has_caption -->
		<video
			bind:this={video}
			controls
			playsinline
			preload="metadata"
			class="aspect-video max-h-[75dvh] w-full"
			onloadedmetadata={() => void video?.play().catch(() => undefined)}
			onplay={() => player.pause()}
			ontimeupdate={() => {
				if (!video || !stream) return;
				time = stream.time;
				report.progress(t, time, !video.paused);
			}}
			onpause={() => video && report.paused(t, time, video.ended)}
			onended={() => report.ended(t)}
		></video>
	</div>

	{#if t.transcode}
		<div class="mt-3 flex items-center gap-3 text-xs text-muted tabular-nums">
			<span>{formatTime(time)}</span>
			<Slider
				class="flex-1"
				label="Jump to"
				value={time}
				max={t.duration || 1}
				onchange={seekTranscoded}
			/>
			<span>{formatTime(t.duration)}</span>
		</div>
		<p class="mt-1 text-xs text-muted">Converted while playing, use this bar to jump.</p>
	{/if}

	<div class="mt-5 flex flex-wrap items-start justify-between gap-4">
		<div class="min-w-0">
			<h1 class="text-2xl font-bold">{t.title}</h1>
			<p class="mt-1 text-sm text-muted">
				{[
					formatTime(t.duration),
					t.width && t.height ? `${t.width}×${t.height}` : null,
					t.suffix.toUpperCase(),
					formatBytes(t.size),
					`added ${formatDate(t.createdAt)}`
				]
					.filter(Boolean)
					.join(' · ')}
			</p>
		</div>
		<div class="flex items-center gap-1">
			<LikeButton id={t.id} class="size-10" />
			<Button variant="ghost" size="icon" href="/api/download/{t.id}" aria-label="Download">
				<Download />
			</Button>
			{#if me?.role === 'admin'}
				<Button variant="ghost" size="icon" onclick={() => (editTrack = t)} aria-label="Edit">
					<Pencil />
				</Button>
				<Button variant="danger-ghost" size="icon" onclick={remove} aria-label="Delete">
					<Trash2 />
				</Button>
			{/if}
		</div>
	</div>
</div>

{#if me?.role === 'admin'}
	<ItemEditor bind:track={editTrack} onsaved={() => void query.refresh()} />
{/if}
