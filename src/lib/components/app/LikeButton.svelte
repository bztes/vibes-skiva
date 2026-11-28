<script lang="ts">
	import { Heart } from '@lucide/svelte';
	import type { ClassValue } from 'svelte/elements';
	import { liked, toggleLike } from './likes.svelte';

	let { id, class: className }: { id: string; class?: ClassValue } = $props();
	const on = $derived(liked.has(id));
</script>

<button
	class={[
		'grid size-8 place-items-center rounded-full transition-[color,transform] hover:scale-110',
		on ? 'text-primary' : 'text-muted hover:text-fg',
		className
	]}
	aria-label={on ? 'Remove from liked' : 'Like'}
	aria-pressed={on}
	onclick={(e) => {
		e.stopPropagation();
		void toggleLike(id);
	}}
>
	<Heart class="size-4" fill={on ? 'currentColor' : 'none'} />
</button>
