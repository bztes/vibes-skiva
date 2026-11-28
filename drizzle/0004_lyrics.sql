CREATE TABLE `lyrics` (
	`item_id` text PRIMARY KEY NOT NULL,
	`text` text,
	`source` text,
	`checked_at` integer NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON UPDATE no action ON DELETE cascade
);
