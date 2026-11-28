/** Requests to online services (covers, lyrics). */

export const USER_AGENT = `vibes-stream/${__APP_VERSION__} (https://github.com/bztes/vibes-stream)`;

/** Parsed JSON; null: 404, undefined: other error or not reachable */
export async function getJson<T>(url: string): Promise<T | null | undefined> {
	try {
		const res = await fetch(url, {
			headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
			signal: AbortSignal.timeout(10_000)
		});
		if (res.status === 404) return null;
		return res.ok ? ((await res.json()) as T) : undefined;
	} catch {
		return undefined;
	}
}
