import { error } from '@sveltejs/kit';
import { requireUserCommand } from '#lib/server/auth.js';
import { getCoverFile } from '#lib/server/media/covers.js';
import { serveFile } from '#lib/server/media/stream.js';
import type { RequestHandler } from './$types';

/** Covers by content hash, so they can be cached forever. `?s=<px>` for a smaller version. */
export const GET: RequestHandler = async ({ params, request, url }) => {
	requireUserCommand();
	const file = await getCoverFile(params.hash, Number(url.searchParams.get('s')) || undefined);
	if (!file) error(404, 'Not found');
	return serveFile(request, file, 'image/jpeg', {
		'cache-control': 'private, max-age=31536000, immutable'
	});
};
