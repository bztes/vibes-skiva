<script lang="ts">
	import Logo from '#lib/components/app/Logo.svelte';
	let { children } = $props();
</script>

<div class="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-12">
	<div
		class="pointer-events-none absolute -top-1/3 left-1/2 aspect-square w-[60rem] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl"
	></div>
	<div class="relative w-full max-w-sm animate-slide-up">
		<div class="mb-8 flex justify-center"><Logo size="lg" /></div>
		<div class="rounded-2xl bg-surface p-7 shadow-2xl shadow-black/20">
			{@render children()}
		</div>
	</div>
</div>
