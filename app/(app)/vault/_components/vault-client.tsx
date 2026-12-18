'use client'

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@doscientos/ui'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  LoaderCircle as Loader2,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  ShieldAlert,
  Trash as Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { sileo } from 'sileo'

import { TablePagination, TableToolbar } from '@/components/layout/list-controls'
import { ListTableBody } from '@/components/layout/list-table'
import { PageHeader } from '@/components/layout/page-header'
import { useTableSettings } from '@/components/layout/table-settings'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '@/components/ui/empty-state'
import { VAULT_SERVICE_LABELS, VAULT_SERVICES, type VaultService } from '@/lib/schemas/vault'
import { cn } from '@/lib/utils'
import { filterAndSortVaultItems, type VaultListItem, type VaultSortField } from '@/lib/vault/list'

import { deleteVaultItem, lockVault, revealVaultSecret } from '../actions'
import { SetPasswordForm, UnlockForm } from './vault-dialogs'
import { VaultItemForm } from './vault-item-dialog'

type VaultItem = VaultListItem
type Client = { id: string; name: string }
type Dialog_ = 'add' | 'edit' | 'unlock' | 'setPassword' | null
type SortField = VaultSortField

const PAGE_SIZE = 20

const SERVICE_COLORS: Record<string, string> = {
  hosting: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  domain: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
  cms: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
  database: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  api: 'bg-pink-500/10 text-pink-600 dark:text-pink-400',
  email: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
  ssh: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  vpn: 'bg-teal-500/10 text-teal-600 dark:text-teal-400',
  other: 'bg-muted text-muted-foreground',
}

export function VaultClient({
  items,
  passwordSet,
  unlocked,
  passkeyConfigured,
  clients,
  isAdmin,
}: {
  items: VaultItem[]
  passwordSet: boolean
  unlocked: boolean
  passkeyConfigured: boolean
  clients: Client[]
  isAdmin: boolean
}) {
  const [dialog, setDialog] = useState<Dialog_>(null)
  const [editItem, setEditItem] = useState<VaultItem | null>(null)
  const [pendingEditItem, setPendingEditItem] = useState<VaultItem | null>(null)
  const [pendingRevealItem, setPendingRevealItem] = useState<VaultItem | null>(null)
  const [localUnlocked, setLocalUnlocked] = useState(unlocked)
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [revealingId, setRevealingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [, startTransition] = useTransition()
  // ── filters / sort / pagination ────────────────────────────────────────────
  const [search, setSearch] = useState('')
  const [serviceFilter, setServiceFilter] = useState('')
  const [sensitiveFilter, setSensitiveFilter] = useState<'' | 'sensitive' | 'public'>('')
  const [clientFilter, setClientFilter] = useState('')
  const [sortField, setSortField] = useState<SortField>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [page, setPage] = useState(1)

  const hasActiveFilters = !!(search || serviceFilter || sensitiveFilter || clientFilter)
  const columns = [
    { key: 'name', label: 'Nombre', sortKey: 'name' },
    { key: 'service', label: 'Servicio', sortKey: 'service' },
    { key: 'username', label: 'Usuario' },
    { key: 'secret', label: 'Secreto' },
    { key: 'expires_at', label: 'Caduca', sortKey: 'expires_at' },
  ]
  const settings = useTableSettings('vault', columns)
  const hiddenSort = settings.visible.some((column) => column.sortKey === sortField)
    ? null
    : columns.find((column) => column.sortKey === sortField)
  const criteria: Record<string, string> = {
    service: serviceFilter,
    type: sensitiveFilter,
    client: clientFilter,
  }

  function clearFilters() {
    setSearch('')
    setServiceFilter('')
    setSensitiveFilter('')
    setClientFilter('')
  }

  // Reset to page 1 whenever filters / sort change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: filters/sort are intentional triggers; the effect only resets pagination
  useEffect(() => {
    setPage(1)
  }, [search, serviceFilter, sensitiveFilter, clientFilter, sortField, sortDir])

  const filtered = useMemo(
    () =>
      filterAndSortVaultItems(items, {
        search,
        service: serviceFilter,
        sensitivity: sensitiveFilter,
        clientId: clientFilter,
        sortField,
        sortDirection: sortDir,
      }),
    [items, search, serviceFilter, sensitiveFilter, clientFilter, sortField, sortDir],
  )

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  // Auto-reveal non-sensitive items on mount — no reason to hide them.
  // biome-ignore lint/correctness/useExhaustiveDependencies: items is used on mount to reveal non-sensitive secrets
  useEffect(() => {
    const nonSensitive = items.filter((i) => !i.is_sensitive)
    if (nonSensitive.length === 0) return
    startTransition(async () => {
      const results = await Promise.all(
        nonSensitive.map((item) => revealVaultSecret({ id: item.id })),
      )
      setRevealed((rv) => {
        const next = { ...rv }
        results.forEach((r, idx) => {
          if (r.ok && 'secret' in r) next[nonSensitive[idx]!.id] = r.secret as string
        })
        return next
      })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function openEdit(item: VaultItem) {
    if (!isAdmin) return
    if (item.is_sensitive && !localUnlocked) {
      setPendingEditItem(item)
      setDialog('unlock')
      return
    }
    setEditItem(item)
    setDialog('edit')
  }

  function handleUnlockSuccess() {
    setLocalUnlocked(true)
    if (pendingEditItem) {
      setEditItem(pendingEditItem)
      setPendingEditItem(null)
      setDialog('edit')
      return
    }
    if (pendingRevealItem) {
      const item = pendingRevealItem
      setPendingRevealItem(null)
      setDialog(null)
      setRevealingId(item.id)
      startTransition(async () => {
        const r = await revealVaultSecret({ id: item.id })
        if (r.ok && 'secret' in r) {
          setRevealed((rv) => ({ ...rv, [item.id]: r.secret as string }))
        } else {
          sileo.error({ title: 'error' in r ? r.error : 'No se pudo revelar el secreto' })
        }
        setRevealingId(null)
      })
    }
  }

  function handleReveal(item: VaultItem) {
    if (revealed[item.id]) {
      setRevealed((r) => {
        const n = { ...r }
        delete n[item.id]
        return n
      })
      return
    }
    if (item.is_sensitive && !localUnlocked) {
      setPendingRevealItem(item)
      setDialog('unlock')
      return
    }
    setRevealingId(item.id)
    startTransition(async () => {
      const r = await revealVaultSecret({ id: item.id })
      if (r.ok && 'secret' in r) {
        setRevealed((rv) => ({ ...rv, [item.id]: r.secret as string }))
      } else {
        sileo.error({ title: 'error' in r ? r.error : 'No se pudo revelar el secreto' })
      }
      setRevealingId(null)
    })
  }

  async function handleCopy(item: VaultItem) {
    const secret = revealed[item.id]
    if (!secret) return
    try {
      await navigator.clipboard.writeText(secret)
      setCopiedId(item.id)
      sileo.success({ title: 'Copiado al portapapeles' })
      setTimeout(() => setCopiedId((c) => (c === item.id ? null : c)), 1500)
    } catch {
      sileo.error({ title: 'No se pudo copiar' })
    }
  }

  function handleDelete(id: string) {
    if (!confirm('¿Eliminar esta credencial? Esta acción no se puede deshacer.')) return
    startTransition(async () => {
      await deleteVaultItem({ id })
    })
  }

  async function handleLock() {
    await lockVault()
    window.location.reload()
  }

  const expiresLabel = (d: string | null) => {
    if (!d) return null
    const diff = Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000)
    if (diff < 0)
      return (
        <Badge variant="destructive" className="px-1 text-[10px]">
          Caducado
        </Badge>
      )
    if (diff <= 30)
      return (
        <Badge variant="warning" className="px-1 text-[10px]">
          {diff}d
        </Badge>
      )
    return (
      <Badge variant="neutral" className="px-1 text-[10px]">
        {d}
      </Badge>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Bóveda"
        description="Credenciales y secretos de clientes, cifrados con AES-256-GCM."
        actions={
          <div className="flex items-center gap-2">
            {passwordSet ? (
              localUnlocked ? (
                <Button variant="outline" size="sm" onClick={handleLock}>
                  <LockOpen className="size-3.5" /> Bloquear
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => setDialog('unlock')}>
                  <Lock className="size-3.5" /> Desbloquear
                </Button>
              )
            ) : (
              <Button variant="outline" size="sm" onClick={() => setDialog('setPassword')}>
                <ShieldAlert className="size-3.5" /> Activar contraseña
              </Button>
            )}
            {isAdmin && (
              <Button size="sm" onClick={() => setDialog('add')}>
                <Plus className="size-3.5" /> Añadir
              </Button>
            )}
          </div>
        }
      />

      {passwordSet && !localUnlocked && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
          <Lock className="size-4 shrink-0" />
          <span>
            Los secretos sensibles están ocultos.{' '}
            <button
              type="button"
              className="underline hover:no-underline"
              onClick={() => setDialog('unlock')}
            >
              Desbloquear bóveda
            </button>
          </span>
        </div>
      )}

      <Card className="gap-0 py-0">
        <CardContent className="px-0">
          <TableToolbar
            query={search}
            onQuery={setSearch}
            searchPlaceholder="Buscar nombre, usuario…"
            className="rounded-none border-x-0 border-t-0"
            filters={[
              {
                key: 'service',
                label: 'Servicio',
                options: VAULT_SERVICES.map((service) => ({
                  value: service,
                  label: VAULT_SERVICE_LABELS[service],
                })),
              },
              {
                key: 'type',
                label: 'Tipo',
                options: [
                  { value: 'sensitive', label: 'Sensibles' },
                  { value: 'public', label: 'No sensibles' },
                ],
              },
              ...(clients.length
                ? [
                    {
                      key: 'client',
                      label: 'Cliente',
                      searchable: true,
                      options: clients.map((c) => ({ value: c.id, label: c.name })),
                    },
                  ]
                : []),
            ]}
            getValue={(key) => criteria[key] ?? ''}
            onFilter={(key, value) => {
              if (key === 'service') setServiceFilter(value)
              if (key === 'type')
                setSensitiveFilter(value === 'sensitive' || value === 'public' ? value : '')
              if (key === 'client') setClientFilter(value)
            }}
            onClear={clearFilters}
            hasActiveFilters={hasActiveFilters}
            settings={settings.control}
            sortHint={
              hiddenSort ? (
                <span className="text-xs text-muted-foreground">
                  Orden por {hiddenSort.label} · {sortDir === 'asc' ? 'ascendente' : 'descendente'}
                </span>
              ) : null
            }
          />

          {/* ── Table ── */}
          {items.length === 0 ? (
            <Empty className="border-0 py-10">
              <EmptyHeader>
                <EmptyTitle>Sin credenciales aún</EmptyTitle>
              </EmptyHeader>
              {isAdmin ? (
                <EmptyContent>
                  <Button size="sm" onClick={() => setDialog('add')}>
                    <Plus className="size-3.5" /> Añadir primera credencial
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          ) : paged.length === 0 ? (
            <Empty className="border-0 py-10">
              <EmptyHeader>
                <EmptyTitle>Sin coincidencias</EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Limpiar filtros
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <ListTableBody
              title="Credenciales"
              columns={settings.visible}
              allColumns={columns}
              compact={settings.compact}
              sortState={{ sort: sortField, dir: sortDir }}
              onSort={(field, dir) => {
                setSortField(field as SortField)
                setSortDir(dir)
                setPage(1)
              }}
              rows={paged.map((item) => {
                const isRevealed = !!revealed[item.id]
                const isRevealing = revealingId === item.id
                const isCopied = copiedId === item.id
                return {
                  id: item.id,
                  cells: {
                    name: {
                      content: (
                        <span className="flex items-center gap-1.5">
                          {item.name}
                          {item.is_sensitive && (
                            <Lock className="size-3 shrink-0 text-muted-foreground/60" />
                          )}
                        </span>
                      ),
                    },
                    service: {
                      content: (
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-xs font-medium',
                            SERVICE_COLORS[item.service] ?? SERVICE_COLORS.other,
                          )}
                        >
                          {VAULT_SERVICE_LABELS[item.service as VaultService] ?? item.service}
                        </span>
                      ),
                    },
                    username: {
                      content: item.username ? (
                        <span className="font-mono text-xs">{item.username}</span>
                      ) : null,
                    },
                    secret: {
                      content: (
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'font-mono text-xs',
                              isRevealed
                                ? 'text-foreground select-all'
                                : 'tracking-widest text-muted-foreground',
                            )}
                          >
                            {isRevealed ? revealed[item.id] : '••••••••'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleReveal(item)}
                            disabled={isRevealing}
                            aria-busy={isRevealing}
                            className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground md:size-8"
                            aria-label={
                              isRevealing ? 'Revelando…' : isRevealed ? 'Ocultar' : 'Revelar'
                            }
                          >
                            {isRevealing ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : isRevealed ? (
                              <EyeOff className="size-3.5" />
                            ) : (
                              <Eye className="size-3.5" />
                            )}
                          </button>
                          {isRevealed && (
                            <button
                              type="button"
                              onClick={() => handleCopy(item)}
                              className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground md:size-8"
                              aria-label={isCopied ? 'Copiado' : 'Copiar'}
                            >
                              {isCopied ? (
                                <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="size-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      ),
                    },
                    expires_at: { content: expiresLabel(item.expires_at) },
                  },
                  rowActions: isAdmin ? (
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openEdit(item)}
                        aria-label={`Editar ${item.name}`}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleDelete(item.id)}
                        aria-label={`Eliminar ${item.name}`}
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  ) : null,
                }
              })}
            />
          )}
          {filtered.length > 0 ? (
            <TablePagination
              page={currentPage}
              pageSize={PAGE_SIZE}
              total={filtered.length}
              go={setPage}
            />
          ) : null}
        </CardContent>
      </Card>

      {/* Add / Edit */}
      <Dialog
        open={dialog === 'add' || dialog === 'edit'}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {dialog === 'edit' ? 'Editar credencial' : 'Nueva credencial'}
            </DialogTitle>
            <DialogDescription>
              Los secretos se cifran con AES-256-GCM antes de guardarse.
            </DialogDescription>
          </DialogHeader>
          <VaultItemForm
            item={editItem ?? undefined}
            clients={clients}
            onClose={() => setDialog(null)}
          />
        </DialogContent>
      </Dialog>

      {/* Unlock */}
      <Dialog open={dialog === 'unlock'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Desbloquear bóveda</DialogTitle>
            <DialogDescription>
              Introduce la contraseña maestra para acceder a los secretos sensibles. La sesión dura
              4 horas.
            </DialogDescription>
          </DialogHeader>
          <UnlockForm
            passkeyConfigured={passkeyConfigured}
            onClose={() => setDialog(null)}
            onSuccess={handleUnlockSuccess}
          />
        </DialogContent>
      </Dialog>

      {/* Set password */}
      <Dialog open={dialog === 'setPassword'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {passwordSet ? 'Cambiar contraseña maestra' : 'Activar protección maestra'}
            </DialogTitle>
            <DialogDescription>
              {passwordSet
                ? 'Verifica la contraseña actual antes de cambiarla.'
                : 'Define una contraseña para proteger los secretos sensibles. No se puede recuperar si la pierdes.'}
            </DialogDescription>
          </DialogHeader>
          <SetPasswordForm hasPassword={passwordSet} onClose={() => setDialog(null)} />
        </DialogContent>
      </Dialog>
    </div>
  )
}
