<script lang="ts">
	import { Moon, Sun } from '@lucide/svelte';
	import { theme } from '#lib/theme.svelte.js';
</script>

<button
	class="ctl"
	onclick={() => theme.toggle()}
	aria-label={theme.dark ? 'Switch to light theme' : 'Switch to dark theme'}
	title={theme.dark ? 'Light theme' : 'Dark theme'}
>
	{#if theme.dark}<Sun class="size-4.5" />{:else}<Moon class="size-4.5" />{/if}
</button>
