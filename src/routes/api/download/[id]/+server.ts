import { requireUserCommand } from '#lib/server/auth.js';
import { downloadItem, getItemOr404 } from '#lib/server/media/stream.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, request }) => {
	requireUserCommand();
	return downloadItem(request, await getItemOr404(params.id));
};
