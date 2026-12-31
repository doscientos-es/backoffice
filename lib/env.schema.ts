/**
 * Zod schemas for environment variables.
 *
 * This file is intentionally side-effect-free: it only exports schema
 * definitions so that tooling (e.g. scripts/generate-env-example.ts) can
 * import and introspect them without triggering process.env validation.
 *
 * Runtime parsing lives in lib/env.ts.
 */
import { z } from 'zod'

const OptionalPositiveInt = (defaultValue: number, max: number) =>
  z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(1).max(max).optional().default(defaultValue),
  )

/** Canonical Base64 encoding of exactly 32 bytes, suitable for AES-256. */
export const VaultEncryptionKeySchema = z
  .string()
  .trim()
  .refine(
    (value) => value === '' || /^[A-Za-z0-9+/]{43}=$/.test(value),
    'VAULT_ENCRYPTION_KEY must be a 32-byte Base64 value (generate with: openssl rand -base64 32)',
  )

export const PublicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  NEXT_PUBLIC_APP_URL: z.string().url().default('https://app.doscientos.es'),
  NEXT_PUBLIC_HCAPTCHA_SITE_KEY: z.string().optional(),
  // Public Cal.com event link for lead self-service booking (e.g.
  // "https://cal.com/doscientos/repesca"). Recovery emails append a personalized
  // booking link built on top of this; empty = self-booking disabled.
  NEXT_PUBLIC_CAL_LINK: z.string().url().or(z.literal('')).optional().default(''),
})

export const ServerSchema = PublicSchema.extend({
  WEBMCP_PILOT: z.enum(['false', 'true']).default('false'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  WEB_PUSH_VAPID_PUBLIC_KEY: z.string().optional().default(''),
  WEB_PUSH_VAPID_PRIVATE_KEY: z.string().optional().default(''),
  WEB_PUSH_VAPID_SUBJECT: z.string().url().or(z.literal('')).default('mailto:hola@doscientos.es'),
  // Base URL used to build invite / confirm links sent by email.
  // Always defaults to the production URL so that invitations sent from
  // a local dev instance never contain a localhost link that the invitee
  // cannot open. Override only when running a staging environment.
  INVITE_BASE_URL: z.string().url().default('https://app.doscientos.es'),
  // Dedicated HMAC secret for portal unlock cookies. Set this to a random
  // 32-byte hex string (e.g. `openssl rand -hex 32`). Falls back to the
  // service-role key when not set; set it to reduce blast radius.
  PORTAL_COOKIE_SECRET: z.string().min(20).optional(),
  // AES-256-GCM key for the internal vault. Optional locally so development
  // can use its deterministic fallback; mandatory at runtime in production.
  VAULT_ENCRYPTION_KEY: VaultEncryptionKeySchema.optional().default(''),
  RESEND_API_KEY: z.string().optional().default(''),
  RESEND_WEBHOOK_SECRET: z.string().optional().default(''),
  RESEND_FROM_DOMAIN: z.string().default('doscientos.es'),
  // API key dedicated to email marketing (doscientos.click). Falls back to
  // RESEND_API_KEY when empty.
  EMAIL_MARKETING_RESEND_API_KEY: z.string().optional().default(''),
  EMAIL_MARKETING_RESEND_WEBHOOK_SECRET: z.string().optional().default(''),
  EMAIL_MARKETING_FROM_EMAIL: z.string().email().default('hola@doscientos.click'),
  EMAIL_MARKETING_FROM_NAME: z.string().trim().min(1).max(80).default('Doscientos'),
  EMAIL_MARKETING_REPLY_TO: z.string().email().default('hola@doscientos.es'),
  // AI provider selection. Solo está cableado "vertex" en lib/ai.ts:
  //   "vertex"  → GOOGLE_CLOUD_PROJECT_ID + ADC (org policy, no key)
  // Leave empty / unset to disable AI features.
  AI_PROVIDER: z.enum(['vertex', '']).default(''),
  GOOGLE_CLOUD_PROJECT_ID: z.string().optional().default(''),
  // Gemini 3.1 Flash-Lite usa la multirregión EU (no una región como europe-west1).
  GOOGLE_CLOUD_LOCATION: z.string().optional().default('eu'),
  VERIFACTU_CERT_P12_BASE64: z.string().optional().default(''),
  VERIFACTU_CERT_PASSWORD: z.string().optional().default(''),
  VERIFACTU_CERT_EXPIRES_AT: z.string().optional().default(''),
  // SistemaInformatico (required in every RegistroAlta submission).
  // For production, register the software at AEAT Sede Electrónica first:
  //   https://www.agenciatributaria.gob.es/AEAT.sede/tramitacion/Z65.shtml
  // The IdSistemaInformatico is assigned during that registration.
  VERIFACTU_SOFTWARE_NAME: z.string().default('Doscientos Backoffice'),
  VERIFACTU_SOFTWARE_ID: z.string().max(2).default('D1'),
  VERIFACTU_SOFTWARE_VERSION: z.string().default('1.0.0'),
  VERIFACTU_INSTALLATION_NUMBER: z.string().default('00000001'),
  // The SIF producer is not necessarily the taxpayer issuing an invoice.
  VERIFACTU_PRODUCER_NAME: z.string().default('Doscientos Desarrollo Tecnológico, S.L.'),
  VERIFACTU_PRODUCER_NIF: z.string().optional().default(''),
  // Generic lead-intake webhook (landing forms and future integrations)
  LEAD_INTAKE_TOKEN: z.string().optional().default(''),
  // Read-only UptimeRobot API key used by the public landing status widget.
  UPTIMEROBOT_API_KEY: z.string().optional().default(''),
  // Comma-separated origins allowed to POST the public landing contact form.
  // Use "*" only for local development.
  LANDING_ALLOWED_ORIGINS: z.string().default('https://doscientos.es,https://www.doscientos.es'),
  // Canonical landing URL used in public links generated outside a browser
  // request (for example, when rendering a diagnostic PDF on download).
  LANDING_URL: z.string().url().default('https://doscientos.es'),
  // Meta Marketing API (developers.facebook.com)
  META_APP_ID: z.string().optional().default(''),
  META_APP_SECRET: z.string().optional().default(''),
  META_VERIFY_TOKEN: z.string().optional().default(''),
  META_PAGE_ACCESS_TOKEN: z.string().optional().default(''), // Used for leads webhooks
  META_USER_ACCESS_TOKEN: z.string().optional().default(''), // Used for Marketing API (ads/insights)
  META_AD_ACCOUNT_ID: z.string().optional().default(''), // Format: act_xxxxxxxx
  META_GRAPH_API_VERSION: z.string().default('v25.0'),
  // Meta Conversions API — server-side event upload (distinct from browser Pixel)
  // Use a System User token with "ads_management" + "pixel" permissions.
  META_PIXEL_ID: z.string().optional().default(''),
  META_CAPI_ACCESS_TOKEN: z.string().optional().default(''),
  // Social Hub publishing (reuses META_PAGE_ACCESS_TOKEN + META_GRAPH_API_VERSION).
  // Instagram Business account id (ig user id) linked to the Facebook Page.
  INSTAGRAM_BUSINESS_ACCOUNT_ID: z.string().optional().default(''),
  // Facebook Page id to publish to as an independent target.
  FACEBOOK_PAGE_ID: z.string().optional().default(''),
  // Page id used by Meta Messenger Private Replies. Falls back to FACEBOOK_PAGE_ID.
  META_MESSAGING_PAGE_ID: z.string().optional().default(''),
  // GitHub App integration (bidirectional sync)
  GITHUB_APP_ID: z.string().optional().default(''),
  GITHUB_APP_PRIVATE_KEY_BASE64: z.string().optional().default(''), // RSA private key in base64
  GITHUB_WEBHOOK_SECRET: z.string().optional().default(''),
  // Installation ID por defecto (instalación de la App en la org doscientos-es).
  GITHUB_DEFAULT_INSTALLATION_ID: z.string().optional().default(''),
  // Sardà phase 1 inbound Jira sync; unset any value to disable.
  JIRA_SARDA_WEBHOOK_SECRET: z.string().optional().default(''),
  JIRA_SARDA_API_EMAIL: z.string().optional().default(''),
  JIRA_SARDA_API_TOKEN: z.string().optional().default(''),
  CAL_WEBHOOK_SECRET: z.string().optional().default(''),
  // Google Workspace service account (domain-wide delegation over doscientos.es).
  // Powers Drive backups and Calendar scheduling server-to-server, impersonating
  // GOOGLE_DRIVE_SUBJECT_EMAIL. Empty SA values = Google integration disabled.
  GOOGLE_WORKSPACE_DOMAIN: z.string().default('doscientos.es'),
  GOOGLE_SA_CLIENT_EMAIL: z.string().optional().default(''), // service-account@project.iam.gserviceaccount.com
  GOOGLE_SA_PRIVATE_KEY_BASE64: z.string().optional().default(''), // PEM private key, base64-encoded
  // @doscientos.es email the service account impersonates for Drive / Calendar ops.
  GOOGLE_DRIVE_SUBJECT_EMAIL: z.string().optional().default(''),
  // Drive backup root folders (top-level; client subfolders are auto-created inside).
  GOOGLE_DRIVE_INVOICES_FOLDER_ID: z.string().optional().default(''),
  GOOGLE_DRIVE_PROPOSALS_FOLDER_ID: z.string().optional().default(''),
  // Dedicated root folder for on-demand backups of internal documents.
  GOOGLE_DRIVE_INTERNAL_DOCS_FOLDER_ID: z.string().optional().default(''),
  // Shared Google Calendar ID for lead meetings (e.g. "doscientos.es_xxx@group.calendar.google.com").
  GOOGLE_CALENDAR_ID: z.string().optional().default(''),
  GOOGLE_SEARCH_CONSOLE_SITE_URL: z.string().optional().default(''),
  GOOGLE_ANALYTICS_PROPERTY_ID: z.string().optional().default(''),
  // Optional read-only analytics for the landing zone, never a global API key.
  CLOUDFLARE_SEO_ZONE_ID: z.string().optional().default(''),
  CLOUDFLARE_SEO_ANALYTICS_TOKEN: z.string().optional().default(''),
  // File Browser (internal backup server)
  FILEBROWSER_API_URL: z.string().url().or(z.literal('')).optional().default(''),
  FILEBROWSER_USER: z.string().optional().default(''),
  FILEBROWSER_PASSWORD: z.string().optional().default(''),
  // Backup runner — lightweight HTTP endpoint on the backup server
  BACKUP_RUNNER_URL: z.string().url().or(z.literal('')).optional().default(''),
  BACKUP_RUNNER_TOKEN: z.string().optional().default(''),
  // Dedicated connection used only to create a complete PostgreSQL dump of this
  // backoffice. It is sent directly to the trusted backup runner, never to users.
  BACKUP_DB_HOST: z.string().optional().default(''),
  BACKUP_DB_PORT: OptionalPositiveInt(5432, 65535),
  BACKUP_DB_NAME: z.string().optional().default(''),
  BACKUP_DB_USER: z.string().optional().default(''),
  BACKUP_DB_PASSWORD: z.string().optional().default(''),
  BACKUP_RETENTION_DAYS: OptionalPositiveInt(14, 90),
  // Redsys / BBVA Paygold
  REDSYS_MERCHANT_CODE: z.string().default('370475436'),
  REDSYS_TERMINAL: z.string().default('001'),
  REDSYS_CURRENCY: z.string().default('978'), // EUR
  // Empty means that Redsys payments are disabled. Never ship a merchant key
  // as a source-code default, even for the test environment.
  REDSYS_SECRET_KEY: z.string().optional().default(''),
  REDSYS_ENVIRONMENT: z.enum(['test', 'prod']).default('test'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  // Shared secret for cron/internal endpoints (n8n, Vercel Cron, etc.).
  // Set to a random string (e.g. `openssl rand -hex 32`).
  CRON_SECRET: z.string().optional().default(''),
  MENOSLIOS_BILLING_SECRET: z.string().optional().default(''),
  MENOSLIOS_BILLING_PORTAL_URL: z
    .string()
    .url()
    .regex(/^https:\/\//)
    .optional(),
  // Legacy names remain available during the transition.
  ABACO_BILLING_SECRET: z.string().optional().default(''),
  ABACO_BILLING_PORTAL_URL: z
    .string()
    .url()
    .regex(/^https:\/\//)
    .optional(),
})
