<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = Omit<HTMLInputAttributes, 'type'> & { label?: string; description?: string };

	let {
		checked = $bindable(false),
		label,
		description,
		class: className,
		...rest
	}: Props = $props();
</script>

<label class={['group flex cursor-pointer items-start justify-between gap-4', className]}>
	{#if label || description}
		<span class="grid gap-0.5">
			{#if label}<span class="text-sm font-medium">{label}</span>{/if}
			{#if description}<span class="text-xs text-muted">{description}</span>{/if}
		</span>
	{/if}
	<span class="relative mt-0.5 inline-flex shrink-0">
		<input type="checkbox" class="peer sr-only" bind:checked {...rest} />
		<span
			class="h-6 w-10 rounded-full bg-line transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring/50 peer-disabled:opacity-50"
		></span>
		<span
			class="absolute top-1 left-1 size-4 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-4"
		></span>
	</span>
</label>
