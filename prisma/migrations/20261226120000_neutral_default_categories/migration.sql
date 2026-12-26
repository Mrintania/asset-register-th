-- An earlier migration (20261007121028) inserts a military category into every
-- database. Drop it from brand-new installs only: no users yet, no assets in it.
DELETE FROM `asset_categories`
WHERE `id` = 'cat_military_equipment'
  AND NOT EXISTS (SELECT 1 FROM `users`)
  AND NOT EXISTS (SELECT 1 FROM `assets` WHERE `categoryId` = 'cat_military_equipment');
