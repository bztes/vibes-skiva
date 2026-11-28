<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		label?: string;
		hint?: string;
		issues?: { message: string }[];
		children: Snippet;
		class?: string;
		for?: string;
	}

	let { label, hint, issues, children, class: className, for: htmlFor }: Props = $props();
</script>

<div class={['grid content-start gap-1.5', className]}>
	{#if label}
		<label for={htmlFor} class="text-sm font-medium">{label}</label>
	{/if}
	{@render children()}
	{#each issues ?? [] as issue (issue.message)}
		<p class="text-xs text-danger">{issue.message}</p>
	{/each}
	{#if hint && !issues?.length}
		<p class="text-xs text-muted">{hint}</p>
	{/if}
</div>
