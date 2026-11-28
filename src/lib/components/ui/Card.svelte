<script module lang="ts">
	import { tv } from 'tailwind-variants';

	export const card = tv({
		slots: {
			root: 'rounded-2xl bg-surface',
			header: 'flex flex-wrap items-center justify-between gap-3 px-5 pt-4',
			title: 'font-semibold',
			description: 'text-sm text-muted',
			body: 'p-5'
		},
		variants: {
			flush: { true: { body: 'p-0' } }
		}
	});
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title?: string;
		description?: string;
		actions?: Snippet;
		children?: Snippet;
		flush?: boolean;
		class?: string;
		bodyClass?: string;
	}

	let {
		title,
		description,
		actions,
		children,
		flush = false,
		class: className,
		bodyClass
	}: Props = $props();

	const styles = $derived(card({ flush }));
</script>

<section class={styles.root({ class: className })}>
	{#if title || actions}
		<header class={styles.header()}>
			<div class="min-w-0">
				{#if title}<h2 class={styles.title()}>{title}</h2>{/if}
				{#if description}<p class={styles.description()}>{description}</p>{/if}
			</div>
			{#if actions}<div class="flex items-center gap-2">{@render actions()}</div>{/if}
		</header>
	{/if}
	<div class={styles.body({ class: bodyClass })}>
		{@render children?.()}
	</div>
</section>
