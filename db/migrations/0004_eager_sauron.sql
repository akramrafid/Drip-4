CREATE TABLE `blocked_phones` (
	`phone` text PRIMARY KEY NOT NULL,
	`reason` text NOT NULL,
	`blocked_by_user_id` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `payment_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`provider` text NOT NULL,
	`tran_id` text NOT NULL,
	`session_key` text,
	`gateway_url` text,
	`amount_minor` integer NOT NULL,
	`status` text DEFAULT 'initiated' NOT NULL,
	`val_id` text,
	`risk_level` integer,
	`raw_summary_json` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_sessions_tran_id_unique` ON `payment_sessions` (`tran_id`);--> statement-breakpoint
CREATE INDEX `payment_sessions_order_id_idx` ON `payment_sessions` (`order_id`);--> statement-breakpoint
ALTER TABLE `notification_logs` ADD `next_retry_at` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `payment_sender_last4` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `access_key_hash` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `cod_confirmed_at` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `cod_confirmed_by` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `cod_otp_hash` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `cod_otp_expires_at` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `needs_refund_review` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `payment_methods` ADD `account_type` text;--> statement-breakpoint
UPDATE `payment_methods`
SET `is_enabled` = 0, `account_details` = NULL
WHERE `code` IN ('manual_bkash', 'manual_nagad', 'manual_bank')
  AND (`account_details` LIKE '%Configure%' OR `account_details` LIKE '%Admin ->%');
