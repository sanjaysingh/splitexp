ALTER TABLE splits ADD COLUMN name TEXT NOT NULL DEFAULT 'Untitled';
ALTER TABLE splits ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE splits ADD COLUMN expires_at INTEGER NOT NULL DEFAULT 0;

UPDATE splits
SET
  created_at = CASE WHEN created_at = 0 THEN updated_at ELSE created_at END,
  expires_at = CASE
    WHEN expires_at = 0 THEN updated_at + 2592000000
    ELSE expires_at
  END;
