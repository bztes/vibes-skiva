import * as v from 'valibot';
import { error } from '@sveltejs/kit';
import { command, query } from '$app/server';
import { requireUser, requireUserCommand } from '#lib/server/auth.js';
import {
	appendToPlaylist,
	createPlaylist as create,
	deletePlaylist as remove,
	getPlaylist,
	listPlaylists,
	ownedPlaylist,
	playlistItemIds,
	renamePlaylist as rename,
	setPlaylistPublic,
	setPlaylistItems
} from '#lib/server/catalog.js';

export const getPlaylists = query(async () => {
	const me = requireUser();
	return listPlaylists(me.id);
});

export const getPlaylistDetail = query(v.string(), async (id) => {
	const me = requireUser();
	const data = await getPlaylist(me.id, id);
	if (!data) error(404, 'Not found');
	return data;
});

async function own(id: string) {
	const me = requireUserCommand();
	const row = await ownedPlaylist(me.id, id);
	if (!row) error(404, 'Playlist not found');
	return row;
}

const name = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(100));

export const createPlaylist = command(
	v.object({ name, itemIds: v.optional(v.array(v.string())) }),
	async ({ name, itemIds }) => {
		const me = requireUserCommand();
		const id = await create(me.id, name, itemIds);
		void getPlaylists().refresh();
		return id;
	}
);

export const renamePlaylist = command(v.object({ id: v.string(), name }), async ({ id, name }) => {
	await own(id);
	await rename(id, name);
	void getPlaylists().refresh();
	void getPlaylistDetail(id).refresh();
});

/** Public playlists are visible to all users, read only. */
export const setPublic = command(
	v.object({ id: v.string(), public: v.boolean() }),
	async ({ id, public: isPublic }) => {
		await own(id);
		await setPlaylistPublic(id, isPublic);
		void getPlaylists().refresh();
		void getPlaylistDetail(id).refresh();
	}
);

export const deletePlaylist = command(v.string(), async (id) => {
	await own(id);
	await remove(id);
	void getPlaylists().refresh();
});

export const addToPlaylist = command(
	v.object({ id: v.string(), itemIds: v.array(v.string()) }),
	async ({ id, itemIds }) => {
		await own(id);
		const added = await appendToPlaylist(id, itemIds);
		void getPlaylists().refresh();
		void getPlaylistDetail(id).refresh();
		return added;
	}
);

/** Removes the entry at an index, or moves it to another index. */
export const editPlaylistEntry = command(
	v.object({ id: v.string(), index: v.number(), moveTo: v.optional(v.number()) }),
	async ({ id, index, moveTo }) => {
		await own(id);
		const ids = await playlistItemIds(id);
		const [entry] = ids.splice(index, 1);
		if (entry && moveTo !== undefined)
			ids.splice(Math.max(0, Math.min(moveTo, ids.length)), 0, entry);
		await setPlaylistItems(id, ids);
		void getPlaylists().refresh();
		void getPlaylistDetail(id).refresh();
	}
);
