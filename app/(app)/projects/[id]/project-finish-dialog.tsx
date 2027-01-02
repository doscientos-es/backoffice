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
import { CircleCheck, RotateCcw } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { sileo } from 'sileo'

import { Button } from '@/components/ui/button'
import { FormFeedback, useFormFeedback } from '@/components/ui/form-feedback'

import { setProjectFinished } from '../actions'

export function ProjectFinishDialog({
  projectId,
  version,
  finished,
  unpaidInvoices,
}: {
  projectId: string
  version: number
  finished: boolean
  unpaidInvoices: number
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const feedback = useFormFeedback()
  const label = finished ? 'Reabrir proyecto' : 'Finalizar proyecto'
  const Icon = finished ? RotateCcw : CircleCheck

  function close() {
    setOpen(false)
    feedback.reset()
  }

  async function onConfirm() {
    feedback.setPending()
    const result = await setProjectFinished({
      id: projectId,
      expectedVersion: version,
      finished: !finished,
    })
    if (!result.ok) {
      feedback.setError(result.error)
      if (result.code === 'conflict') router.refresh()
      return
    }

    close()
    sileo.success({ title: finished ? 'Proyecto reabierto' : 'Proyecto finalizado' })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (feedback.pending) return
        if (next) setOpen(true)
        else close()
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          <Icon className="size-4" aria-hidden />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" showCloseButton={!feedback.pending}>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            {finished
              ? 'El proyecto volverá a estar activo y aparecerá entre los proyectos sin finalizar.'
              : 'Al confirmar, indicas que el desarrollo ha terminado y que las facturas del desarrollo se han cobrado. Podrás seguir gestionando el mantenimiento desde este proyecto.'}
          </DialogDescription>
        </DialogHeader>
        {!finished && unpaidInvoices > 0 && (
          <p className="rounded-md bg-warning/10 px-3 py-2 text-sm text-foreground">
            {unpaidInvoices === 1
              ? 'Hay una factura pendiente de cobro asociada a este proyecto.'
              : `Hay ${unpaidInvoices} facturas pendientes de cobro asociadas a este proyecto.`}
          </p>
        )}
        <FormFeedback state={feedback.state} pendingLabel="Guardando…" />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={feedback.pending} onClick={close}>
            Cancelar
          </Button>
          <Button type="button" disabled={feedback.pending} onClick={onConfirm}>
            {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
