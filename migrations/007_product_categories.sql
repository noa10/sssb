-- Ordered subcategories beneath each catalogue company.
ALTER TABLE catalogue_products
  ADD COLUMN IF NOT EXISTS product_category VARCHAR(120) NOT NULL DEFAULT '' AFTER product_type;

ALTER TABLE catalogue_products
  ADD INDEX IF NOT EXISTS idx_catalogue_category (company_id, product_category, sort_order);
