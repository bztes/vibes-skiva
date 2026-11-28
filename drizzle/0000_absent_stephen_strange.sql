CREATE TABLE `album` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`key` text NOT NULL,
	`artist_id` text,
	`artist_name` text NOT NULL,
	`year` integer,
	`genre` text,
	`cover` text,
	`cover_source` text,
	`cover_checked_at` integer,
	`edited` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`artist_id`) REFERENCES `artist`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `album_kind_key` ON `album` (`kind`,`key`);--> statement-breakpoint
CREATE INDEX `album_artist` ON `album` (`artist_id`);--> statement-breakpoint
CREATE INDEX `album_created` ON `album` (`created_at`);--> statement-breakpoint
CREATE TABLE `artist` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`key` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `artist_kind_key` ON `artist` (`kind`,`key`);--> statement-breakpoint
CREATE TABLE `import_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`file` text NOT NULL,
	`status` text NOT NULL,
	`message` text,
	`item_id` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `item` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`path` text NOT NULL,
	`size` integer NOT NULL,
	`mtime` integer NOT NULL,
	`suffix` text NOT NULL,
	`mime` text NOT NULL,
	`duration` real DEFAULT 0 NOT NULL,
	`bitrate` integer,
	`sample_rate` integer,
	`channels` integer,
	`width` integer,
	`height` integer,
	`video_codec` text,
	`title` text NOT NULL,
	`artist_name` text,
	`album_name` text,
	`album_id` text,
	`artist_id` text,
	`track_no` integer,
	`disc_no` integer,
	`year` integer,
	`genre` text,
	`cover` text,
	`chapters` text,
	`play_count` integer DEFAULT 0 NOT NULL,
	`last_played_at` integer,
	`edited` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`album_id`) REFERENCES `album`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`artist_id`) REFERENCES `artist`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `item_path_unique` ON `item` (`path`);--> statement-breakpoint
CREATE INDEX `item_album` ON `item` (`album_id`);--> statement-breakpoint
CREATE INDEX `item_artist` ON `item` (`artist_id`);--> statement-breakpoint
CREATE INDEX `item_kind_created` ON `item` (`kind`,`created_at`);--> statement-breakpoint
CREATE TABLE `play_queue` (
	`user_id` text PRIMARY KEY NOT NULL,
	`item_ids` text NOT NULL,
	`current` text,
	`position` real DEFAULT 0 NOT NULL,
	`changed_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `playlist` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `playlist_item` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`playlist_id` text NOT NULL,
	`item_id` text NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`playlist_id`) REFERENCES `playlist`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `playlist_item_playlist` ON `playlist_item` (`playlist_id`,`position`);--> statement-breakpoint
CREATE TABLE `progress` (
	`user_id` text NOT NULL,
	`item_id` text NOT NULL,
	`position` real NOT NULL,
	`finished` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `item_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `setting` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `star` (
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`target_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `type`, `target_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`api_key` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_username_unique` ON `user` (`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `user_api_key_unique` ON `user` (`api_key`);