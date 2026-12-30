-- Extend still-live events from the previous 30-day lifetime to 90 days from creation.
UPDATE splits
SET expires_at = created_at + 7776000000
WHERE created_at > 0
  AND expires_at > CAST(strftime('%s', 'now') AS INTEGER) * 1000
  AND expires_at < created_at + 7776000000;
