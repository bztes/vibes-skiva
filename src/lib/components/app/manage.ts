import { deleteItem } from '#lib/remote/manage.remote.js';
import { confirm } from '#lib/components/ui/confirm.svelte.js';
import { toast } from '#lib/components/ui/toast.svelte.js';
import type { Track } from '#lib/types.js';

/** Asks, then deletes the file of a track or video. Resolves to whether it was deleted. */
export async function confirmDeleteItem(t: Track) {
	const ok = await confirm({
		title: t.kind === 'video' ? 'Delete video?' : 'Delete file?',
		description: `"${t.title}" is deleted from disk.`,
		confirmLabel: 'Delete',
		danger: true
	});
	if (!ok) return false;
	try {
		await deleteItem(t.id);
		return true;
	} catch (e) {
		toast.error('Could not delete', e);
		return false;
	}
}

/** Uploads a cover image for an album, or with `item` for a single item (videos). */
export async function uploadCover(id: string, file: File, opts: { item?: boolean } = {}) {
	const res = await fetch(`/api/album-cover/${id}${opts.item ? '?item=1' : ''}`, {
		method: 'PUT',
		body: file
	});
	// SvelteKit errors come back as { message }
	if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? res.statusText);
}
