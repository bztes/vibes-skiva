<script lang="ts">
	import { CircleCheck, CircleAlert, Info, X } from '@lucide/svelte';
	import { fly } from 'svelte/transition';
	import { flip } from 'svelte/animate';
	import { dismiss, toasts } from './toast.svelte';

	const icons = { success: CircleCheck, error: CircleAlert, info: Info };
	const colors = { success: 'text-primary', error: 'text-danger', info: 'text-muted' };
</script>

<div
	class="pointer-events-none fixed right-4 bottom-40 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 md:bottom-24"
>
	{#each toasts as t (t.id)}
		{@const Icon = icons[t.tone]}
		<div
			animate:flip={{ duration: 200 }}
			in:fly={{ y: 12, duration: 200 }}
			out:fly={{ x: 40, duration: 150 }}
			class="pointer-events-auto flex items-start gap-3 rounded-xl border border-line bg-surface/95 p-3.5 shadow-xl backdrop-blur"
		>
			<Icon class={['mt-0.5 size-4 shrink-0', colors[t.tone]]} />
			<div class="min-w-0 flex-1">
				<p class="text-sm font-medium">{t.title}</p>
				{#if t.description}
					<p class="mt-0.5 text-xs break-words whitespace-pre-wrap text-muted">{t.description}</p>
				{/if}
			</div>
			<button
				class="rounded p-0.5 text-muted hover:text-fg"
				onclick={() => dismiss(t.id)}
				aria-label="Dismiss"
			>
				<X class="size-3.5" />
			</button>
		</div>
	{/each}
</div>
