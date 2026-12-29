ALTER TABLE `orders` ADD `gift_card_refunded_minor` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `loyalty_points_pending` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `loyalty_points_awarded_at` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `benefits_reversed_at` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `delivered_at` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `exchange_of_order_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `orders_payment_ref_unique` ON `orders` (`payment_method_code`,`payment_reference`);--> statement-breakpoint
ALTER TABLE `refunds` ADD `cash_amount_minor` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `refunds` ADD `gift_card_amount_minor` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `refunds` ADD `gift_card_code` text;--> statement-breakpoint
ALTER TABLE `return_requests` ADD `restocked_at` text;--> statement-breakpoint
ALTER TABLE `return_requests` ADD `exchange_order_id` text;--> statement-breakpoint
ALTER TABLE `shipments` ADD `needs_checking` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `products`
SET `details_json` = COALESCE(
  (
    SELECT json_group_array(value)
    FROM json_each(`products`.`details_json`)
    WHERE typeof(value) = 'text' AND trim(value) NOT GLOB '৳*'
  ),
  '[]'
)
WHERE `details_json` LIKE '%৳%';
