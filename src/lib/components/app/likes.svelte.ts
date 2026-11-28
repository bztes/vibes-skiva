import { SvelteSet } from 'svelte/reactivity';
import { toggleStar } from '#lib/remote/library.remote.js';
import { toast } from '#lib/components/ui/toast.svelte.js';

/** Liked tracks of the current user, loaded once by the app layout. */
export const liked = new SvelteSet<string>();

export function setLiked(ids: string[]) {
	liked.clear();
	for (const id of ids) liked.add(id);
}

export async function toggleLike(id: string) {
	const on = !liked.has(id);
	if (on) liked.add(id);
	else liked.delete(id);
	try {
		await toggleStar({ type: 'item', id, on });
	} catch (e) {
		if (on) liked.delete(id);
		else liked.add(id);
		toast.error('Could not save', e);
	}
}
