import { PageHeader } from '@/components/layout/page-header'
import { MfaTotpCard } from '@/components/security/mfa-totp-card'
import { PasskeyStatusCard } from '@/components/security/passkey-status-card'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { hasRegisteredPasskey } from '@/lib/security/webauthn'
import { createServerClient } from '@/lib/supabase/server'

export const metadata = { title: 'Seguridad · Ajustes · doscientos' }
export const dynamic = 'force-dynamic'

export default async function SecuritySettingsPage() {
  const user = await requireUser()
  const canAccessVault = can(user.role, 'vault.read')
  const passkeyConfigured = await hasRegisteredPasskey(user.id)
  let vaultPasswordSet: boolean | undefined
  if (canAccessVault) {
    const supabase = await createServerClient()
    const { data } = await supabase
      .from('settings')
      .select('vault_password_hash')
      .eq('id', 1)
      .single()
    vaultPasswordSet = Boolean(data?.vault_password_hash)
  }
  const required = user.role === 'owner' || user.role === 'admin'

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Seguridad"
        description="Gestiona los factores que protegen tu cuenta y las acciones sensibles."
      />
      <MfaTotpCard required={required} />
      <PasskeyStatusCard configured={passkeyConfigured} vaultPasswordSet={vaultPasswordSet} />
    </div>
  )
}
