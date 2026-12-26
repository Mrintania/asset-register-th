-- Requisition document number, separate from the item's own number (assetCode).
ALTER TABLE `assets` ADD COLUMN `requisitionNo` VARCHAR(191) NULL;
