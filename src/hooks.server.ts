import { error, redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { ensureDb } from '#lib/server/db/index.js';
import { SESSION_COOKIE, signupState, validateSession } from '#lib/server/auth.js';
import { ensureDirs } from '#lib/server/paths.js';
import { scanLibrary } from '#lib/server/media/library.js';

export const init: ServerInit = async () => {
	if (building) return;
	await ensureDb();
	ensureDirs();
	void scanLibrary().catch((e) => console.error('[stream] initial scan failed', e));
};

/** Routes that do their own authentication (or none). */
const OWN_AUTH = ['/health', '/rest/', '/api/', '/_app/'];
const ADMIN_PAGES = ['/settings', '/library'];
const PUBLIC = ['/login', '/signup'];

export const handle: Handle = async ({ event, resolve }) => {
	await ensureDb();
	const path = event.url.pathname;
	if (path === '/health') return resolve(event);

	const token = event.cookies.get(SESSION_COOKIE);
	event.locals.user = token ? await validateSession(token) : null;

	// every /api endpoint needs a session; handlers still check roles themselves
	if (path.startsWith('/api/') && !event.locals.user) error(401, 'Not logged in');

	if (!event.isRemoteRequest && !OWN_AUTH.some((p) => path.startsWith(p))) {
		const isPublic = PUBLIC.includes(path);
		if (event.locals.user) {
			if (isPublic) redirect(303, '/');
			if (event.locals.user.role !== 'admin' && ADMIN_PAGES.some((p) => path.startsWith(p)))
				redirect(303, '/');
		} else {
			const { first, open } = await signupState();
			if (first && path !== '/signup') redirect(303, '/signup');
			if (path === '/signup' && !open) redirect(303, '/login');
			if (!isPublic) redirect(303, '/login');
		}
	}

	return resolve(event);
};
