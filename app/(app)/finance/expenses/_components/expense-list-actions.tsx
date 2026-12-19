'use client'

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@doscientos/ui/dialog'
import { Copy, Ellipsis, Pencil, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

import { loadExpenseEditor, removeExpense } from '../actions'

async function openEditor(id: string) {
  const [data, { ExpenseEditDialog }] = await Promise.all([
    loadExpenseEditor(id),
    import('../[id]/expense-edit-dialog'),
  ])
  return data ? { data, ExpenseEditDialog } : null
}

type Props = { id: string; vendor: string; canDelete: boolean }

export function ExpenseListActions({ id, vendor, canDelete }: Props) {
  const router = useRouter()
  const [editor, setEditor] = useState<Awaited<ReturnType<typeof openEditor>>>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function edit() {
    setError(null)
    start(async () => {
      try {
        const result = await openEditor(id)
        if (!result) setError('No se pudo abrir el gasto. Vuelve a intentarlo.')
        setEditor(result)
      } catch {
        setError('No se pudo abrir el gasto. Vuelve a intentarlo.')
      }
    })
  }
  function handleDelete() {
    setError(null)
    start(async () => {
      const result = await removeExpense({ id })
      if (result.ok) {
        setConfirmOpen(false)
        router.refresh()
      } else setError(result.error)
    })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-10 md:size-8"
            disabled={pending}
            aria-label={`Acciones de ${vendor}`}
            title={`Acciones de ${vendor}`}
          >
            <Ellipsis className="size-4" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuItem onSelect={edit}>
            <Pencil />
            Editar gasto
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={`/finance/expenses/new?from=${id}`} prefetch={false}>
              <Copy />
              Duplicar gasto
            </Link>
          </DropdownMenuItem>
          {canDelete ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  setError(null)
                  setConfirmOpen(true)
                }}
              >
                <Trash2 />
                Eliminar gasto
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      {!confirmOpen && pending ? (
        <span role="status" className="text-xs text-muted-foreground">
          Abriendo…
        </span>
      ) : null}
      {!confirmOpen && error ? (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      ) : null}
      {editor ? (
        <editor.ExpenseEditDialog
          {...editor.data}
          open
          onOpenChange={(open) => {
            if (!open) setEditor(null)
          }}
          hideTrigger
        />
      ) : null}

      {canDelete && confirmOpen ? (
        <Dialog
          open={confirmOpen}
          onOpenChange={(open) => {
            setConfirmOpen(open)
            setError(null)
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Eliminar gasto</DialogTitle>
              <DialogDescription>
                Se eliminará «{vendor}» del listado y dejará de contar en finanzas.
              </DialogDescription>
            </DialogHeader>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline" size="sm" disabled={pending}>
                  Cancelar
                </Button>
              </DialogClose>
              <Button variant="destructive" size="sm" disabled={pending} onClick={handleDelete}>
                {pending ? 'Eliminando…' : 'Eliminar'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  )
}
