<script lang="ts">
	let { playing = true, class: className }: { playing?: boolean; class?: string } = $props();
</script>

<span
	class={['inline-flex h-3.5 items-end gap-[2px] text-primary', className]}
	aria-label="Now playing"
>
	{#each [0, 300, 150] as delay (delay)}
		<span
			class={[
				'h-full w-[3px] origin-bottom rounded-full bg-current',
				playing ? 'animate-eq' : 'scale-y-50'
			]}
			style:animation-delay="{delay}ms"
		></span>
	{/each}
</span>
