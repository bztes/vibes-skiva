import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { item, itemHash } from '../db/schema';

/** SHA-256 of a file's content, hex. The uploader computes the same in the browser. */
export async function hashFile(file: string) {
	const h = createHash('sha256');
	await pipeline(createReadStream(file), h);
	return h.digest('hex');
}

/** Library path of an item whose file has (or had) this content. */
export async function findByHash(hash: string) {
	const [row] = await db
		.select({ path: item.path })
		.from(itemHash)
		.innerJoin(item, eq(item.id, itemHash.itemId))
		.where(eq(itemHash.hash, hash))
		.limit(1);
	return row?.path;
}

/** Remembers a content of an item's file (old ones stay: they are duplicates too). */
export async function addHash(itemId: string, hash: string) {
	await db.insert(itemHash).values({ itemId, hash }).onConflictDoNothing();
}
