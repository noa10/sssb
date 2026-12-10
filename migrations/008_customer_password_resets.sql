-- Single-use, time-limited tokens for customer password recovery.
-- Only the SHA-256 digest of each token is stored.
CREATE TABLE IF NOT EXISTS customer_password_resets (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_customer_password_reset FOREIGN KEY (customer_id) REFERENCES customer_accounts(id) ON DELETE CASCADE,
  INDEX idx_customer_password_resets_expiry (expires_at),
  UNIQUE KEY uq_customer_password_resets_customer (customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
