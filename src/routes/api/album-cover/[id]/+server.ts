import { error, json } from '@sveltejs/kit';
import { requireAdmin } from '#lib/server/auth.js';
import { setAlbumCover, setItemCover } from '#lib/server/media/edit.js';
import type { RequestHandler } from './$types';

/** Upload of a cover image (request body = image). `?item=1` for a single item (videos). */
export const PUT: RequestHandler = async ({ params, request, url }) => {
	requireAdmin();
	const data = new Uint8Array(await request.arrayBuffer());
	if (!data.byteLength || data.byteLength > 20e6) error(400, 'Invalid image');
	const hash = url.searchParams.has('item')
		? await setItemCover(params.id, data)
		: await setAlbumCover(params.id, data);
	if (!hash) error(400, 'Invalid image');
	return json({ cover: hash });
};
