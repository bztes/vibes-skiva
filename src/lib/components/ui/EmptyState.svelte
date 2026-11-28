<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	interface Props {
		icon?: Component;
		title: string;
		description?: string;
		children?: Snippet;
	}
	let { icon: Icon, title, description, children }: Props = $props();
</script>

<div class="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
	{#if Icon}
		<div class="grid size-14 place-items-center rounded-full bg-raised text-muted">
			<Icon class="size-6" />
		</div>
	{/if}
	<div>
		<p class="font-semibold">{title}</p>
		{#if description}<p class="mt-1 max-w-sm text-sm text-muted">{description}</p>{/if}
	</div>
	{#if children}<div class="mt-2 flex gap-2">{@render children()}</div>{/if}
</div>
