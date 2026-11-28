<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		href?: string;
		children: Snippet;
		/** video thumbnails are wider */
		wide?: boolean;
	}

	let { title, href, children, wide = false }: Props = $props();
</script>

<section class="grid gap-1">
	<div class="flex items-end justify-between px-2.5">
		<h2 class="text-xl font-bold tracking-tight">{title}</h2>
		{#if href}
			<a {href} class="text-sm font-semibold text-muted hover:text-fg hover:underline">Show all</a>
		{/if}
	</div>
	<div
		class={[
			'-mb-2 scrollbar-none grid grid-flow-col overflow-x-auto overscroll-x-contain pb-2',
			wide ? 'auto-cols-[15rem] sm:auto-cols-[17rem]' : 'auto-cols-[9.5rem] sm:auto-cols-[11rem]'
		]}
	>
		{@render children()}
	</div>
</section>
