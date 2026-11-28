<script lang="ts">
	import { ArrowDown, ArrowUp, Trash2, X } from '@lucide/svelte';
	import { formatTime } from '#lib/format.js';
	import { player } from '#lib/player.svelte.js';
	import Cover from './Cover.svelte';
	import Equalizer from './Equalizer.svelte';

	let { onclose }: { onclose: () => void } = $props();

	const upcoming = $derived(
		player.queue.map((t, i) => ({ t, i })).filter(({ i }) => i > player.index)
	);
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />

<aside
	class="fixed top-2 right-2 bottom-24 z-30 flex w-[min(24rem,calc(100%-1rem))] animate-slide-up flex-col rounded-2xl border border-line bg-surface shadow-2xl max-md:top-0 max-md:right-0 max-md:bottom-0 max-md:w-full max-md:rounded-none"
	aria-label="Queue"
>
	<header class="flex items-center justify-between px-5 pt-4 pb-2">
		<h2 class="text-lg font-bold">Queue</h2>
		<div class="flex items-center gap-1">
			{#if upcoming.length}
				<button
					class="rounded-full px-3 py-1 text-xs font-semibold text-muted hover:bg-raised hover:text-fg"
					onclick={() => {
						player.queue.splice(player.index + 1);
					}}
				>
					Clear
				</button>
			{/if}
			<button class="ctl" onclick={onclose} aria-label="Close queue"><X class="size-5" /></button>
		</div>
	</header>

	<div class="min-h-0 flex-1 scrollbar-thin overflow-y-auto px-3 pb-4">
		{#if player.current}
			<p class="px-2 pt-2 pb-1 text-xs font-semibold tracking-wider text-muted uppercase">
				Now playing
			</p>
			<div class="flex items-center gap-3 rounded-lg p-2">
				<Cover
					hash={player.current.cover}
					kind={player.current.kind}
					size={64}
					class="size-10 shrink-0 rounded"
				/>
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm font-medium text-primary">{player.current.title}</p>
					<p class="truncate text-xs text-muted">{player.current.artistName ?? ''}</p>
				</div>
				<Equalizer playing={!player.paused} />
			</div>
		{/if}

		{#if upcoming.length}
			<p class="px-2 pt-4 pb-1 text-xs font-semibold tracking-wider text-muted uppercase">
				Next up
			</p>
			{#each upcoming as { t, i } (t.id + i)}
				<div class="group flex items-center gap-3 rounded-lg p-2 hover:bg-raised">
					<button
						class="flex min-w-0 flex-1 items-center gap-3 text-left"
						onclick={() => player.jump(i)}
					>
						<Cover hash={t.cover} kind={t.kind} size={64} class="size-10 shrink-0 rounded" />
						<span class="min-w-0">
							<span class="block truncate text-sm font-medium">{t.title}</span>
							<span class="block truncate text-xs text-muted">
								{t.artistName ?? ''} · {formatTime(t.duration)}
							</span>
						</span>
					</button>
					<div
						class="flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100"
					>
						<button
							class="ctl h-8! min-w-8!"
							onclick={() => player.move(i, i - 1)}
							disabled={i === player.index + 1}
							aria-label="Move up"
						>
							<ArrowUp class="size-4" />
						</button>
						<button
							class="ctl h-8! min-w-8!"
							onclick={() => player.move(i, i + 1)}
							disabled={i === player.queue.length - 1}
							aria-label="Move down"
						>
							<ArrowDown class="size-4" />
						</button>
						<button class="ctl h-8! min-w-8!" onclick={() => player.remove(i)} aria-label="Remove">
							<Trash2 class="size-4" />
						</button>
					</div>
				</div>
			{/each}
		{:else}
			<p class="px-2 py-8 text-center text-sm text-muted">Nothing queued after this.</p>
		{/if}
	</div>
</aside>
