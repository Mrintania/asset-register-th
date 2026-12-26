-- AlterTable
ALTER TABLE `asset_categories` MODIFY `icon` VARCHAR(16) NOT NULL DEFAULT '📦';

-- CreateIndex
CREATE INDEX `assets_imageFileName_idx` ON `assets`(`imageFileName`);

-- CreateIndex
CREATE INDEX `assets_thumbFileName_idx` ON `assets`(`thumbFileName`);
