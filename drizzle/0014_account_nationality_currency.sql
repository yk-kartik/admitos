ALTER TABLE auth_user
  ADD COLUMN IF NOT EXISTS nationality text,
  ADD COLUMN IF NOT EXISTS preferred_currency text;

ALTER TABLE auth_user
  ADD CONSTRAINT auth_user_nationality_length_check
    CHECK (nationality IS NULL OR char_length(nationality) BETWEEN 2 AND 100),
  ADD CONSTRAINT auth_user_preferred_currency_format_check
    CHECK (preferred_currency IS NULL OR preferred_currency ~ '^[A-Z]{3}$');
