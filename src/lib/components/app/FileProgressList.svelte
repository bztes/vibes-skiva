<script module lang="ts">
	export interface FileRow {
		key: string;
		/** relative path, the folder part is shown below the name */
		path: string;
		status: 'queued' | 'active' | 'done' | 'duplicate' | 'failed';
		size?: number;
		/** 0..1, shown as a bar while active */
		progress?: number;
		/** failed: the error; duplicate: what it duplicates; active: what happens */
		message?: string;
	}

	/** queued or in progress */
	export const isOpen = (status: FileRow['status']) => status === 'queued' || status === 'active';
</script>

<script lang="ts">
	import { CircleAlert, CircleCheck, Clock, Copy, LoaderCircle, X } from '@lucide/svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { formatBytes, plural } from '#lib/format.js';

	interface Props {
		rows: FileRow[];
		/** "Uploading" → "Uploading 3 of 10" */
		verb: string;
		/** "uploaded" → "8 of 10 uploaded" */
		doneVerb: string;
		oncancel?: () => void;
		onclear?: () => void;
		/** removes a row that is not in progress (a queued one is skipped) */
		onremove?: (key: string) => void;
	}
	let { rows, verb, doneVerb, oncancel, onclear, onremove }: Props = $props();

	const count = (status: FileRow['status']) => rows.filter((r) => r.status === status).length;
	const running = $derived(rows.some((r) => isOpen(r.status)));
	const done = $derived(count('done'));
	const failed = $derived(count('failed'));
	const duplicates = $derived(count('duplicate'));
	const finished = $derived(done + failed + duplicates);
	const totalBytes = $derived(rows.reduce((n, r) => n + (r.size ?? 0), 0));
	const doneBytes = $derived(
		rows.reduce((n, r) => n + (r.size ?? 0) * (isOpen(r.status) ? (r.progress ?? 0) : 1), 0)
	);

	const order = { active: 0, failed: 1, queued: 2, duplicate: 3, done: 3 } as const;
	/** Active and failed on top, then the queue, then finished ones (newest first). */
	const sorted = $derived(
		rows
			.map((r, i) => ({ r, i }))
			.sort((a, b) => {
				const finished = order[a.r.status] === 3;
				return order[a.r.status] - order[b.r.status] || (finished ? b.i - a.i : a.i - b.i);
			})
			.map(({ r }) => r)
	);
</script>

<div class="grid grid-cols-1 overflow-hidden rounded-xl border border-line bg-raised/40">
	<div class="grid grid-cols-1 gap-2 px-4 pt-4 pb-3">
		<div class="flex items-center gap-3 text-sm">
			{#if running}
				<LoaderCircle class="size-4 shrink-0 animate-spin text-primary" />
			{:else if failed}
				<CircleAlert class="size-4 shrink-0 text-danger" />
			{:else}
				<CircleCheck class="size-4 shrink-0 text-primary" />
			{/if}
			<span class="min-w-0 flex-1 truncate font-medium">
				{running
					? `${verb} ${Math.min(finished + 1, rows.length)} of ${rows.length}`
					: `${done} of ${rows.length} ${doneVerb}`}
				{#if duplicates}<span class="text-muted"> · {plural(duplicates, 'duplicate')}</span>{/if}
				{#if failed}<span class="text-danger"> · {failed} failed</span>{/if}
			</span>
			<span class="shrink-0 text-xs text-muted tabular-nums">
				{formatBytes(doneBytes)} / {formatBytes(totalBytes)}
			</span>
			{#if running && oncancel}
				<Button size="xs" variant="ghost" class="shrink-0" onclick={oncancel}>Cancel</Button>
			{:else if !running && onclear}
				<Button size="xs" variant="ghost" class="shrink-0" onclick={onclear}>Clear</Button>
			{/if}
		</div>
		<div class="h-1.5 overflow-hidden rounded-full bg-line">
			<div
				class={['h-full transition-[width]', failed && !running ? 'bg-danger' : 'bg-primary']}
				style:width="{totalBytes ? (doneBytes / totalBytes) * 100 : 0}%"
			></div>
		</div>
	</div>
	<div class="grid max-h-72 grid-cols-1 overflow-y-auto border-t border-line px-2 py-2">
		{#each sorted as r (r.key)}
			{@const slash = r.path.lastIndexOf('/')}
			<div class="flex items-start gap-3 rounded-lg px-3 py-2 text-sm hover:bg-raised">
				{#if r.status === 'done'}
					<CircleCheck class="mt-0.5 size-4 shrink-0 text-primary" />
				{:else if r.status === 'duplicate'}
					<Copy class="mt-0.5 size-4 shrink-0 text-warning" />
				{:else if r.status === 'failed'}
					<CircleAlert class="mt-0.5 size-4 shrink-0 text-danger" />
				{:else if r.status === 'active'}
					<LoaderCircle class="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
				{:else}
					<Clock class="mt-0.5 size-4 shrink-0 text-muted/60" />
				{/if}
				<div class="min-w-0 flex-1">
					<p class={['truncate font-medium', r.status === 'queued' && 'text-muted']} title={r.path}>
						{r.path.slice(slash + 1)}
					</p>
					{#if r.message && r.status !== 'done'}
						<p
							class={['truncate text-xs', r.status === 'failed' ? 'text-danger' : 'text-muted']}
							title={r.message}
						>
							{r.message}
						</p>
					{:else if slash > 0}
						<p class="truncate text-xs text-muted" title={r.path}>{r.path.slice(0, slash)}</p>
					{/if}
					{#if r.status === 'active' && r.progress !== undefined}
						<div class="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
							<div
								class="h-full bg-primary transition-[width]"
								style:width="{r.progress * 100}%"
							></div>
						</div>
					{/if}
				</div>
				<span class="shrink-0 text-xs text-muted tabular-nums">
					{#if r.status === 'active' && r.progress !== undefined}{Math.round(r.progress * 100)}% ·
					{/if}{r.size !== undefined ? formatBytes(r.size) : ''}
				</span>
				{#if r.status !== 'active' && onremove}
					<button
						type="button"
						class="-my-0.5 shrink-0 rounded p-0.5 text-muted hover:bg-line hover:text-fg"
						aria-label="Remove {r.path} from the list"
						title={r.status === 'queued' ? 'Skip this file' : 'Remove from the list'}
						onclick={() => onremove(r.key)}
					>
						<X class="size-4" />
					</button>
				{/if}
			</div>
		{/each}
	</div>
</div>
