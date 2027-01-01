-- Existing passkeys were enrolled with the vault master password.
alter table public.webauthn_credentials
  add column vault_authorized boolean not null default true;

-- A passkey enrolled through personal MFA does not grant vault access.
alter table public.webauthn_credentials
  alter column vault_authorized set default false;
