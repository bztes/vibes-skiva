import { requireUserCommand } from '#lib/server/auth.js';
import { getItemOr404, streamItem } from '#lib/server/media/stream.js';
import type { RequestHandler } from './$types';

/** Web player stream. `?t=<seconds>` starts transcoded streams at an offset. */
const handler: RequestHandler = async ({ params, request, url }) => {
	requireUserCommand();
	const it = await getItemOr404(params.id);
	return streamItem(request, it, { web: true, start: Number(url.searchParams.get('t')) || 0 });
};

export const GET = handler;
export const HEAD = handler;
