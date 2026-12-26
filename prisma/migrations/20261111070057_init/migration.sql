-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(255) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `role` ENUM('admin', 'tim') NOT NULL DEFAULT 'tim',
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `email_verified` BOOLEAN NOT NULL DEFAULT false,
    `image` TEXT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sessions` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `expires_at` TIMESTAMP(0) NOT NULL,
    `token` VARCHAR(255) NOT NULL,
    `ip_address` VARCHAR(45) NULL,
    `user_agent` TEXT NULL,
    `user_id` INTEGER UNSIGNED NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    UNIQUE INDEX `sessions_token_key`(`token`),
    INDEX `sessions_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `accounts` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `account_id` VARCHAR(255) NOT NULL,
    `provider_id` VARCHAR(255) NOT NULL,
    `user_id` INTEGER UNSIGNED NOT NULL,
    `access_token` TEXT NULL,
    `refresh_token` TEXT NULL,
    `id_token` TEXT NULL,
    `access_token_expires_at` TIMESTAMP(0) NULL,
    `refresh_token_expires_at` TIMESTAMP(0) NULL,
    `scope` TEXT NULL,
    `password` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    INDEX `accounts_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `verifications` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `identifier` VARCHAR(255) NOT NULL,
    `value` TEXT NOT NULL,
    `expires_at` TIMESTAMP(0) NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    INDEX `verifications_identifier_idx`(`identifier`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cache` (
    `key` VARCHAR(255) NOT NULL,
    `value` MEDIUMTEXT NOT NULL,
    `expiration` INTEGER NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customers` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `nama` VARCHAR(255) NOT NULL,
    `whatsapp` VARCHAR(20) NOT NULL,
    `alamat` TEXT NULL,
    `catatan` TEXT NULL,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `customers_whatsapp_key`(`whatsapp`),
    INDEX `customers_nama_idx`(`nama`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `exchange_rates` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `rate` DECIMAL(12, 4) NOT NULL,
    `source` ENUM('api', 'manual') NOT NULL,
    `provider` VARCHAR(255) NULL,
    `created_by` INTEGER UNSIGNED NULL,
    `fetched_at` TIMESTAMP(0) NOT NULL,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NULL,

    INDEX `exchange_rates_created_by_idx`(`created_by`),
    INDEX `exchange_rates_fetched_at_idx`(`fetched_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `orders` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `kode` VARCHAR(20) NOT NULL,
    `invoice_token` VARCHAR(64) NULL,
    `customer_id` BIGINT UNSIGNED NOT NULL,
    `tanggal` DATE NOT NULL,
    `kurs_snapshot` DECIMAL(12, 4) NOT NULL,
    `total_modal_yuan` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `total_tagihan` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `status_bayar` ENUM('BELUM_LUNAS', 'DP', 'LUNAS', 'DIBATALKAN', 'REFUNDED') NOT NULL DEFAULT 'BELUM_LUNAS',
    `nominal_dp` DECIMAL(15, 2) NULL,
    `status_kirim` ENUM('PENDING_SOURCING', 'BARANG_DIAMANKAN', 'MASUK_KOPER', 'TIBA_DI_INDONESIA', 'KIRIM_KE_KURIR_LOKAL', 'SELESAI') NOT NULL DEFAULT 'PENDING_SOURCING',
    `resi_lokal` VARCHAR(255) NULL,
    `catatan` TEXT NULL,
    `created_by` INTEGER UNSIGNED NULL,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `orders_kode_key`(`kode`),
    UNIQUE INDEX `orders_invoice_token_key`(`invoice_token`),
    INDEX `orders_customer_id_idx`(`customer_id`),
    INDEX `orders_created_by_idx`(`created_by`),
    INDEX `orders_tanggal_idx`(`tanggal`),
    INDEX `orders_status_bayar_idx`(`status_bayar`),
    INDEX `orders_status_kirim_idx`(`status_kirim`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_items` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `order_id` BIGINT UNSIGNED NOT NULL,
    `nama_barang` VARCHAR(255) NOT NULL,
    `harga_yuan` DECIMAL(12, 2) NOT NULL,
    `qty` INTEGER UNSIGNED NOT NULL,
    `fee_persen` DECIMAL(5, 2) NOT NULL,
    `ongkir_idr` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `harga_satuan_idr` DECIMAL(15, 2) NOT NULL,
    `subtotal_idr` DECIMAL(15, 2) NOT NULL,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NULL,

    INDEX `order_items_order_id_idx`(`order_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `catalog_items` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `foto` VARCHAR(255) NULL,
    `kategori` VARCHAR(255) NOT NULL,
    `judul` VARCHAR(255) NOT NULL,
    `supplier` VARCHAR(255) NULL,
    `wechat` VARCHAR(255) NULL,
    `harga_modal_yuan` DECIMAL(12, 2) NOT NULL,
    `harga_jual_idr` DECIMAL(15, 2) NULL,
    `link_china` TEXT NULL,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NULL,

    INDEX `catalog_items_kategori_idx`(`kategori`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `factory_visits` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `foto` VARCHAR(255) NULL,
    `kategori_industri` VARCHAR(255) NOT NULL,
    `status_negosiasi` VARCHAR(30) NOT NULL,
    `nama_pabrik` VARCHAR(255) NOT NULL,
    `wechat` VARCHAR(255) NULL,
    `tanggal_visit` DATE NOT NULL,
    `pic_user_id` INTEGER UNSIGNED NULL,
    `alamat` TEXT NULL,
    `moq` VARCHAR(255) NULL,
    `catatan` TEXT NULL,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NULL,

    INDEX `factory_visits_pic_user_id_idx`(`pic_user_id`),
    INDEX `factory_visits_nama_pabrik_idx`(`nama_pabrik`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `accounts` ADD CONSTRAINT `accounts_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `exchange_rates` ADD CONSTRAINT `exchange_rates_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `orders_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `factory_visits` ADD CONSTRAINT `factory_visits_pic_user_id_fkey` FOREIGN KEY (`pic_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
