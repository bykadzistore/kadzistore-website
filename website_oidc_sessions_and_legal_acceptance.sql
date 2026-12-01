-- KADZI STORE website login foundation. No wallet or user balance is changed.
ALTER TABLE kds_private.web_login_requests
  ADD COLUMN IF NOT EXISTS pkce_verifier text,
  ADD COLUMN IF NOT EXISTS nonce_hash bytea;
CREATE INDEX IF NOT EXISTS web_login_requests_status_expiry_idx
  ON kds_private.web_login_requests (status, expires_at);
CREATE INDEX IF NOT EXISTS web_sessions_user_active_idx
  ON kds_private.web_sessions (user_id, expires_at)
  WHERE revoked_at IS NULL;
ALTER TABLE kds_private.web_login_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE kds_private.web_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kds_legal_acceptances
  ADD COLUMN IF NOT EXISTS acceptance_channel text NOT NULL DEFAULT 'telegram',
  ADD COLUMN IF NOT EXISTS ip_address inet,
  ADD COLUMN IF NOT EXISTS user_agent text;
ALTER TABLE public.kds_legal_acceptances
  DROP CONSTRAINT IF EXISTS kds_legal_acceptances_user_versions_key;
ALTER TABLE public.kds_legal_acceptances
  DROP CONSTRAINT IF EXISTS kds_legal_acceptances_channel_check;
ALTER TABLE public.kds_legal_acceptances
  ADD CONSTRAINT kds_legal_acceptances_channel_check
  CHECK (acceptance_channel IN ('telegram','web'));
ALTER TABLE public.kds_legal_acceptances
  ADD CONSTRAINT kds_legal_acceptances_user_versions_channel_key
  UNIQUE (telegram_user_id, privacy_policy_version, user_agreement_version, acceptance_channel);
