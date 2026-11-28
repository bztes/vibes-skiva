import { eq } from 'drizzle-orm';
import { command, query } from '$app/server';
import { db } from '#lib/server/db/index.js';
import { user } from '#lib/server/db/schema.js';
import { requireUser, requireUserCommand } from '#lib/server/auth.js';

/** Credentials for third-party apps (Subsonic API). */
export const getAppAccess = query(async () => {
	const me = requireUser();
	const [row] = await db.select({ apiKey: user.apiKey }).from(user).where(eq(user.id, me.id));
	return { username: me.username, apiKey: row.apiKey };
});

export const regenerateApiKey = command(async () => {
	const me = requireUserCommand();
	await db
		.update(user)
		.set({ apiKey: crypto.randomUUID().replaceAll('-', '') })
		.where(eq(user.id, me.id));
	void getAppAccess().refresh();
});
