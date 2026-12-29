CREATE TABLE `posts` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`excerpt` text,
	`content_markdown` text NOT NULL,
	`cover_image` text,
	`cover_alt` text,
	`author_name` text DEFAULT 'DRIP 4 Studio' NOT NULL,
	`category_slug` text,
	`related_product_slugs_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`seo_title` text,
	`seo_description` text,
	`published_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `posts_slug_unique` ON `posts` (`slug`);--> statement-breakpoint
CREATE INDEX `posts_status_published_idx` ON `posts` (`status`,`published_at`);--> statement-breakpoint
DELETE FROM `product_media` WHERE `url` IN ('/lookbook/bredrin-hoodie-side.jpeg', '/lookbook/adrenaline-duo-hanger.jpeg', '/lookbook/chocolate-hoodie-side.jpeg');--> statement-breakpoint
UPDATE `store_settings` SET `value` = '' WHERE (`key` = 'contact_email' AND `value` = 'support@drip4.store') OR (`key` = 'contact_phone' AND `value` = '+880 1700-000000');