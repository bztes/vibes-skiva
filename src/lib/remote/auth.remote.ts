import * as v from 'valibot';
import { error, invalid, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { form, getRequestEvent, query } from '$app/server';
import { db } from '#lib/server/db/index.js';
import { user } from '#lib/server/db/schema.js';
import {
	checkUserPassword,
	createAccount,
	createSession,
	destroySession,
	hashPassword,
	requireUser,
	signupState,
	verifyPassword
} from '#lib/server/auth.js';
import { password, username } from '#lib/schemas.js';

export const getMe = query(async () => getRequestEvent().locals.user);

/** For the signup page: first account (becomes admin) or open signup. */
export const getSignupState = query(signupState);

export const signup = form(
	v.object({ username, _password: password, _confirm: v.string() }),
	async (data, issue) => {
		const { first, open } = await signupState();
		if (!open) error(403, 'Signup is closed');
		if (data._password !== data._confirm) invalid(issue._confirm('Passwords do not match'));
		// the very first account manages the server
		const created = await createAccount(data.username, data._password, first ? 'admin' : 'user');
		if (!created) invalid(issue.username('Username already taken'));
		await createSession(created.id);
		redirect(303, '/');
	}
);

export const login = form(
	v.object({ username: v.pipe(v.string(), v.trim(), v.toLowerCase()), _password: v.string() }),
	async (data) => {
		const [found] = await db.select().from(user).where(eq(user.username, data.username));
		const ok = found ? await verifyPassword(data._password, found.passwordHash) : false;
		if (!found || !ok) {
			await new Promise((r) => setTimeout(r, 500));
			invalid('Wrong username or password');
		}
		await createSession(found.id);
		redirect(303, '/');
	}
);

export const logout = form(async () => {
	await destroySession();
	redirect(303, '/login');
});

export const changePassword = form(
	v.object({ _current: v.string(), _new: password, _confirm: v.string() }),
	async (data, issue) => {
		const me = requireUser();
		if (!(await checkUserPassword(me.id, data._current)))
			invalid(issue._current('Current password is wrong'));
		if (data._new !== data._confirm) invalid(issue._confirm('Passwords do not match'));
		await db
			.update(user)
			.set({ passwordHash: await hashPassword(data._new) })
			.where(eq(user.id, me.id));
		return { success: true };
	}
);
