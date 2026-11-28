import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { error, redirect } from '@sveltejs/kit';
import { count, eq } from 'drizzle-orm';
import { getRequestEvent } from '$app/server';
import { db } from './db';
import { session, user } from './db/schema';
import { getSettings } from './settings';

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const SESSION_COOKIE = 'stream_session';
const SESSION_TTL = 60 * 864e5;

export interface SessionUser {
	id: string;
	username: string;
	role: 'admin' | 'user';
}

export async function hashPassword(password: string) {
	const salt = randomBytes(16);
	const hash = await scrypt(password, salt, 64);
	return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string) {
	const [algo, salt, hash] = stored.split('$');
	if (algo !== 'scrypt' || !salt || !hash) return false;
	const expected = Buffer.from(hash, 'hex');
	const actual = await scrypt(password, Buffer.from(salt, 'hex'), expected.length);
	return timingSafeEqual(actual, expected);
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function userCount() {
	const [row] = await db.select({ n: count() }).from(user);
	return row?.n ?? 0;
}

/** First account (becomes admin) can always sign up; others only when signup is open. */
export async function signupState() {
	const first = (await userCount()) === 0;
	return { first, open: first || (await getSettings()).signupOpen };
}

/** Creates an account, or returns null when the username is taken. */
export async function createAccount(username: string, password: string, role: 'admin' | 'user') {
	const [exists] = await db.select({ id: user.id }).from(user).where(eq(user.username, username));
	if (exists) return null;
	const [created] = await db
		.insert(user)
		.values({ username, passwordHash: await hashPassword(password), role })
		.returning();
	return created;
}

export async function checkUserPassword(userId: string, password: string) {
	const [found] = await db
		.select({ passwordHash: user.passwordHash })
		.from(user)
		.where(eq(user.id, userId));
	return !!found && (await verifyPassword(password, found.passwordHash));
}

export async function createSession(userId: string) {
	const token = randomBytes(32).toString('base64url');
	const expiresAt = new Date(Date.now() + SESSION_TTL);
	await db.insert(session).values({ id: hashToken(token), userId, expiresAt });
	const { cookies, url } = getRequestEvent();
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		expires: expiresAt
	});
}

export async function validateSession(token: string): Promise<SessionUser | null> {
	const id = hashToken(token);
	const [row] = await db
		.select({
			id: user.id,
			username: user.username,
			role: user.role,
			expiresAt: session.expiresAt
		})
		.from(session)
		.innerJoin(user, eq(session.userId, user.id))
		.where(eq(session.id, id));
	if (!row) return null;
	if (row.expiresAt.getTime() < Date.now()) {
		await db.delete(session).where(eq(session.id, id));
		return null;
	}
	// sliding expiration
	if (row.expiresAt.getTime() - Date.now() < SESSION_TTL / 2) {
		await db
			.update(session)
			.set({ expiresAt: new Date(Date.now() + SESSION_TTL) })
			.where(eq(session.id, id));
	}
	return { id: row.id, username: row.username, role: row.role };
}

export async function destroySession() {
	const { cookies } = getRequestEvent();
	const token = cookies.get(SESSION_COOKIE);
	if (token) await db.delete(session).where(eq(session.id, hashToken(token)));
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

/** Use inside queries and forms: redirects to the login page. */
export function requireUser(): SessionUser {
	const { locals } = getRequestEvent();
	if (!locals.user) redirect(303, '/login');
	return locals.user;
}

/** Use inside commands and API routes: 401 instead of a redirect. */
export function requireUserCommand(): SessionUser {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Not logged in');
	return locals.user;
}

export function requireAdmin(): SessionUser {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Not logged in');
	if (locals.user.role !== 'admin') error(403, 'Only admins can do this');
	return locals.user;
}
