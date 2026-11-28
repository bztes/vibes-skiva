import * as v from 'valibot';
import { error, invalid } from '@sveltejs/kit';
import { asc, count, eq } from 'drizzle-orm';
import { command, form, query } from '$app/server';
import { db } from '#lib/server/db/index.js';
import { session, user } from '#lib/server/db/schema.js';
import { createAccount, hashPassword, requireAdmin } from '#lib/server/auth.js';
import { getSettings, updateSettings } from '#lib/server/settings.js';
import { password, username } from '#lib/schemas.js';

export const listUsers = query(async () => {
	requireAdmin();
	return db
		.select({ id: user.id, username: user.username, role: user.role, createdAt: user.createdAt })
		.from(user)
		.orderBy(asc(user.createdAt));
});

export const createUser = form(
	v.object({ username, _password: password, role: v.picklist(['admin', 'user']) }),
	async (data, issue) => {
		requireAdmin();
		if (!(await createAccount(data.username, data._password, data.role)))
			invalid(issue.username('Username already taken'));
		void listUsers().refresh();
		return { created: data.username };
	}
);

async function adminCount() {
	const [row] = await db.select({ n: count() }).from(user).where(eq(user.role, 'admin'));
	return row.n;
}

export const deleteUser = command(v.string(), async (id) => {
	const me = requireAdmin();
	if (id === me.id) error(400, 'You cannot delete yourself');
	await db.delete(user).where(eq(user.id, id));
	void listUsers().refresh();
});

export const setRole = command(
	v.object({ id: v.string(), role: v.picklist(['admin', 'user']) }),
	async ({ id, role }) => {
		requireAdmin();
		if (role !== 'admin' && (await adminCount()) <= 1) {
			const [target] = await db.select({ role: user.role }).from(user).where(eq(user.id, id));
			if (target?.role === 'admin') error(400, 'There has to be at least one admin');
		}
		await db.update(user).set({ role }).where(eq(user.id, id));
		void listUsers().refresh();
	}
);

export const resetPassword = command(
	v.object({ id: v.string(), password }),
	async ({ id, password }) => {
		requireAdmin();
		await db
			.update(user)
			.set({ passwordHash: await hashPassword(password) })
			.where(eq(user.id, id));
		await db.delete(session).where(eq(session.userId, id));
	}
);

export const getAppSettings = query(async () => {
	requireAdmin();
	return getSettings();
});

export const saveSettings = command(
	v.partial(
		v.object({
			signupOpen: v.boolean(),
			cleanMetadata: v.boolean(),
			writeTags: v.boolean(),
			fetchCovers: v.boolean(),
			fetchLyrics: v.boolean()
		})
	),
	async (patch) => {
		requireAdmin();
		await updateSettings(patch);
		void getAppSettings().refresh();
	}
);
