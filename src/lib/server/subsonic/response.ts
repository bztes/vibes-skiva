/**
 * Subsonic responses in XML (default) or JSON (f=json).
 * Payload convention (same as the JSON format): scalar values become XML
 * attributes, objects and arrays become child elements, `value` becomes text.
 */

export const API_VERSION = '1.16.1';

export class SubsonicError extends Error {
	constructor(
		public code: number,
		message: string
	) {
		super(message);
	}
}

export const ERR = {
	generic: (m = 'Error') => new SubsonicError(0, m),
	missing: (p: string) => new SubsonicError(10, `Required parameter is missing: ${p}`),
	auth: () => new SubsonicError(40, 'Wrong username or password'),
	tokenUnsupported: () => new SubsonicError(41, 'Token authentication not supported'),
	forbidden: () => new SubsonicError(50, 'User is not authorized for the given operation'),
	notFound: (what = 'Data') => new SubsonicError(70, `${what} not found`)
};

type Payload = Record<string, unknown>;

const escapeXml = (s: string) =>
	s.replace(
		/[<>&"']/g,
		(c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!
	);

function scalar(v: unknown) {
	if (v instanceof Date) return v.toISOString();
	return String(v);
}

function element(name: string, value: unknown): string {
	if (value === null || value === undefined) return '';
	if (Array.isArray(value)) return value.map((v) => element(name, v)).join('');
	if (typeof value !== 'object' || value instanceof Date) {
		return `<${name}>${escapeXml(scalar(value))}</${name}>`;
	}
	let attrs = '';
	let children = '';
	let text = '';
	for (const [k, v] of Object.entries(value as Payload)) {
		if (v === null || v === undefined) continue;
		if (k === 'value') text = escapeXml(scalar(v));
		else if (Array.isArray(v) || (typeof v === 'object' && !(v instanceof Date)))
			children += element(k, v);
		else attrs += ` ${k}="${escapeXml(scalar(v))}"`;
	}
	return children || text ? `<${name}${attrs}>${text}${children}</${name}>` : `<${name}${attrs}/>`;
}

function strip(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(strip);
	if (value instanceof Date) return value.toISOString();
	if (value && typeof value === 'object') {
		const out: Payload = {};
		for (const [k, v] of Object.entries(value))
			if (v !== null && v !== undefined) out[k] = strip(v);
		return out;
	}
	return value;
}

export function respond(
	format: string | null,
	payload: Payload = {},
	status: 'ok' | 'failed' = 'ok'
) {
	const base = {
		status,
		version: API_VERSION,
		type: 'vibes-stream',
		serverVersion: __APP_VERSION__,
		openSubsonic: true
	};
	if (format === 'json' || format === 'jsonp') {
		return new Response(JSON.stringify({ 'subsonic-response': strip({ ...base, ...payload }) }), {
			headers: { 'content-type': 'application/json; charset=utf-8' }
		});
	}
	const body = element('subsonic-response', {
		xmlns: 'http://subsonic.org/restapi',
		...base,
		...payload
	});
	return new Response(`<?xml version="1.0" encoding="UTF-8"?>${body}`, {
		headers: { 'content-type': 'application/xml; charset=utf-8' }
	});
}

export function respondError(format: string | null, e: SubsonicError) {
	return respond(format, { error: { code: e.code, message: e.message } }, 'failed');
}
