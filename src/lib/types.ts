/** Data shapes shared by server and browser. */

export type Kind = 'music' | 'audiobook' | 'video';

export interface AlbumCard {
	id: string;
	kind: Kind;
	title: string;
	artistName: string;
	artistId: string | null;
	year: number | null;
	genre: string | null;
	cover: string | null;
	itemCount: number;
	duration: number;
	createdAt: Date;
}

export interface Chapter {
	title: string;
	start: number;
}

export interface Track {
	id: string;
	kind: Kind;
	title: string;
	artistName: string | null;
	albumName: string | null;
	albumId: string | null;
	artistId: string | null;
	duration: number;
	trackNo: number | null;
	discNo: number | null;
	year: number | null;
	genre: string | null;
	cover: string | null;
	suffix: string;
	size: number;
	bitrate: number | null;
	width: number | null;
	height: number | null;
	/** the web player gets a transcoded stream (no byte range seeking) */
	transcode: boolean;
	chapters: Chapter[] | null;
	playCount: number;
	createdAt: Date;
	path: string;
}

export interface ArtistCard {
	id: string;
	kind: Kind;
	name: string;
	albumCount: number;
	cover: string | null;
}

export interface PlaylistCard {
	id: string;
	name: string;
	/** visible to all users */
	public: boolean;
	owner: string;
	/** the current user's own playlist (only those can be changed) */
	mine: boolean;
	itemCount: number;
	duration: number;
	covers: string[];
	updatedAt: Date;
}
