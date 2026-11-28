<script lang="ts">
	/** Range input styled as thin bar that grows on hover (seek bar, volume). */
	interface Props {
		value: number;
		max: number;
		step?: number;
		/** buffered part, same unit as value */
		buffered?: number;
		label: string;
		class?: string;
		disabled?: boolean;
		oninput?: (value: number) => void;
		onchange?: (value: number) => void;
	}

	let {
		value,
		max,
		step = 1,
		buffered = 0,
		label,
		class: className,
		disabled = false,
		oninput,
		onchange
	}: Props = $props();

	let dragging = $state<number | null>(null);
	const shown = $derived(dragging ?? value);
	const pct = $derived(max > 0 ? Math.min(100, (shown / max) * 100) : 0);
	const bufPct = $derived(max > 0 ? Math.min(100, (buffered / max) * 100) : 0);
</script>

<div class={['group relative flex h-4 items-center', className]}>
	<div
		class="relative h-1 w-full overflow-hidden rounded-full bg-line transition-[height] group-hover:h-1.5"
	>
		<div class="absolute inset-y-0 left-0 bg-muted/25" style:width="{bufPct}%"></div>
		<div
			class="absolute inset-y-0 left-0 rounded-full bg-fg transition-colors group-hover:bg-primary"
			style:width="{pct}%"
		></div>
	</div>
	<div
		class="pointer-events-none absolute size-3 -translate-x-1/2 rounded-full bg-fg opacity-0 shadow transition-opacity group-hover:opacity-100"
		style:left="{pct}%"
	></div>
	<input
		type="range"
		min="0"
		{max}
		{step}
		{disabled}
		value={shown}
		aria-label={label}
		class="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
		oninput={(e) => {
			dragging = Number(e.currentTarget.value);
			oninput?.(dragging);
		}}
		onchange={(e) => {
			const v = Number(e.currentTarget.value);
			dragging = null;
			onchange?.(v);
		}}
	/>
</div>
