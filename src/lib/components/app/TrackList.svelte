<script lang="ts">
	import {
		Clock,
		Disc3,
		Download,
		ListEnd,
		ListPlus,
		ListStart,
		Pencil,
		Play,
		Trash2,
		UserRound
	} from '@lucide/svelte';
	import Menu, { type MenuItem } from '#lib/components/ui/Menu.svelte';
	import { albumHref, formatTime } from '#lib/format.js';
	import { player } from '#lib/player.svelte.js';
	import type { Track } from '#lib/types.js';
	import Cover from './Cover.svelte';
	import Equalizer from './Equalizer.svelte';
	import LikeButton from './LikeButton.svelte';
	import { addToPlaylist } from './playlist-picker.svelte';
	import { liked } from './likes.svelte';
	import { toast } from '#lib/components/ui/toast.svelte.js';

	interface Props {
		tracks: Track[];
		/** album: track numbers and disc headers; list: covers and album column */
		variant?: 'album' | 'list';
		onplay?: (index: number) => void;
		/** extra menu entries, e.g. "Remove from playlist" */
		menu?: (track: Track, index: number) => (MenuItem | 'separator')[];
		/** admin actions */
		onedit?: (track: Track) => void;
		ondelete?: (track: Track) => void;
		/** resume positions (audiobooks), seconds; -1 = finished */
		progress?: Record<string, number>;
	}

	let { tracks, variant = 'list', onplay, menu, onedit, ondelete, progress }: Props = $props();

	const multiDisc = $derived(
		variant === 'album' && new Set(tracks.map((t) => t.discNo ?? 1)).size > 1
	);

	function play(i: number) {
		if (onplay) onplay(i);
		else player.play(tracks, i);
	}

	function items(t: Track, i: number): (MenuItem | 'separator')[] {
		return [
			{ label: 'Play', icon: Play, onclick: () => play(i) },
			{
				label: 'Play next',
				icon: ListStart,
				onclick: () => {
					player.playNext([t]);
					toast.info('Plays next', t.title);
				}
			},
			{
				label: 'Add to queue',
				icon: ListEnd,
				onclick: () => {
					player.enqueue([t]);
					toast.info('Added to queue', t.title);
				}
			},
			{ label: 'Add to playlist', icon: ListPlus, onclick: () => addToPlaylist([t]) },
			'separator',
			{
				label: 'Go to album',
				icon: Disc3,
				href: t.albumId ? albumHref(t.kind, t.albumId) : undefined,
				hidden: !t.albumId || variant === 'album'
			},
			{
				label: 'Go to artist',
				icon: UserRound,
				href: `/music/artist/${t.artistId}`,
				hidden: !t.artistId || t.kind !== 'music'
			},
			{
				label: 'Download',
				icon: Download,
				onclick: () => (location.href = `/api/download/${t.id}`)
			},
			...(menu?.(t, i) ?? []),
			...(onedit || ondelete ? (['separator'] as const) : []),
			{ label: 'Edit details', icon: Pencil, onclick: () => onedit?.(t), hidden: !onedit },
			{
				label: 'Delete file',
				icon: Trash2,
				danger: true,
				onclick: () => ondelete?.(t),
				hidden: !ondelete
			}
		];
	}
	/** shared by the header and the rows */
	const columns = $derived(
		variant === 'list'
			? 'grid-cols-[1.5rem_1fr_auto] md:grid-cols-[1.5rem_1fr_0.7fr_auto]'
			: 'grid-cols-[1.5rem_1fr_auto]'
	);
</script>

<div class="grid" role="list">
	<div
		class={[
			'grid items-center gap-4 border-b border-line px-4 pb-2 text-xs font-medium tracking-wider text-muted uppercase',
			columns
		]}
	>
		<span class="text-right">#</span>
		<span>Title</span>
		{#if variant === 'list'}<span class="max-md:hidden">Album</span>{/if}
		<span class="flex w-[7.5rem] justify-end pr-10"><Clock class="size-4" /></span>
	</div>

	<div class="mt-2 grid">
		{#each tracks as t, i (t.id + i)}
			{@const active = player.current?.id === t.id}
			{@const pos = progress?.[t.id]}
			{#if multiDisc && (i === 0 || (tracks[i - 1].discNo ?? 1) !== (t.discNo ?? 1))}
				<p class="flex items-center gap-2 px-4 pt-4 pb-2 text-sm font-semibold text-muted">
					<Disc3 class="size-4" /> Disc {t.discNo ?? 1}
				</p>
			{/if}
			<div
				role="listitem"
				class={[
					'group grid items-center gap-4 rounded-lg px-4 py-1.5 transition-colors hover:bg-raised/70',
					columns
				]}
				ondblclick={() => play(i)}
			>
				<button
					class="relative grid h-8 place-items-center text-sm text-muted tabular-nums"
					aria-label="Play {t.title}"
					onclick={() => play(i)}
				>
					{#if active}
						<span class="group-hover:hidden"><Equalizer playing={!player.paused} /></span>
					{:else}
						<span class="text-right group-hover:hidden">
							{variant === 'album' ? (t.trackNo ?? i + 1) : i + 1}
						</span>
					{/if}
					<Play class="hidden size-4 text-fg group-hover:block" fill="currentColor" />
				</button>

				<button class="flex min-w-0 items-center gap-3 text-left" onclick={() => play(i)}>
					{#if variant === 'list'}
						<Cover hash={t.cover} kind={t.kind} size={64} class="size-10 shrink-0 rounded" />
					{/if}
					<span class="min-w-0">
						<span class={['block truncate font-medium', active && 'text-primary']}>{t.title}</span>
						{#if t.artistName && (variant === 'list' || t.kind === 'music')}
							<span class="block truncate text-sm text-muted">{t.artistName}</span>
						{/if}
						{#if pos !== undefined && t.duration}
							<span class="mt-1 block h-0.5 w-24 overflow-hidden rounded-full bg-line">
								<span
									class="block h-full bg-primary"
									style:width="{pos < 0 ? 100 : (pos / t.duration) * 100}%"
								></span>
							</span>
						{/if}
					</span>
				</button>

				{#if variant === 'list'}
					<a
						href={t.albumId ? albumHref(t.kind, t.albumId) : undefined}
						class="truncate text-sm text-muted hover:text-fg hover:underline max-md:hidden"
					>
						{t.albumName ?? ''}
					</a>
				{/if}

				<div class="flex w-[7.5rem] items-center justify-end gap-1">
					<LikeButton
						id={t.id}
						class={[
							'max-sm:hidden',
							!liked.has(t.id) && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
						]}
					/>
					<span class="w-12 text-right text-sm text-muted tabular-nums">
						{formatTime(t.duration)}
					</span>
					<Menu items={items(t, i)} label="More for {t.title}" />
				</div>
			</div>
		{/each}
	</div>
</div>
