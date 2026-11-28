<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children, wide = false }: { children: Snippet; wide?: boolean } = $props();
</script>

<div
	class={[
		'grid',
		wide
			? 'grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] max-sm:grid-cols-1'
			: 'grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] max-sm:grid-cols-2'
	]}
>
	{@render children()}
</div>
