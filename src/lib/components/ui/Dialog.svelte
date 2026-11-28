<script lang="ts">
	import type { Snippet } from 'svelte';
	import { X } from '@lucide/svelte';

	interface Props {
		open: boolean;
		title?: string;
		description?: string;
		children?: Snippet;
		footer?: Snippet;
		size?: 'sm' | 'md' | 'lg' | 'xl';
		onclose?: () => void;
	}

	let {
		open = $bindable(),
		title,
		description,
		children,
		footer,
		size = 'md',
		onclose
	}: Props = $props();

	let dialog: HTMLDialogElement;

	$effect(() => {
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	});

	const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };
</script>

<dialog
	bind:this={dialog}
	class={[
		'm-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface p-0 text-fg shadow-2xl open:flex open:animate-slide-up',
		widths[size]
	]}
	onclose={() => {
		open = false;
		onclose?.();
	}}
	onclick={(e) => {
		if (e.target === dialog) dialog.close();
	}}
>
	{#if open}
		<header class="flex items-start justify-between gap-4 px-6 pt-5">
			<div>
				{#if title}<h2 class="text-lg font-semibold">{title}</h2>{/if}
				{#if description}<p class="mt-1 text-sm text-muted">{description}</p>{/if}
			</div>
			<button
				class="-mr-2 rounded-full p-1.5 text-muted hover:bg-raised hover:text-fg"
				onclick={() => dialog.close()}
				aria-label="Close"
			>
				<X class="size-4" />
			</button>
		</header>
		<div class="overflow-y-auto overscroll-contain px-6 py-5">{@render children?.()}</div>
		{#if footer}
			<footer class="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-3">
				{@render footer()}
			</footer>
		{/if}
	{/if}
</dialog>
