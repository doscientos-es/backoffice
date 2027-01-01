'use client'

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@doscientos/ui'
import { Fingerprint, ShieldCheck } from 'lucide-react'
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
  const [enrolling, setEnrolling] = useState(false)
  const enrollmentLabel = configured ? 'Añadir otra passkey' : 'Configurar biometría'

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
          <CardContent className="pt-0">
            {setupHref ? (
              <Button asChild size="sm">
                <Link href={setupHref}>
                  <Fingerprint className="size-3.5" /> {enrollmentLabel}
                </Link>
              </Button>
            ) : (
              <Button size="sm" onClick={() => setEnrolling(true)}>
                <Fingerprint className="size-3.5" /> {enrollmentLabel}
              </Button>
            )}
          </CardContent>
        ) : null}
      </Card>
      {!setupHref ? (
        <Dialog open={enrolling} onOpenChange={setEnrolling}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>{enrollmentLabel}</DialogTitle>
              <DialogDescription>
                {vaultPasswordSet
                  ? 'Confirma tu contraseña maestra antes de registrar la passkey de este dispositivo.'
                  : 'Configura una contraseña maestra para la bóveda antes de añadir una passkey.'}
              </DialogDescription>
            </DialogHeader>
            {vaultPasswordSet ? (
              <PasskeyEnrollmentForm onClose={() => setEnrolling(false)} />
            ) : (
              <Button asChild>
                <Link href="/vault">Configurar contraseña maestra</Link>
              </Button>
            )}
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  )
}
