<script module lang="ts">
	import { tv, type VariantProps } from 'tailwind-variants';

	export const alert = tv({
		slots: {
			root: 'flex flex-wrap items-start gap-3 rounded-xl border p-4 text-sm',
			icon: 'mt-0.5 size-4 shrink-0'
		},
		variants: {
			tone: {
				info: { root: 'border-line bg-surface', icon: 'text-muted' },
				warning: { root: 'border-warning/30 bg-warning/5', icon: 'text-warning' },
				danger: { root: 'border-danger/30 bg-danger/5', icon: 'text-danger' }
			}
		},
		defaultVariants: { tone: 'info' }
	});
	export type AlertVariants = VariantProps<typeof alert>;
</script>

<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import { Info, TriangleAlert } from '@lucide/svelte';

	type Props = AlertVariants & {
		icon?: Component;
		title?: string;
		children?: Snippet;
		actions?: Snippet;
		class?: string;
	};

	let { tone, icon, title, children, actions, class: className }: Props = $props();

	const styles = $derived(alert({ tone }));
	const Icon = $derived(icon ?? (tone === 'info' || !tone ? Info : TriangleAlert));
</script>

<div class={styles.root({ class: className })}>
	<Icon class={styles.icon()} />
	<div class="min-w-0 flex-1">
		{#if title}<p class="font-medium">{title}</p>{/if}
		{#if children}
			<div class={title && 'mt-0.5 text-muted'}>{@render children()}</div>
		{/if}
	</div>
	{#if actions}<div class="flex gap-2">{@render actions()}</div>{/if}
</div>
