'use client'

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@doscientos/ui'
import { Fingerprint, KeyRound, ShieldCheck } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

import { PasskeyEnrollmentForm } from './passkey-enrollment-form'

/** Shows the account-specific passkey status without exposing credential metadata. */
export function PasskeyStatusCard({
  configured,
  vaultPasswordSet,
  setupHref,
}: {
  configured: boolean
  vaultPasswordSet?: boolean
  /** Use when this card is shown outside Security, where enrollment is managed. */
  setupHref?: string
}) {
  const [enrollment, setEnrollment] = useState<'account' | 'vault' | null>(null)
  const enrollmentLabel = configured ? 'Añadir otra passkey' : 'Configurar biometría'
  const vaultEnrollment = enrollment === 'vault'

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="rounded-md bg-primary/10 p-2 text-primary">
                {configured ? (
                  <ShieldCheck className="size-5" />
                ) : (
                  <Fingerprint className="size-5" />
                )}
              </div>
              <div>
                <CardTitle>Biometría y passkeys</CardTitle>
                <CardDescription>
                  {configured
                    ? 'Confirma acciones sensibles con una passkey. Puedes añadir otra desde el dispositivo donde quieras usarla.'
                    : 'Protege las acciones sensibles con Face ID, Windows Hello, Touch ID o el PIN del dispositivo.'}
                </CardDescription>
              </div>
            </div>
            <Badge variant={configured ? 'success' : 'neutral'} className="shrink-0">
              {configured ? 'Configurada' : 'Pendiente'}
            </Badge>
          </div>
        </CardHeader>
        {!configured || !setupHref ? (
          <CardContent className="flex flex-wrap gap-2 pt-0">
            {setupHref ? (
              <Button asChild size="sm">
                <Link href={setupHref}>
                  <Fingerprint className="size-3.5" /> {enrollmentLabel}
                </Link>
              </Button>
            ) : (
              <Button size="sm" onClick={() => setEnrollment('account')}>
                <Fingerprint className="size-3.5" /> {enrollmentLabel}
              </Button>
            )}
            {!setupHref && vaultPasswordSet !== undefined ? (
              <Button size="sm" variant="outline" onClick={() => setEnrollment('vault')}>
                <KeyRound className="size-3.5" /> Añadir passkey de la bóveda
              </Button>
            ) : null}
          </CardContent>
        ) : null}
      </Card>
      {!setupHref ? (
        <Dialog open={enrollment !== null} onOpenChange={(open) => !open && setEnrollment(null)}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>
                {vaultEnrollment ? 'Añadir passkey de la bóveda' : enrollmentLabel}
              </DialogTitle>
              <DialogDescription>
                {!vaultEnrollment
                  ? 'Confirma tu identidad con tu aplicación Authenticator. Si aún no la tienes, actívala en Verificación en dos pasos.'
                  : vaultPasswordSet
                    ? 'Confirma la contraseña maestra para autorizar esta passkey a abrir la bóveda.'
                    : 'Configura una contraseña maestra para la bóveda antes de añadir una passkey.'}
              </DialogDescription>
            </DialogHeader>
            {enrollment && (!vaultEnrollment || vaultPasswordSet) ? (
              <PasskeyEnrollmentForm
                useVaultPassword={vaultEnrollment}
                onClose={() => setEnrollment(null)}
              />
            ) : vaultEnrollment ? (
              <Button asChild>
                <Link href="/vault">Configurar contraseña maestra</Link>
              </Button>
            ) : null}
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  )
}
