-- One-off: admin login username `admin` -> `stacknord@gmail.com`.
-- The password hash lives in D1 keyed BY USERNAME (see src/lib/auth.ts
-- currentAdminHash). Changing ADMIN_USERNAME without this UPDATE orphans the
-- row, so login silently falls back to the old ADMIN_PASSWORD_HASH secret.
-- Run once against the remote DB, then it is a no-op.
UPDATE admin SET username = 'stacknord@gmail.com' WHERE username = 'admin';
