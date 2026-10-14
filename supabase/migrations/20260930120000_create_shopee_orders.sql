-- =============================================================================
-- Migration: Extend existing shopee_orders with payment_method
-- =============================================================================
-- IMPORTANT:
-- public.shopee_orders already exists in production and contains historical
-- order-level data.
--
-- This migration MUST NOT:
--   - create or recreate the table
--   - delete or update existing rows
--   - modify existing columns
--   - modify existing constraints, indexes, or triggers
--   - modify marketplace_connections
--   - modify penjualan_harian
--   - modify dashboard or production application logic
--
-- Existing historical rows may have payment_method = NULL because the
-- previously stored raw payloads do not contain payment_method.
-- Future Shopee Order API syncs may populate this column.
-- =============================================================================

ALTER TABLE public.shopee_orders
  ADD COLUMN IF NOT EXISTS payment_method TEXT;

COMMENT ON COLUMN public.shopee_orders.payment_method IS
  'Shopee API payment_method captured from future order-detail syncs. Existing historical rows may remain NULL.';
