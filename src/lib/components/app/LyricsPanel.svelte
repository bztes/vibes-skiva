<script lang="ts">
	import { MicVocal, X } from '@lucide/svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Loading from '#lib/components/ui/Loading.svelte';
	import { activeLine, hasLyrics, plainLyrics } from '#lib/lyrics.js';
	import { player } from '#lib/player.svelte.js';
	import { getLyrics } from '#lib/remote/library.remote.js';

	let { onclose }: { onclose: () => void } = $props();

	/** lines light up a bit early, singers start before the timestamp */
	const LEAD = 0.25;
	/** no auto scrolling for this long after the user scrolled */
	const HANDS_OFF = 4000;

	const t = $derived(player.current);
	const request = $derived(t && hasLyrics(t.kind) ? getLyrics(t.id) : null);
	const lyrics = $derived(request?.current);
	const active = $derived(lyrics?.synced ? activeLine(lyrics.lines, player.time + LEAD) : -1);

	let scroller = $state<HTMLElement>();
	let touchedAt = 0;
	const touched = () => (touchedAt = Date.now());

	/** scrolling by hand pauses the auto scroll */
	function userScroll(el: HTMLElement) {
		const events = ['wheel', 'touchmove', 'pointerdown'] as const;
		for (const e of events) el.addEventListener(e, touched, { passive: true });
		return () => {
			for (const e of events) el.removeEventListener(e, touched);
		};
	}

	$effect(() => {
		if (active < 0 || !scroller || Date.now() - touchedAt < HANDS_OFF) return;
		const el = scroller.querySelector<HTMLElement>(`[data-line="${active}"]`);
		el?.scrollIntoView({
			block: 'center',
			behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
		});
	});

	function seek(time: number | null) {
		if (time === null) return;
		touchedAt = 0;
		player.seek(time);
	}
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />

<aside
	class="fixed top-2 right-2 bottom-24 z-30 flex w-[min(28rem,calc(100%-1rem))] animate-slide-up flex-col rounded-2xl border border-line bg-surface shadow-2xl max-md:top-0 max-md:right-0 max-md:bottom-0 max-md:w-full max-md:rounded-none"
	aria-label="Lyrics"
>
	<header class="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
		<div class="min-w-0">
			<h2 class="text-lg font-bold">Lyrics</h2>
			{#if t}
				<p class="truncate text-xs text-muted">
					{t.title}{t.artistName ? ` · ${t.artistName}` : ''}
				</p>
			{/if}
		</div>
		<button class="ctl" onclick={onclose} aria-label="Close lyrics"><X class="size-5" /></button>
	</header>

	<div
		bind:this={scroller}
		class="min-h-0 flex-1 scrollbar-thin overflow-y-auto px-5 pb-6"
		{@attach userScroll}
	>
		{#if !t}
			<EmptyState icon={MicVocal} title="Nothing playing" />
		{:else if request?.error}
			<EmptyState icon={MicVocal} title="Could not load lyrics" />
		{:else if lyrics === undefined}
			<Loading />
		{:else if lyrics === null}
			<EmptyState
				icon={MicVocal}
				title="No lyrics"
				description="None in the file and none found online."
			/>
		{:else if lyrics.synced}
			<!-- empty space so the first and last lines can scroll to the center -->
			<div class="grid gap-1 py-[30vh] max-md:py-[40vh]">
				{#each lyrics.lines as line, i (i)}
					<button
						data-line={i}
						class={[
							'rounded-lg px-2 py-1.5 text-left text-xl leading-snug font-bold transition-[color,opacity] duration-300 hover:bg-raised max-md:text-2xl',
							i === active ? 'text-fg' : i < active ? 'text-muted opacity-60' : 'text-muted'
						]}
						aria-current={i === active ? 'true' : undefined}
						onclick={() => seek(line.time)}
					>
						{line.text || '♪'}
					</button>
				{/each}
			</div>
		{:else}
			<p class="py-4 text-lg leading-relaxed font-semibold whitespace-pre-line">
				{plainLyrics(lyrics.lines)}
			</p>
		{/if}
	</div>

	{#if lyrics?.source === 'online'}
		<p class="border-t border-line px-5 py-2 text-[11px] text-muted">Lyrics from LRCLIB</p>
	{/if}
</aside>
