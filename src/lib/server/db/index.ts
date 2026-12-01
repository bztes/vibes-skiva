import { existsSync, mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { createClient } from '@libsql/client';
import * as schema from './schema';
import { DATA_DIR } from '$app/env/private';

export const dataDir = path.resolve(DATA_DIR);
mkdirSync(dataDir, { recursive: true });

const dbFile = path.join(dataDir, 'app.db');

// databases from before the rename were called stream.db
const legacyFile = path.join(dataDir, 'stream.db');
if (!existsSync(dbFile) && existsSync(legacyFile)) {
	for (const suffix of ['', '-wal', '-shm']) {
		if (existsSync(legacyFile + suffix)) renameSync(legacyFile + suffix, dbFile + suffix);
	}
}

const client = createClient({ url: `file:${dbFile}` });

export const db = drizzle(client, { schema });

let migrated: Promise<void> | undefined;

/** Creates/updates all tables. */
export function ensureDb() {
	migrated ??= (async () => {
		await client.execute('PRAGMA journal_mode = WAL');
		// safe with WAL; skips the fsync on every commit (scans write several rows per file)
		await client.execute('PRAGMA synchronous = NORMAL');
		await client.execute('PRAGMA foreign_keys = ON');
		await client.execute('PRAGMA busy_timeout = 5000');
		await migrate(db, { migrationsFolder: path.resolve('drizzle') });
	})();
	return migrated;
}
