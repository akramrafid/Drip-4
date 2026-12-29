CREATE TABLE `size_charts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`unit_note` text,
	`rows_json` text DEFAULT '[]' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_alerts` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`variant_id` text NOT NULL,
	`contact` text NOT NULL,
	`channel` text DEFAULT 'sms' NOT NULL,
	`notified_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `stock_alerts_variant_idx` ON `stock_alerts` (`variant_id`);--> statement-breakpoint
ALTER TABLE `categories` ADD `intro` text;--> statement-breakpoint
ALTER TABLE `categories` ADD `body` text;--> statement-breakpoint
ALTER TABLE `categories` ADD `faq_json` text;--> statement-breakpoint
ALTER TABLE `categories` ADD `image_url` text;--> statement-breakpoint
ALTER TABLE `categories` ADD `seo_title` text;--> statement-breakpoint
ALTER TABLE `categories` ADD `seo_description` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `terms_accepted_at` text;--> statement-breakpoint
ALTER TABLE `products` ADD `fabric` text;--> statement-breakpoint
ALTER TABLE `products` ADD `gsm` integer;--> statement-breakpoint
ALTER TABLE `products` ADD `care` text;--> statement-breakpoint
ALTER TABLE `products` ADD `fit_note` text;--> statement-breakpoint
ALTER TABLE `products` ADD `made_in` text;--> statement-breakpoint
ALTER TABLE `products` ADD `model_note` text;--> statement-breakpoint
ALTER TABLE `products` ADD `faq_json` text;--> statement-breakpoint
ALTER TABLE `products` ADD `style_group` text;--> statement-breakpoint
ALTER TABLE `products` ADD `size_chart_id` text;--> statement-breakpoint
ALTER TABLE `products` ADD `video_url` text;--> statement-breakpoint
UPDATE `product_variants` SET `color` = 'Black' WHERE `product_id` IN (SELECT `id` FROM `products` WHERE `slug` = 'black-full-sleeve') AND (`color` = 'Standard' OR `color` = 'Default');--> statement-breakpoint
UPDATE `product_variants` SET `color` = 'Off-white' WHERE `product_id` IN (SELECT `id` FROM `products` WHERE `slug` = 'white-full-sleeve') AND (`color` = 'Standard' OR `color` = 'Default');--> statement-breakpoint
UPDATE `product_variants` SET `color` = 'Chocolate' WHERE `product_id` IN (SELECT `id` FROM `products` WHERE `slug` = 'chocolate-hoodie') AND (`color` = 'Standard' OR `color` = 'Default');--> statement-breakpoint
UPDATE `product_variants` SET `color` = 'Black and red' WHERE `product_id` IN (SELECT `id` FROM `products` WHERE `slug` = 'bredrin-black-hoodie') AND (`color` = 'Standard' OR `color` = 'Default');--> statement-breakpoint
UPDATE `product_variants` SET `color` = 'Cobalt blue' WHERE `product_id` IN (SELECT `id` FROM `products` WHERE `slug` = 'blue-pullover-sweater') AND (`color` = 'Standard' OR `color` = 'Default');--> statement-breakpoint
UPDATE `product_variants` SET `color` = 'Butter yellow' WHERE `product_id` IN (SELECT `id` FROM `products` WHERE `slug` = 'yellow-pullover-sweater') AND (`color` = 'Standard' OR `color` = 'Default');--> statement-breakpoint
UPDATE `products` SET `style_group` = 'adrenaline-full-sleeve' WHERE `slug` IN ('black-full-sleeve', 'white-full-sleeve') AND `style_group` IS NULL;--> statement-breakpoint
UPDATE `products` SET `style_group` = 'chunky-pullover-sweater' WHERE `slug` IN ('blue-pullover-sweater', 'yellow-pullover-sweater') AND `style_group` IS NULL;--> statement-breakpoint
UPDATE `categories` SET `intro` = 'Streetwear hoodies from Dhaka, made to be noticed. Pick the heavyweight chocolate fleece hoodie with a 4 stitched on the back, or the black Bredrin hoodie with red shoulder panels and a front pocket. Sizes S to XL. Order today and pay cash on delivery.', `image_url` = '/lookbook/chocolate-hoodie-back.jpeg' WHERE `slug` = 'hoodies' AND `intro` IS NULL;--> statement-breakpoint
UPDATE `categories` SET `intro` = 'Boxy full sleeve tees with one strong idea: the word Adrenaline in flowing script down both arms. Choose black with white print or off-white with black print. Wear one alone or layer it under a hoodie. Sizes S to XL, with cash on delivery.', `image_url` = '/lookbook/black-full-sleeve-front.jpeg' WHERE `slug` = 'full-sleeves' AND `intro` IS NULL;--> statement-breakpoint
UPDATE `categories` SET `intro` = 'Chunky ribbed pullovers for cool Dhaka evenings. Each sweater has raglan sleeves, a round neck and a small red embroidery above the left cuff. Pick cobalt blue or butter yellow. Sizes S to XL, delivered across Bangladesh with cash on delivery.', `image_url` = '/lookbook/blue-sweater-front.jpeg' WHERE `slug` = 'knitwear' AND `intro` IS NULL;