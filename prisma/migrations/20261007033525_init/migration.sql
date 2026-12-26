-- CreateTable
CREATE TABLE `users` (
    `id` VARCHAR(191) NOT NULL,
    `username` VARCHAR(64) NOT NULL,
    `displayName` VARCHAR(191) NOT NULL,
    `rank` VARCHAR(64) NULL,
    `position` VARCHAR(191) NULL,
    `passwordHash` VARCHAR(255) NOT NULL,
    `role` ENUM('ADMIN', 'STAFF', 'AUDITOR') NOT NULL DEFAULT 'STAFF',
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `lastLoginAt` DATETIME(3) NULL,
    `failedLogins` INTEGER NOT NULL DEFAULT 0,
    `lockedUntil` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_username_key`(`username`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `asset_settings` (
    `key` VARCHAR(64) NOT NULL,
    `value` TEXT NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `asset_categories` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(32) NULL,
    `categoryName` VARCHAR(191) NOT NULL,
    `icon` VARCHAR(16) NOT NULL DEFAULT '📦',
    `color` VARCHAR(9) NOT NULL DEFAULT '#1f4e79',
    `note` TEXT NULL,
    `isDemo` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `asset_categories_isDemo_idx`(`isDemo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `asset_locations` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(32) NULL,
    `locationName` VARCHAR(191) NOT NULL,
    `building` VARCHAR(191) NULL,
    `room` VARCHAR(191) NULL,
    `responsiblePerson` VARCHAR(191) NULL,
    `note` TEXT NULL,
    `isDemo` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `asset_locations_isDemo_idx`(`isDemo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `assets` (
    `id` VARCHAR(191) NOT NULL,
    `assetCode` VARCHAR(64) NOT NULL,
    `assetName` VARCHAR(255) NOT NULL,
    `categoryId` VARCHAR(191) NOT NULL,
    `brand` VARCHAR(191) NULL,
    `model` VARCHAR(191) NULL,
    `serialNumber` VARCHAR(191) NULL,
    `acquisitionDate` DATE NULL,
    `fiscalYear` INTEGER NULL,
    `price` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `fundingSource` VARCHAR(191) NULL,
    `locationId` VARCHAR(191) NOT NULL,
    `responsiblePerson` VARCHAR(191) NULL,
    `status` ENUM('ACTIVE', 'BORROWED', 'IN_REPAIR', 'DAMAGED', 'DISPOSED', 'LOST') NOT NULL DEFAULT 'ACTIVE',
    `condition` ENUM('EXCELLENT', 'GOOD', 'FAIR', 'POOR') NOT NULL DEFAULT 'GOOD',
    `imageFileName` VARCHAR(191) NULL,
    `thumbFileName` VARCHAR(191) NULL,
    `note` TEXT NULL,
    `verificationCode` VARCHAR(16) NOT NULL,
    `isDemo` BOOLEAN NOT NULL DEFAULT false,
    `deletedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `assets_assetCode_key`(`assetCode`),
    UNIQUE INDEX `assets_verificationCode_key`(`verificationCode`),
    INDEX `assets_status_idx`(`status`),
    INDEX `assets_categoryId_idx`(`categoryId`),
    INDEX `assets_locationId_idx`(`locationId`),
    INDEX `assets_isDemo_idx`(`isDemo`),
    INDEX `assets_deletedAt_idx`(`deletedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `asset_movements` (
    `id` VARCHAR(191) NOT NULL,
    `assetId` VARCHAR(191) NOT NULL,
    `fromLocationId` VARCHAR(191) NULL,
    `toLocationId` VARCHAR(191) NULL,
    `action` ENUM('TRANSFER', 'BORROW', 'RETURN', 'DISPOSE', 'LOST') NOT NULL,
    `dateTime` DATETIME(3) NOT NULL,
    `borrowerName` VARCHAR(191) NULL,
    `dueDate` DATE NULL,
    `returnedAt` DATETIME(3) NULL,
    `by` VARCHAR(191) NOT NULL,
    `byUserId` VARCHAR(191) NULL,
    `note` TEXT NULL,
    `isDemo` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `asset_movements_assetId_dateTime_idx`(`assetId`, `dateTime`),
    INDEX `asset_movements_action_returnedAt_idx`(`action`, `returnedAt`),
    INDEX `asset_movements_isDemo_idx`(`isDemo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `asset_maintenance` (
    `id` VARCHAR(191) NOT NULL,
    `assetId` VARCHAR(191) NOT NULL,
    `type` ENUM('PREVENTIVE', 'CORRECTIVE') NOT NULL DEFAULT 'CORRECTIVE',
    `detail` TEXT NOT NULL,
    `cost` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `vendor` VARCHAR(191) NULL,
    `startDate` DATE NULL,
    `endDate` DATE NULL,
    `status` ENUM('PENDING', 'IN_PROGRESS', 'COMPLETED', 'UNREPAIRABLE') NOT NULL DEFAULT 'PENDING',
    `by` VARCHAR(191) NOT NULL,
    `byUserId` VARCHAR(191) NULL,
    `note` TEXT NULL,
    `isDemo` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `asset_maintenance_assetId_idx`(`assetId`),
    INDEX `asset_maintenance_status_idx`(`status`),
    INDEX `asset_maintenance_isDemo_idx`(`isDemo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` VARCHAR(191) NOT NULL,
    `timestamp` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `action` VARCHAR(64) NOT NULL,
    `entityType` VARCHAR(32) NOT NULL,
    `entityId` VARCHAR(64) NULL,
    `detail` TEXT NULL,
    `by` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NULL,
    `ip` VARCHAR(64) NULL,
    `userAgent` VARCHAR(255) NULL,
    `isDemo` BOOLEAN NOT NULL DEFAULT false,

    INDEX `audit_logs_timestamp_idx`(`timestamp`),
    INDEX `audit_logs_entityType_entityId_idx`(`entityType`, `entityId`),
    INDEX `audit_logs_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `assets` ADD CONSTRAINT `assets_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `asset_categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assets` ADD CONSTRAINT `assets_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `asset_locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_movements` ADD CONSTRAINT `asset_movements_assetId_fkey` FOREIGN KEY (`assetId`) REFERENCES `assets`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_movements` ADD CONSTRAINT `asset_movements_fromLocationId_fkey` FOREIGN KEY (`fromLocationId`) REFERENCES `asset_locations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_movements` ADD CONSTRAINT `asset_movements_toLocationId_fkey` FOREIGN KEY (`toLocationId`) REFERENCES `asset_locations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_movements` ADD CONSTRAINT `asset_movements_byUserId_fkey` FOREIGN KEY (`byUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_maintenance` ADD CONSTRAINT `asset_maintenance_assetId_fkey` FOREIGN KEY (`assetId`) REFERENCES `assets`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `asset_maintenance` ADD CONSTRAINT `asset_maintenance_byUserId_fkey` FOREIGN KEY (`byUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
