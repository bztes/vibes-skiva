<script lang="ts">
	import {
		ChevronDown,
		ListMusic,
		MicVocal,
		Moon,
		Pause,
		Play,
		Repeat,
		Repeat1,
		RotateCcw,
		RotateCw,
		Shuffle,
		SkipBack,
		SkipForward,
		Volume1,
		Volume2,
		VolumeX
	} from '@lucide/svelte';
	import { onMount } from 'svelte';
	import Slider from '#lib/components/ui/Slider.svelte';
	import { toast } from '#lib/components/ui/toast.svelte.js';
	import { albumHref, coverUrl, formatTime } from '#lib/format.js';
	import { hasLyrics } from '#lib/lyrics.js';
	import { player } from '#lib/player.svelte.js';
	import Cover from './Cover.svelte';
	import LikeButton from './LikeButton.svelte';
	import LyricsPanel from './LyricsPanel.svelte';
	import QueuePanel from './QueuePanel.svelte';

	let audio: HTMLAudioElement;
	let expanded = $state(false);
	let sleepMenu = $state(false);

	const t = $derived(player.current);
	const isBook = $derived(player.isBook);
	const chapter = $derived(player.chapter);
	const albumLink = $derived(t?.albumId ? albumHref(t.kind, t.albumId) : null);
	const artistLink = $derived(
		t?.artistId && t.kind === 'music' && !chapter ? `/music/artist/${t.artistId}` : null
	);
	const VolumeIcon = $derived(
		player.muted || player.volume === 0 ? VolumeX : player.volume < 0.5 ? Volume1 : Volume2
	);
	const RepeatIcon = $derived(player.repeat === 'one' ? Repeat1 : Repeat);
	const panels = $derived(
		[
			{ id: 'lyrics', icon: MicVocal, label: 'Lyrics' } as const,
			{ id: 'queue', icon: ListMusic, label: 'Queue' } as const
		].filter((p) => p.id !== 'lyrics' || (t && hasLyrics(t.kind)))
	);

	onMount(() => {
		player.restore();
		player.attach(audio);
		const save = () => player.save();
		const interval = setInterval(save, 5000);
		addEventListener('pagehide', save);
		return () => {
			clearInterval(interval);
			removeEventListener('pagehide', save);
		};
	});

	// lock screen / headset controls
	$effect(() => {
		if (!('mediaSession' in navigator) || !t) return;
		const art = coverUrl(t.cover, 512);
		navigator.mediaSession.metadata = new MediaMetadata({
			title: chapter?.title ?? t.title,
			artist: t.artistName ?? '',
			album: t.albumName ?? '',
			artwork: art ? [{ src: art, sizes: '512x512', type: 'image/jpeg' }] : []
		});
	});
	onMount(() => {
		if (!('mediaSession' in navigator)) return;
		const ms = navigator.mediaSession;
		const set = (a: MediaSessionAction, h: MediaSessionActionHandler) => {
			try {
				ms.setActionHandler(a, h);
			} catch {
				/* unsupported action */
			}
		};
		set('play', () => player.toggle());
		set('pause', () => player.pause());
		set('previoustrack', () => player.prev());
		set('nexttrack', () => player.next());
		set('seekbackward', (d) => player.skip(-(d.seekOffset ?? 15)));
		set('seekforward', (d) => player.skip(d.seekOffset ?? 30));
		set('seekto', (d) => d.seekTime !== undefined && player.seek(d.seekTime));
	});

	function onkeydown(e: KeyboardEvent) {
		const target = e.target as HTMLElement;
		if (target.closest('input, textarea, select, [contenteditable], video')) return;
		if (e.code === 'Space' && player.current) {
			e.preventDefault();
			player.toggle();
		} else if (e.altKey && e.key === 'ArrowRight') player.next();
		else if (e.altKey && e.key === 'ArrowLeft') player.prev();
	}

	function setSleep(minutes: number | 'end' | null) {
		player.sleepAt = typeof minutes === 'number' ? Date.now() + minutes * 60_000 : minutes;
		sleepMenu = false;
		if (minutes)
			toast.info(minutes === 'end' ? 'Stops after this file' : `Stops in ${minutes} min`);
	}

	const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
	function cycleRate() {
		const i = RATES.indexOf(player.rate);
		player.setRate(RATES[(i + 1) % RATES.length]);
	}
</script>

<svelte:window {onkeydown} />

<audio
	bind:this={audio}
	preload="auto"
	ontimeupdate={() => player.ontimeupdate()}
	onended={() => player.onended()}
	onplay={() => player.onplaystate(false)}
	onpause={() => player.onplaystate(true)}
	onerror={() => {
		if (!audio.getAttribute('src')) return;
		player.onplaystate(true);
		toast.error('Playback failed', player.current?.title);
	}}
></audio>

{#snippet controls(big = false)}
	<div class={['flex items-center justify-center', big ? 'gap-6' : 'gap-4']}>
		{#if isBook}
			<button class="ctl" onclick={() => player.skip(-15)} aria-label="Back 15 seconds">
				<RotateCcw class={big ? 'size-6' : 'size-4.5'} />
			</button>
		{:else}
			<button
				class={['ctl', player.shuffle && 'text-primary!']}
				onclick={() => player.toggleShuffle()}
				aria-label="Shuffle"
				aria-pressed={player.shuffle}
			>
				<Shuffle class={big ? 'size-6' : 'size-4.5'} />
			</button>
		{/if}
		<button class="ctl" onclick={() => player.prev()} aria-label="Previous">
			<SkipBack class={big ? 'size-7' : 'size-5'} fill="currentColor" />
		</button>
		<button
			class={[
				'grid place-items-center rounded-full bg-fg text-bg transition-transform hover:scale-105 active:scale-95',
				big ? 'size-16' : 'size-9'
			]}
			onclick={() => player.toggle()}
			aria-label={player.paused ? 'Play' : 'Pause'}
		>
			{#if player.paused}
				<Play class={['translate-x-px', big ? 'size-7' : 'size-4.5']} fill="currentColor" />
			{:else}
				<Pause class={big ? 'size-7' : 'size-4.5'} fill="currentColor" />
			{/if}
		</button>
		<button class="ctl" onclick={() => player.next()} aria-label="Next">
			<SkipForward class={big ? 'size-7' : 'size-5'} fill="currentColor" />
		</button>
		{#if isBook}
			<button class="ctl" onclick={() => player.skip(30)} aria-label="Forward 30 seconds">
				<RotateCw class={big ? 'size-6' : 'size-4.5'} />
			</button>
		{:else}
			<button
				class={['ctl', player.repeat !== 'off' && 'text-primary!']}
				onclick={() => player.cycleRepeat()}
				aria-label="Repeat: {player.repeat}"
			>
				<RepeatIcon class={big ? 'size-6' : 'size-4.5'} />
			</button>
		{/if}
	</div>
{/snippet}

{#snippet seekbar()}
	<div class="flex w-full items-center gap-2 text-[11px] text-muted tabular-nums">
		<span class="w-10 text-right">{formatTime(player.time)}</span>
		<Slider
			class="flex-1"
			label="Seek"
			value={player.time}
			max={player.duration || 1}
			buffered={player.buffered}
			onchange={(v) => player.seek(v)}
		/>
		<span class="w-10">{formatTime(player.duration)}</span>
	</div>
{/snippet}

<!-- on the phone the full screen player closes for the panel -->
{#snippet panelButtons(phone = false)}
	{#each panels as p (p.id)}
		<button
			class={['ctl', !phone && player.panel === p.id && 'text-primary!']}
			onclick={() => {
				if (!phone) return player.togglePanel(p.id);
				expanded = false;
				player.panel = p.id;
			}}
			aria-label={p.label}
			aria-pressed={phone ? undefined : player.panel === p.id}
		>
			<p.icon class={phone ? 'size-5' : 'size-4.5'} />
		</button>
	{/each}
{/snippet}

{#snippet bookExtras()}
	{#if isBook}
		<button
			class="ctl min-w-10 text-xs font-semibold tabular-nums"
			onclick={cycleRate}
			aria-label="Playback speed"
		>
			{player.rate}×
		</button>
		<div class="relative">
			<button
				class={['ctl', player.sleepAt && 'text-primary!']}
				onclick={() => (sleepMenu = !sleepMenu)}
				aria-label="Sleep timer"
			>
				<Moon class="size-4.5" />
			</button>
			{#if sleepMenu}
				<div
					class="absolute right-0 bottom-10 z-50 grid w-40 animate-fade-in rounded-xl border border-line bg-surface p-1 shadow-2xl"
				>
					{#each [15, 30, 45, 60] as m (m)}
						<button
							class="rounded-lg px-3 py-2 text-left text-sm hover:bg-raised"
							onclick={() => setSleep(m)}
						>
							{m} minutes
						</button>
					{/each}
					<button
						class="rounded-lg px-3 py-2 text-left text-sm hover:bg-raised"
						onclick={() => setSleep('end')}
					>
						End of file
					</button>
					{#if player.sleepAt}
						<button
							class="rounded-lg px-3 py-2 text-left text-sm text-danger hover:bg-raised"
							onclick={() => setSleep(null)}
						>
							Turn off
						</button>
					{/if}
				</div>
			{/if}
		</div>
	{/if}
{/snippet}

{#if t}
	<!-- desktop / tablet -->
	<div
		class="grid h-20 grid-cols-[1fr_auto] items-center gap-4 px-3 max-md:hidden md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)]"
	>
		<div class="flex min-w-0 items-center gap-3">
			<a href={albumLink} class="shrink-0">
				<Cover hash={t.cover} kind={t.kind} size={128} class="size-14 rounded-md" />
			</a>
			<div class="min-w-0">
				<a href={albumLink} class="block truncate text-sm font-medium hover:underline">{t.title}</a>
				<p class="truncate text-xs text-muted">
					{#if artistLink}
						<a href={artistLink} class="hover:text-fg hover:underline">{t.artistName}</a>
					{:else}
						{chapter?.title ?? t.artistName ?? t.albumName ?? ''}
					{/if}
				</p>
			</div>
			<LikeButton id={t.id} class="shrink-0" />
		</div>

		<div class="grid justify-items-center gap-1">
			{@render controls()}
			<div class="w-full max-w-xl">{@render seekbar()}</div>
		</div>

		<div class="flex items-center justify-end gap-1">
			{@render bookExtras()}
			{@render panelButtons()}
			<button class="ctl" onclick={() => player.toggleMute()} aria-label="Mute">
				<VolumeIcon class="size-4.5" />
			</button>
			<Slider
				class="w-24"
				label="Volume"
				value={player.muted ? 0 : player.volume}
				max={1}
				step={0.01}
				oninput={(v) => player.setVolume(v)}
			/>
		</div>
	</div>

	<!-- phone: compact bar -->
	<div class="relative md:hidden">
		<div class="flex items-center gap-3 px-3 py-2">
			<button
				class="flex min-w-0 flex-1 items-center gap-3 text-left"
				onclick={() => (expanded = true)}
			>
				<Cover hash={t.cover} kind={t.kind} size={64} class="size-11 shrink-0 rounded-md" />
				<span class="min-w-0">
					<span class="block truncate text-sm font-medium">{t.title}</span>
					<span class="block truncate text-xs text-muted">
						{chapter?.title ?? t.artistName ?? ''}
					</span>
				</span>
			</button>
			<LikeButton id={t.id} />
			<button
				class="ctl text-fg!"
				onclick={() => player.toggle()}
				aria-label={player.paused ? 'Play' : 'Pause'}
			>
				{#if player.paused}<Play class="size-6" fill="currentColor" />{:else}<Pause
						class="size-6"
						fill="currentColor"
					/>{/if}
			</button>
		</div>
		<div class="absolute inset-x-3 bottom-0 h-0.5 overflow-hidden rounded-full bg-line">
			<div
				class="h-full bg-fg"
				style:width="{player.duration ? (player.time / player.duration) * 100 : 0}%"
			></div>
		</div>
	</div>

	<!-- phone: full screen player -->
	{#if expanded}
		<div
			class="fixed inset-0 z-40 flex animate-slide-up flex-col bg-linear-to-b from-raised to-bg px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] md:hidden"
		>
			<div class="flex items-center justify-between">
				<button class="ctl" onclick={() => (expanded = false)} aria-label="Close player">
					<ChevronDown class="size-6" />
				</button>
				<p class="truncate px-4 text-xs font-semibold tracking-wider text-muted uppercase">
					{t.albumName ?? ''}
				</p>
				<div class="flex">{@render panelButtons(true)}</div>
			</div>
			<div class="grid flex-1 place-items-center py-6">
				<Cover
					hash={t.cover}
					kind={t.kind}
					size={800}
					class="aspect-square w-full max-w-sm rounded-xl shadow-2xl shadow-black/40"
				/>
			</div>
			<div class="flex items-center gap-3">
				<div class="min-w-0 flex-1">
					<p class="truncate text-xl font-bold">{t.title}</p>
					<p class="truncate text-muted">
						{#if artistLink}
							<a href={artistLink} class="hover:underline" onclick={() => (expanded = false)}>
								{t.artistName}
							</a>
						{:else}
							{chapter?.title ?? t.artistName ?? ''}
						{/if}
					</p>
				</div>
				<LikeButton id={t.id} />
			</div>
			<div class="mt-4">{@render seekbar()}</div>
			<div class="mt-4">{@render controls(true)}</div>
			{#if isBook}
				<div class="mt-4 flex justify-center gap-2">{@render bookExtras()}</div>
			{/if}
		</div>
	{/if}
{/if}

{#if player.panel === 'queue'}
	<QueuePanel onclose={() => (player.panel = null)} />
{:else if player.panel === 'lyrics'}
	<LyricsPanel onclose={() => (player.panel = null)} />
{/if}

<style>
	:global(.ctl) {
		display: grid;
		place-items: center;
		height: 2.25rem;
		min-width: 2.25rem;
		border-radius: 9999px;
		color: var(--color-muted);
		transition: color 150ms;
	}
	:global(.ctl:hover) {
		color: var(--color-fg);
	}
</style>
