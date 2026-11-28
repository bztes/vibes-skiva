# Stream

A small, vibe-coded media server for music, audiobooks and videos, somewhere between Navidrome and Audiobookshelf, with a minimal web player.

- **Web player**: albums, artists, songs, genres, audiobooks with chapters and resume positions, videos, playlists (private or shared with all users), likes, search, queue, sleep timer and playback speed for books, lock screen controls.
- **Adding media**: upload files or whole folders in the browser, or copy them into the import folder. Tags are cleaned up, missing covers looked up online, and the files moved into a tidy library (`Artist/Album/01 Title.mp3`).
- **Phone apps**: Subsonic API (OpenSubsonic), so apps like Symfonium, Substreamer, Tempo, Amperfy or play:Sub work, including bookmarks for audiobooks.
- **Users**: the first account becomes the admin, then signup closes. Admins manage users and can open signup again.

> [!WARNING]
> A private fun project. Put it behind https (e.g. Caddy) before exposing it to the internet.

## Setup

```sh
mkdir stream && cd stream
curl -fsSLO https://raw.githubusercontent.com/bztes/vibes-stream/main/compose.yaml
curl -fsSL https://raw.githubusercontent.com/bztes/vibes-stream/main/.env.example -o .env
# adjust .env (folders, ORIGIN, PUID/PGID)
mkdir -p data library import
docker compose up -d
```

Open `http://<server>:3000` and create the first account, it becomes the admin. Without https, set `ORIGIN` to that URL, otherwise form submissions fail with 403.

## Folders

| Container path | Host (default) | Content                                                                                         |
| -------------- | -------------- | ----------------------------------------------------------------------------------------------- |
| `/library`     | `./library`    | Your media in `music/`, `audiobooks/` and `videos/`. Existing files are indexed where they are. |
| `/import`      | `./import`     | Inbox: files are cleaned up, tagged and moved into the library.                                 |
| `/data`        | `./data`       | Database, covers, settings.                                                                     |

Files in the import folder are imported when you click **Import now** on the Library page (browser uploads are imported right away). Files that changed in the last few seconds are left for the next run, so a copy that is still in progress isn't picked up half-way. Put files into `import/music`, `import/audiobooks` or `import/videos` to set the type, otherwise it is guessed (`.m4b`, the genre and the length mark audiobooks). Keep one folder per album or book: folder names like `Artist - Album (2001)` fill in missing tags, and a `cover.jpg` next to the files becomes the cover. Files that can't be read end up in `import/_failed`, files that are already in the library in `import/_duplicates`.

Audiobooks are albums of chapter files (or one `.m4b` with chapters): `audiobooks/<Author>/<Title>/`.

## Metadata

With the defaults (Settings → Metadata) each imported file gets:

- junk removed from titles: `(Official Video)`, `[HQ]`, `[320kbps]`, URLs
- ALL CAPS and all lowercase fixed, track numbers moved out of titles (`01 - Title`)
- missing artist, album, year, track and disc numbers from file and folder names
- a cover: embedded, from the folder, or looked up on iTunes / MusicBrainz
- the cleaned up tags and cover written into the file, so other players see them too

Files that are already in the library are cleaned up in the database only. Open an album as admin and use the pencil to edit it, pick another cover or clean it up again. Edits are written into the files if "Write tags into files" is on.

## Phone apps (Subsonic)

Server: the URL of the web UI. Username: your login. Password: the **app password** from the account page (not your login password, it can be replaced any time). Music and audiobooks are two music folders in the apps. Formats are streamed as they are, or converted when an app asks for a lower bitrate or another format.

## Configuration

Settings go into `.env` next to `compose.yaml`:

| Variable       | Description                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------- |
| `ORIGIN`       | Only for plain http: the URL the app is opened with.                                                                |
| `DATA_DIR`     | Host path of the database and covers. Default `./data`.                                                             |
| `LIBRARY_DIR`  | Host path of the media library. Default `./library`.                                                                |
| `IMPORT_DIR`   | Host path of the import folder. Default `./import`.                                                                 |
| `PORT`         | Host port of the web UI. Default `3000`.                                                                            |
| `PUID`, `PGID` | User and group that own the files. Default `1000`. With rootless Docker use `0` (container root is your host user). |

The image contains ffmpeg for video thumbnails and for converting formats browsers can't play (wma, ape, mkv, avi, ...) on the fly.

## Updating

```sh
docker compose pull && docker compose up -d
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[AGPL-3.0-or-later](LICENSE)
