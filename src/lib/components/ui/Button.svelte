<script module lang="ts">
	import { tv, type VariantProps } from 'tailwind-variants';

	export const button = tv({
		base: [
			'inline-flex shrink-0 items-center justify-center gap-2 font-medium whitespace-nowrap select-none',
			'transition-[background-color,color,transform,opacity] duration-150 active:scale-[0.97]',
			'focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none',
			'disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0'
		],
		variants: {
			variant: {
				primary: 'bg-primary text-primary-foreground hover:bg-primary-hover',
				secondary: 'bg-raised text-fg hover:bg-line',
				outline: 'border border-line bg-transparent text-fg hover:bg-raised',
				ghost: 'text-muted hover:bg-raised hover:text-fg',
				danger: 'bg-danger text-danger-foreground hover:bg-danger-hover',
				'danger-ghost': 'text-danger hover:bg-danger/10',
				/** round play button */
				play: 'rounded-full bg-primary text-primary-foreground shadow-lg shadow-black/20 hover:scale-105 hover:bg-primary-hover'
			},
			size: {
				xs: 'h-7 rounded-md px-2 text-xs [&_svg]:size-3.5',
				sm: 'h-8 rounded-full px-3.5 text-sm',
				md: 'h-10 rounded-full px-5 text-sm',
				lg: 'h-12 rounded-full px-6 text-base',
				icon: 'size-10 rounded-full [&_svg]:size-5',
				'icon-sm': 'size-8 rounded-full',
				'icon-xs': 'size-7 rounded-full [&_svg]:size-3.5',
				'icon-lg': 'size-14 rounded-full [&_svg]:size-6'
			}
		},
		defaultVariants: { variant: 'secondary', size: 'md' }
	});
	export type ButtonVariants = VariantProps<typeof button>;
</script>

<script lang="ts">
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
	import { LoaderCircle } from '@lucide/svelte';

	type Props = ButtonVariants & {
		href?: string;
		loading?: boolean;
		class?: string;
	} & HTMLButtonAttributes &
		HTMLAnchorAttributes;

	let {
		variant,
		size,
		href,
		loading = false,
		class: className,
		children,
		disabled,
		type = 'button',
		...rest
	}: Props = $props();
</script>

{#if href}
	<a {href} class={button({ variant, size, class: className })} {...rest}>
		{@render children?.()}
	</a>
{:else}
	<button
		{type}
		class={button({ variant, size, class: className })}
		disabled={disabled || loading}
		{...rest}
	>
		{#if loading}
			<LoaderCircle class="animate-spin" />
		{/if}
		{@render children?.()}
	</button>
{/if}
