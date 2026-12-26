-- Section officers (Role SECTION) scoped to one section via users.sectionId.
-- "ผู้ดูแลแผนก" becomes the set of users linked to a section, so the free-text
-- asset_locations.responsiblePerson column goes away. Its old values are kept
-- in the section's note rather than silently dropped.

-- Preserve old free-text section keepers
UPDATE `asset_locations`
SET `note` = CONCAT('ผู้ดูแลแผนก (เดิม): ', `responsiblePerson`, IF(`note` IS NULL OR `note` = '', '', CONCAT('\n', `note`)))
WHERE `responsiblePerson` IS NOT NULL AND `responsiblePerson` <> '';

-- AlterTable
ALTER TABLE `asset_locations` DROP COLUMN `responsiblePerson`;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `isDemo` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `sectionId` VARCHAR(191) NULL,
    MODIFY `role` ENUM('ADMIN', 'STAFF', 'AUDITOR', 'SECTION') NOT NULL DEFAULT 'STAFF';

-- CreateIndex
CREATE INDEX `users_sectionId_idx` ON `users`(`sectionId`);

-- CreateIndex
CREATE INDEX `users_isDemo_idx` ON `users`(`isDemo`);

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_sectionId_fkey` FOREIGN KEY (`sectionId`) REFERENCES `asset_locations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
