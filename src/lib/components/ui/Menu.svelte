<script module lang="ts">
	import type { Component } from 'svelte';

	export interface MenuItem {
		label: string;
		icon?: Component;
		onclick?: () => void;
		href?: string;
		danger?: boolean;
		hidden?: boolean;
	}
</script>

<script lang="ts">
	import { EllipsisVertical } from '@lucide/svelte';
	import { tick } from 'svelte';

	interface Props {
		items: (MenuItem | 'separator')[];
		label?: string;
		class?: string;
		/** button styling */
		triggerClass?: string;
	}

	let { items, label = 'More', class: className, triggerClass }: Props = $props();

	let open = $state(false);
	let trigger: HTMLButtonElement;
	let menu = $state<HTMLDivElement>();
	let pos = $state({ top: 0, left: 0 });

	async function toggle(e: MouseEvent) {
		e.stopPropagation();
		open = !open;
		if (!open) return;
		await tick();
		const r = trigger.getBoundingClientRect();
		const m = menu!.getBoundingClientRect();
		pos = {
			top: r.bottom + m.height + 8 > innerHeight ? Math.max(8, r.top - m.height - 4) : r.bottom + 4,
			left: Math.max(8, Math.min(r.right - m.width, innerWidth - m.width - 8))
		};
		menu?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
	}

	const visible = $derived(items.filter((i) => i === 'separator' || !i.hidden));
</script>

<svelte:window
	onclick={() => (open = false)}
	onkeydown={(e) => e.key === 'Escape' && (open = false)}
	onresize={() => (open = false)}
/>

<div class={['relative', className]}>
	<button
		bind:this={trigger}
		class={[
			'grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-raised hover:text-fg',
			triggerClass
		]}
		aria-label={label}
		aria-haspopup="menu"
		aria-expanded={open}
		onclick={toggle}
	>
		<EllipsisVertical class="size-4" />
	</button>
	{#if open}
		<div
			bind:this={menu}
			role="menu"
			tabindex="-1"
			class="fixed z-50 min-w-48 animate-fade-in rounded-xl border border-line bg-surface p-1 shadow-2xl"
			style:top="{pos.top}px"
			style:left="{pos.left}px"
		>
			{#each visible as entry, i (i)}
				{#if entry === 'separator'}
					<div class="my-1 h-px bg-line"></div>
				{:else}
					{@const cls = [
						'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm outline-none hover:bg-raised focus-visible:bg-raised [&_svg]:size-4',
						entry.danger ? 'text-danger' : 'text-fg'
					]}
					{#if entry.href}
						<a role="menuitem" href={entry.href} class={cls} onclick={() => (open = false)}>
							{#if entry.icon}<entry.icon />{/if}{entry.label}
						</a>
					{:else}
						<button
							role="menuitem"
							class={cls}
							onclick={() => {
								open = false;
								entry.onclick?.();
							}}
						>
							{#if entry.icon}<entry.icon />{/if}{entry.label}
						</button>
					{/if}
				{/if}
			{/each}
		</div>
	{/if}
</div>
