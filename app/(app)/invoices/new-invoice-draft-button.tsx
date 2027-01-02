'use client'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@doscientos/ui'
import { Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { INVOICE_TITLE_MAX_LENGTH } from '@/lib/schemas/invoice'

import { createInvoiceDraft } from './actions'

export function NewInvoiceDraftButton({
  clients,
}: {
  clients: { value: string; label: string }[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const request = useRef<{ id: string; clientId: string; title: string } | null>(null)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        setOpen(next)
        setError(null)
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden /> Nuevo borrador
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Nuevo borrador</DialogTitle>
          <DialogDescription>Elige el cliente y añade un nombre para la factura.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            const clientId = String(form.get('clientId') ?? '')
            const title = String(form.get('title') ?? '').trim()
            if (request.current?.clientId !== clientId || request.current?.title !== title) {
              request.current = { id: crypto.randomUUID(), clientId, title }
            }
            const input = request.current
            startTransition(async () => {
              const result = await createInvoiceDraft(input)
              if (!result.ok) {
                setError(result.error)
                return
              }
              request.current = null
              setOpen(false)
              router.push(`/invoices/${result.id}/edit`)
            })
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="draft-client">Cliente</Label>
            <select
              id="draft-client"
              name="clientId"
              required
              defaultValue=""
              disabled={pending}
              className="border-input h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="" disabled>
                Selecciona un cliente
              </option>
              {clients.map((client) => (
                <option key={client.value} value={client.value}>
                  {client.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="draft-title">Nombre de la factura</Label>
            <Input
              id="draft-title"
              name="title"
              required
              maxLength={INVOICE_TITLE_MAX_LENGTH}
              disabled={pending}
            />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="submit" disabled={pending || !clients.length}>
              {pending ? 'Creando…' : 'Crear y editar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
