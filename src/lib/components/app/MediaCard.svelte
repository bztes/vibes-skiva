<script lang="ts">
	import Cover from './Cover.svelte';
	import PlayButton from './PlayButton.svelte';

	interface Props {
		href: string;
		cover: string | null;
		title: string;
		subtitle?: string;
		kind?: 'music' | 'audiobook' | 'video' | 'playlist' | 'artist';
		/** 0..1, shows a progress bar (audiobooks, videos) */
		progress?: number | null;
		onplay?: () => void;
		playing?: boolean;
	}

	let {
		href,
		cover,
		title,
		subtitle,
		kind = 'music',
		progress,
		onplay,
		playing = false
	}: Props = $props();

	const shape = $derived(
		kind === 'video'
			? 'aspect-video rounded-lg'
			: kind === 'artist'
				? 'aspect-square rounded-full'
				: 'aspect-square rounded-lg'
	);
</script>

<a {href} class="group relative block rounded-xl p-2.5 transition-colors hover:bg-raised/70">
	<div class="relative">
		<Cover
			hash={cover}
			{kind}
			size={kind === 'video' ? 512 : 300}
			class={['shadow-lg shadow-black/20', shape]}
		/>
		{#if progress != null && progress > 0}
			<div class="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-black/50">
				<div class="h-full bg-primary" style:width="{Math.min(100, progress * 100)}%"></div>
			</div>
		{/if}
		{#if onplay}
			<div
				class={[
					'absolute right-2 bottom-2 transition-all duration-200',
					playing
						? 'opacity-100'
						: 'translate-y-2 opacity-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100'
				]}
			>
				<PlayButton
					size="icon"
					{playing}
					onclick={(e) => {
						e.preventDefault();
						e.stopPropagation();
						onplay();
					}}
				/>
			</div>
		{/if}
	</div>
	<p class={['mt-2.5 truncate text-sm font-semibold', kind === 'artist' && 'text-center']}>
		{title}
	</p>
	{#if subtitle}
		<p class={['mt-0.5 truncate text-sm text-muted', kind === 'artist' && 'text-center']}>
			{subtitle}
		</p>
	{/if}
</a>
