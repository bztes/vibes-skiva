// Subsonic API for third-party apps (Symfonium, Substreamer, Amperfy, DSub, ...).
import { handleSubsonic } from '#lib/server/subsonic/api.js';
import type { RequestHandler } from './$types';

const handler: RequestHandler = ({ request, url, params }) =>
	handleSubsonic(request, url, params.method);

export const GET = handler;
export const POST = handler;
export const HEAD = handler;
