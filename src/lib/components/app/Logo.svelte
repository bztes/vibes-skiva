<script lang="ts">
	let { size = 'md' }: { size?: 'md' | 'lg' } = $props();
</script>

<span
	class={[
		'inline-flex items-center gap-2 font-semibold tracking-tight',
		size === 'lg' ? 'text-2xl' : 'text-lg'
	]}
>
	<span
		class={[
			'grid place-items-center rounded-full bg-primary text-primary-foreground',
			size === 'lg' ? 'size-10' : 'size-7'
		]}
	>
		<svg
			viewBox="0 0 24 24"
			class={size === 'lg' ? 'size-5' : 'size-4'}
			fill="currentColor"
			aria-hidden="true"
		>
			<rect x="4" y="9" width="2.6" height="6" rx="1.3" />
			<rect x="8.5" y="5" width="2.6" height="14" rx="1.3" />
			<rect x="13" y="7.5" width="2.6" height="9" rx="1.3" />
			<rect x="17.4" y="10" width="2.6" height="4" rx="1.3" />
		</svg>
	</span>
	stream
</span>
