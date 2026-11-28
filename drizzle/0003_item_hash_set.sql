PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_item_hash` (
	`item_id` text NOT NULL,
	`hash` text NOT NULL,
	PRIMARY KEY(`item_id`, `hash`),
	FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_item_hash`("item_id", "hash") SELECT "item_id", "hash" FROM `item_hash`;--> statement-breakpoint
DROP TABLE `item_hash`;--> statement-breakpoint
ALTER TABLE `__new_item_hash` RENAME TO `item_hash`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `item_hash_hash` ON `item_hash` (`hash`);