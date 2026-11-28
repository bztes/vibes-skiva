CREATE TABLE `item_hash` (
	`item_id` text NOT NULL,
	`hash` text NOT NULL,
	`source` text NOT NULL,
	PRIMARY KEY(`item_id`, `source`),
	FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `item_hash_hash` ON `item_hash` (`hash`);