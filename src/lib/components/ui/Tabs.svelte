<script module lang="ts">
	import { tv } from 'tailwind-variants';

	export const tabs = tv({
		slots: {
			root: 'flex scrollbar-none gap-2 overflow-x-auto',
			tab: 'shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors'
		},
		variants: {
			active: {
				true: { tab: 'bg-fg text-bg' },
				false: { tab: 'bg-raised text-fg hover:bg-line' }
			}
		}
	});
</script>

<script lang="ts">
	interface Tab {
		value: string;
		label: string;
		href?: string;
	}

	interface Props {
		tabs: Tab[];
		value: string;
		onchange?: (value: string) => void;
		class?: string;
	}

	let { tabs: items, value, onchange, class: className }: Props = $props();
</script>

<div class={tabs().root({ class: className })} role="tablist">
	{#each items as t (t.value)}
		{@const cls = tabs({ active: t.value === value }).tab()}
		{#if t.href}
			<a href={t.href} class={cls} role="tab" aria-selected={t.value === value}>{t.label}</a>
		{:else}
			<button
				class={cls}
				role="tab"
				aria-selected={t.value === value}
				onclick={() => onchange?.(t.value)}
			>
				{t.label}
			</button>
		{/if}
	{/each}
</div>
