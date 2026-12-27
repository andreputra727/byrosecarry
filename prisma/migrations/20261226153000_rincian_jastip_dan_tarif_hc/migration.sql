-- CreateTable
CREATE TABLE `hc_rates` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `rate_per_kg` DECIMAL(15, 2) NOT NULL,
    `effective_from` DATE NOT NULL,
    `created_by` INTEGER UNSIGNED NULL,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NULL,

    INDEX `hc_rates_effective_from_id_idx`(`effective_from`, `id`),
    INDEX `hc_rates_created_by_idx`(`created_by`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable
ALTER TABLE `orders`
    ADD COLUMN `tipe_pesanan` ENUM('BARANG', 'JASTIP') NOT NULL DEFAULT 'BARANG',
    ADD COLUMN `jastip_qty` INTEGER UNSIGNED NULL,
    ADD COLUMN `jastip_berat_kg` DECIMAL(10, 2) NULL,
    ADD COLUMN `hc_rate_snapshot` DECIMAL(15, 2) NULL,
    ADD COLUMN `biaya_hc_idr` DECIMAL(15, 2) NULL;

-- AddForeignKey
ALTER TABLE `hc_rates` ADD CONSTRAINT `hc_rates_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed default tarif HC awal (Rp 35.000/kg berlaku dari awal)
INSERT INTO `hc_rates` (`rate_per_kg`, `effective_from`, `created_at`, `updated_at`)
VALUES (35000.00, '2020-01-01', CURRENT_TIMESTAMP(0), CURRENT_TIMESTAMP(0));
