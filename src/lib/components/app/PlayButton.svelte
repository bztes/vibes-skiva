<script lang="ts">
	import { Pause, Play } from '@lucide/svelte';
	import Button from '#lib/components/ui/Button.svelte';

	interface Props {
		playing?: boolean;
		size?: 'icon' | 'icon-lg' | 'icon-sm';
		class?: string;
		onclick: (e: MouseEvent) => void;
		label?: string;
	}

	let { playing = false, size = 'icon-lg', class: className, onclick, label }: Props = $props();
</script>

<Button
	variant="play"
	{size}
	class={className}
	{onclick}
	aria-label={label ?? (playing ? 'Pause' : 'Play')}
>
	{#if playing}
		<Pause fill="currentColor" />
	{:else}
		<Play fill="currentColor" class="translate-x-px" />
	{/if}
</Button>
