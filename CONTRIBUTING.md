# Contributing

## How it fits together

```
upload (browser) ──▶ /api/upload ──┐
copy into IMPORT_DIR, Import now ──┴─▶ importer ──▶ clean tags ─▶ write tags + cover ─▶ move into LIBRARY_DIR
                                                                                           │
LIBRARY_DIR ──▶ scanner (on start + on demand) ──▶ indexer ──▶ SQLite (items, albums, artists)
                                                                     │
          web UI (remote functions) ◀──┬──────────────────────────────┤
          Subsonic API  /rest/* ◀──────┘   streams: /api/stream, /rest/stream
                                             (ffmpeg converts formats browsers/apps can't play)
```

Everything runs in one SvelteKit (adapter-node) process: the scanner runs from the `init` hook in [src/hooks.server.ts](src/hooks.server.ts), the importer when an upload finishes or **Import now** is clicked.

The files are the source of truth for metadata: the database can be deleted and is rebuilt by a scan (users, playlists, likes and progress are lost then). Hand edits that were not written into the files are kept on rescans (`edited` flag).

## Development

```sh
pnpm install
pnpm dev        # library and import folder in ./data (see src/env.ts)
```

Open the dev server, create the first account and drop files into `data/import`, then click **Import now** on the Library page. ffmpeg on the `PATH` is optional (video thumbnails, transcoding).

Useful commands:

```sh
pnpm check                         # types
pnpm lint                          # prettier + eslint
pnpm test                          # unit tests (metadata cleanup rules)
pnpm db:generate                   # after changing src/lib/server/db/schema.ts
pnpm changeset                     # describe your change for the changelog
docker build -t vibes-stream .     # the production image
```

Migrations in `drizzle/` are applied on start.

## Releases

Every change that users notice gets a changeset (`pnpm changeset`). On `main`, the [release workflow](.github/workflows/release.yml) opens a "chore: release" PR; merging it tags the version and pushes the image to `ghcr.io/bztes/vibes-stream` for amd64 and arm64.

## Code map

- [src/lib/server/media/clean.ts](src/lib/server/media/clean.ts): metadata cleanup rules (pure functions, see the spec next to it)
- [src/lib/server/media/importer.ts](src/lib/server/media/importer.ts): import folder watcher, target paths, duplicates
- [src/lib/server/media/library.ts](src/lib/server/media/library.ts): indexer, library scan, online cover queue
- [src/lib/server/media/covers.ts](src/lib/server/media/covers.ts): cover storage (by hash) and iTunes / MusicBrainz lookup
- [src/lib/server/media/stream.ts](src/lib/server/media/stream.ts): range requests and transcoding
- [src/lib/server/catalog.ts](src/lib/server/catalog.ts): read queries shared by the UI and Subsonic
- [src/lib/server/subsonic/](src/lib/server/subsonic/): Subsonic API (XML and JSON)
- [src/lib/remote/](src/lib/remote/): remote functions (`query` / `form` / `command`) used by the pages
- [src/lib/player.svelte.ts](src/lib/player.svelte.ts): the audio player state (queue, shuffle, transcoded seeking)
- [src/lib/components/ui/](src/lib/components/ui/): UI components, styles with tailwind-variants
