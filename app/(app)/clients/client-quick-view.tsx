'use client'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  EntityDetail,
  EntityField,
  EntitySection,
} from '@doscientos/ui'
import { ArrowUpRight, Trash as Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EntityAvatar } from '@/components/ui/entity-avatar'
import { ErrorBoundary } from '@/components/ui/error-boundary'
import { relativeTime } from '@/lib/utils'

import { ClientEditDialog } from './[id]/client-edit-dialog'

export type QuickClient = {
  id: string
  name: string
  label: string | null
  logo_url: string | null
  email: string | null
  phone: string | null
  nif: string | null
  contact_person: string | null
  billing_address_street: string | null
  billing_address_zip: string | null
  billing_address_city: string | null
  billing_address_province: string | null
  billing_address_country: string | null
  notes: string | null
  updated_at: string | null
  version: number
}

export function ClientQuickView({
  client,
  canEdit = false,
  onDeleteAction,
  onCloseAction,
}: {
  client: QuickClient | null
  canEdit?: boolean
  onDeleteAction?: (id: string) => void
  onCloseAction: () => void
}) {
  if (!client) return null

  const displayName = client.label?.trim() || client.name

  const addressParts = [
    client.billing_address_street,
    [client.billing_address_zip, client.billing_address_city].filter(Boolean).join(' '),
    client.billing_address_province,
  ].filter(Boolean)
  const hasAddress = addressParts.length > 0

  return (
    <EntityDetail
      open
      onOpenChange={(open) => !open && onCloseAction()}
      title={displayName}
      status={<EntityAvatar name={displayName} logoUrl={client.logo_url} size="md" />}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          {client.nif && <Badge variant="neutral">{client.nif}</Badge>}
          <span className="tabular-nums">{relativeTime(client.updated_at)}</span>
        </span>
      }
      actions={
        <>
          {canEdit && (
            <>
              {onDeleteAction && (
                <DeleteClientInlineButton
                  clientId={client.id}
                  clientName={displayName}
                  onConfirmAction={onDeleteAction}
                />
              )}
              <ClientEditDialog
                client={client}
                trigger={
                  <Button variant="outline" size="sm" className="min-h-11 gap-1.5">
                    Editar
                  </Button>
                }
              />
            </>
          )}
          <Button asChild className="min-h-11 flex-1" size="sm" variant="outline">
            <Link href={`/clients/${client.id}`}>
              Ver detalle
              <ArrowUpRight className="size-3.5" />
            </Link>
          </Button>
        </>
      }
    >
      <ErrorBoundary>
        <EntitySection title="Contacto">
          {client.contact_person && <EntityField label="Persona" value={client.contact_person} />}
          <EntityField
            label="Email"
            value={client.email || 'Sin email'}
            href={client.email ? `mailto:${client.email}` : undefined}
            copyValue={client.email || undefined}
          />
          <EntityField
            label="Teléfono"
            value={client.phone || 'Sin teléfono'}
            href={client.phone ? `tel:${client.phone}` : undefined}
            copyValue={client.phone || undefined}
          />
        </EntitySection>
        {hasAddress && (
          <EntitySection title="Dirección de facturación">
            <p className="whitespace-pre-line text-sm">{addressParts.join('\n')}</p>
          </EntitySection>
        )}
        {client.nif && (
          <EntitySection title="Fiscal">
            <EntityField label="NIF / CIF" value={client.nif} copyValue={client.nif} />
          </EntitySection>
        )}
        {client.notes && (
          <EntitySection title="Notas">
            <p className="whitespace-pre-wrap wrap-anywhere text-sm">{client.notes}</p>
          </EntitySection>
        )}
      </ErrorBoundary>
    </EntityDetail>
  )
}

function DeleteClientInlineButton({
  clientId,
  clientName,
  onConfirmAction,
}: {
  clientId: string
  clientName: string
  onConfirmAction: (id: string) => void
}) {
  const [open, setOpen] = useState(false)

  function onConfirm() {
    setOpen(false)
    onConfirmAction(clientId)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Eliminar cliente"
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Eliminar cliente</DialogTitle>
          <DialogDescription>
            ¿Eliminar <strong>{clientName}</strong>? Podrás restaurarlo desde la base de datos.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button variant="destructive" size="sm" onClick={onConfirm}>
            Eliminar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
