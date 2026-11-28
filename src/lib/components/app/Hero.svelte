<script lang="ts">
	import type { Snippet } from 'svelte';
	import { coverUrl } from '#lib/format.js';
	import Cover from './Cover.svelte';

	interface Props {
		cover: string | null;
		kind?: 'music' | 'audiobook' | 'video' | 'playlist' | 'artist';
		label: string;
		title: string;
		meta?: Snippet;
		/** custom cover element (e.g. liked songs gradient) */
		art?: Snippet;
	}

	let { cover, kind = 'music', label, title, meta, art }: Props = $props();
	const bg = $derived(coverUrl(cover, 64));
</script>

<header class="relative overflow-hidden">
	{#if bg}
		<img
			src={bg}
			alt=""
			aria-hidden="true"
			class="absolute inset-0 size-full scale-125 object-cover opacity-50 blur-3xl saturate-150"
		/>
	{:else}
		<div class="absolute inset-0 bg-linear-to-b from-primary/25 to-transparent"></div>
	{/if}
	<div class="absolute inset-0 bg-linear-to-b from-transparent to-surface"></div>
	<div class="relative flex flex-col gap-6 px-6 pt-16 pb-6 sm:flex-row sm:items-end md:px-8">
		<div class="shrink-0 self-center sm:self-end">
			{#if art}
				{@render art()}
			{:else}
				<Cover
					hash={cover}
					{kind}
					size={512}
					class={[
						'size-48 shadow-2xl shadow-black/40 md:size-56',
						kind === 'artist' ? 'rounded-full' : 'rounded-lg'
					]}
				/>
			{/if}
		</div>
		<div class="min-w-0">
			<p class="text-sm font-semibold">{label}</p>
			<h1
				class={[
					'mt-1 font-black tracking-tight break-words',
					title.length > 40 ? 'text-3xl md:text-4xl' : 'text-4xl md:text-6xl'
				]}
			>
				{title}
			</h1>
			{#if meta}<div class="mt-3 flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
					{@render meta()}
				</div>{/if}
		</div>
	</div>
</header>
