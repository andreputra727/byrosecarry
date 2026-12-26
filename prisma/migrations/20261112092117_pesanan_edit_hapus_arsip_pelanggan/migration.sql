-- AlterTable
ALTER TABLE `customers` ADD COLUMN `archived_at` TIMESTAMP(0) NULL;

-- AlterTable
ALTER TABLE `orders` ADD COLUMN `deleted_at` TIMESTAMP(0) NULL,
    ADD COLUMN `deleted_by` INTEGER UNSIGNED NULL,
    ADD COLUMN `updated_by` INTEGER UNSIGNED NULL,
    ADD COLUMN `version` INTEGER UNSIGNED NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX `customers_archived_at_nama_idx` ON `customers`(`archived_at`, `nama`);

-- CreateIndex
CREATE INDEX `orders_updated_by_idx` ON `orders`(`updated_by`);

-- CreateIndex
CREATE INDEX `orders_deleted_by_idx` ON `orders`(`deleted_by`);

-- CreateIndex
CREATE INDEX `orders_deleted_at_tanggal_id_idx` ON `orders`(`deleted_at`, `tanggal`, `id`);

-- CreateIndex
CREATE INDEX `orders_deleted_at_status_bayar_status_kirim_idx` ON `orders`(`deleted_at`, `status_bayar`, `status_kirim`);

-- CreateIndex
CREATE INDEX `orders_customer_id_deleted_at_idx` ON `orders`(`customer_id`, `deleted_at`);

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_updated_by_fkey` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_deleted_by_fkey` FOREIGN KEY (`deleted_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
