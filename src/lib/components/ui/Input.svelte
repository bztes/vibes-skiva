<script module lang="ts">
	import { tv } from 'tailwind-variants';

	export const input = tv({
		base: [
			'w-full rounded-lg border border-line bg-surface px-3 text-sm text-fg placeholder:text-muted/70',
			'transition-colors focus:border-ring focus:ring-3 focus:ring-ring/20 focus:outline-none',
			'disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger'
		],
		variants: {
			size: { sm: 'h-8 text-xs', md: 'h-10', lg: 'h-12 text-base' },
			mono: { true: 'font-mono text-[13px]' }
		},
		defaultVariants: { size: 'md' }
	});
</script>

<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = Omit<HTMLInputAttributes, 'size'> & {
		size?: 'sm' | 'md' | 'lg';
		mono?: boolean;
		value?: unknown;
		ref?: HTMLInputElement;
	};

	let {
		class: className,
		size,
		mono,
		value = $bindable(),
		ref = $bindable(),
		...rest
	}: Props = $props();
</script>

<input
	bind:this={ref}
	class={input({ size, mono, class: className as string })}
	bind:value
	{...rest}
/>
