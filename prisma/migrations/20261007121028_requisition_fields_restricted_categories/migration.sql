-- AlterTable
ALTER TABLE `asset_categories` ADD COLUMN `isPublic` BOOLEAN NOT NULL DEFAULT true,
    MODIFY `icon` VARCHAR(16) NOT NULL DEFAULT '📦';

-- AlterTable
ALTER TABLE `assets` ADD COLUMN `requisitionUnit` VARCHAR(191) NULL;

-- Restricted category for military equipment: hidden from the public portal.
-- Inserted here (not only in the seed) so existing installs get it on deploy.
INSERT INTO `asset_categories` (`id`, `categoryName`, `icon`, `color`, `note`, `isPublic`, `isDemo`, `createdAt`, `updatedAt`)
SELECT 'cat_military_equipment', 'ยุทโธปกรณ์ทางทหาร', '🎖️', '#4b5320', 'ไม่แสดงในหน้า Public Portal', false, false, NOW(3), NOW(3)
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `asset_categories` WHERE `categoryName` = 'ยุทโธปกรณ์ทางทหาร');
