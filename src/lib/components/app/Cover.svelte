<script lang="ts">
	import { BookAudio, Clapperboard, Disc3, ListMusic, UserRound } from '@lucide/svelte';
	import type { ClassValue } from 'svelte/elements';
	import { coverUrl } from '#lib/format.js';

	interface Props {
		hash: string | null | undefined;
		kind?: 'music' | 'audiobook' | 'video' | 'playlist' | 'artist';
		/** requested px size */
		size?: number;
		alt?: string;
		class?: ClassValue;
	}

	let { hash, kind = 'music', size = 300, alt = '', class: className }: Props = $props();

	/** the src that failed to load; a new src gets a fresh attempt */
	let failedSrc = $state<string | null>(null);
	const src = $derived(coverUrl(hash, size));
	const icons = {
		music: Disc3,
		audiobook: BookAudio,
		video: Clapperboard,
		playlist: ListMusic,
		artist: UserRound
	};
	const Icon = $derived(icons[kind]);
	const failed = $derived(failedSrc !== null && failedSrc === src);
</script>

<div class={['relative overflow-hidden bg-raised', className]}>
	{#if src && !failed}
		<img
			{src}
			{alt}
			loading="lazy"
			decoding="async"
			class="absolute inset-0 size-full object-cover"
			onerror={() => (failedSrc = src)}
		/>
	{:else}
		<div
			class="absolute inset-0 grid place-items-center bg-linear-to-br from-raised to-line text-muted/60"
		>
			<Icon class="size-1/3 max-h-12 max-w-12" strokeWidth={1.5} />
		</div>
	{/if}
</div>
