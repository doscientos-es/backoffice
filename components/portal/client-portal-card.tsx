import { updateClientPortalAccess } from '@/app/(app)/clients/actions'
import { CopyPortalLink } from '@/components/portal/copy-portal-link'
import { PortalAccessControls } from '@/components/portal/portal-access-controls'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { createServerClient } from '@/lib/supabase/server'

/**
 * Team-side control for the shared client area: the single private link that
 * gathers a client's projects, proposals, invoices, NDAs and shared files.
 * Used on both the client page and the lead page (converted leads redirect
 * there), so the link is reachable from wherever the team opens the client.
 */
export async function ClientPortalCard({
  clientId,
  canEdit,
}: {
  clientId: string
  canEdit: boolean
}) {
  const supabase = await createServerClient()
  const { data: client } = await supabase
    .from('clients')
    .select('id, portal_token, is_client_visible, portal_password_hash')
    .eq('id', clientId)
    .is('deleted_at', null)
    .maybeSingle()
  if (!client?.portal_token) return null

  return (
    <Card className={!client.is_client_visible ? 'border-primary/30 shadow-sm' : undefined}>
      <CardHeader>
        <CardTitle>Área de cliente</CardTitle>
        <CardDescription>
          Un único enlace con sus proyectos, propuestas, facturas, NDAs y archivos compartidos. Solo
          aparece lo que esté marcado como visible para el cliente.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-2">
        <CopyPortalLink
          path={`/p/client/${client.portal_token as string}`}
          label="Enlace del área de cliente"
        />
        {canEdit ? (
          <PortalAccessControls
            id={client.id as string}
            initialVisible={client.is_client_visible === true}
            hasPassword={Boolean(client.portal_password_hash)}
            action={updateClientPortalAccess}
          />
        ) : null}
      </CardContent>
    </Card>
  )
}
