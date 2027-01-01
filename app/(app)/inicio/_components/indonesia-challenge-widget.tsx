import { CalendarDays, Check, Plane, Ticket, Trophy } from 'lucide-react'
import Image from 'next/image'

import { requireUser } from '@/lib/auth'
import {
  INDONESIA_CHALLENGE,
  type IndonesiaChallengeProposal,
  indonesiaDaysLeft,
  countIndonesiaClients,
} from '@/lib/dashboard/indonesia-challenge'
import { createAdminClient } from '@/lib/supabase/admin'
import { notDeleted } from '@/lib/supabase/filters'
import { cn } from '@/lib/utils'

const milestones = Array.from({ length: INDONESIA_CHALLENGE.target }, (_, index) => index + 1)

async function getClosedClients(now: Date) {
  // Every team member sees the same aggregate. Proposal details stay on the server.
  await requireUser()
  const supabase = createAdminClient()
  const { data, error } = await notDeleted(
    supabase
      .from('proposals')
      .select(
        'lead_id, maintenance_options, maintenance_selected_plan_id, leads!inner(assigned_to, deleted_at), proposal_items(quantity, unit_price, vat_rate, billing_cycle, discount_percent)',
      ),
  )
    .eq('leads.assigned_to', INDONESIA_CHALLENGE.memberId)
    .is('leads.deleted_at', null)
    .eq('status', 'accepted')
    .eq('currency', 'EUR')
    .gte('responded_at', INDONESIA_CHALLENGE.startsAt)
    .lt('responded_at', INDONESIA_CHALLENGE.endsBefore)
    .lte('responded_at', now.toISOString())
    .returns<IndonesiaChallengeProposal[]>()

  if (error)
    throw new Error('No se pudieron consultar los cierres del reto Indonesia', { cause: error })
  return countIndonesiaClients(data)
}

export async function IndonesiaChallengeWidget() {
  const now = new Date()
  const closed = await getClosedClients(now)
  const { target, monthlyPrice, endsBefore } = INDONESIA_CHALLENGE
  const remaining = Math.max(0, target - closed)
  const daysLeft = indonesiaDaysLeft(now)
  const deadline = endsBefore.slice(0, 10)
  const countdown = daysLeft === 1 ? 'Último día' : `${daysLeft} días restantes`
  const progress =
    remaining === 0
      ? '¡Viaje desbloqueado!'
      : remaining === 1
        ? 'Falta 1 cierre'
        : `Faltan ${remaining} cierres`

  return (
    <section
      aria-labelledby="indonesia-challenge-title"
      className="relative isolate overflow-hidden rounded-xl bg-[#122a25] text-white ring-1 ring-black/10"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-1/2 sm:block"
      >
        <Image
          src="/reto-indonesia.jpg"
          alt=""
          fill
          sizes="(min-width: 1536px) 740px, 50vw"
          className="object-cover object-center"
        />
        <div className="absolute inset-0 bg-linear-to-r from-[#122a25] via-[#122a25]/30 to-transparent" />
      </div>
      <div className="flex flex-col items-start gap-4 p-4 sm:p-5 lg:p-6">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium text-amber-200">
            <Plane className="size-4" aria-hidden />
            Reto de Gerard
          </p>
          <h2 id="indonesia-challenge-title" className="mt-1 text-2xl font-semibold tracking-tight">
            Rumbo a Indonesia
          </h2>
          <p className="mt-1 flex flex-col gap-0.5 text-sm text-emerald-50/85">
            <span>
              {target} clientes en total con la oferta de {monthlyPrice} €/mes.
            </span>
            <span>Si lo consigue, nos vamos un mes a trabajar desde Indonesia este verano.</span>
          </p>
        </div>
        <div className="w-full max-w-72">
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
            <strong className="text-lg tabular-nums">
              {closed} de {target}
            </strong>
            clientes cerrados
          </p>
          <div className="mt-2 grid grid-cols-6 gap-1.5" aria-hidden>
            {milestones.map((milestone) => {
              const filled = milestone <= closed
              const Stamp = filled ? Check : Ticket
              return (
                <span
                  key={milestone}
                  className={cn(
                    'grid h-8 place-items-center rounded-md border',
                    filled
                      ? 'border-amber-200 bg-amber-200 text-[#122a25]'
                      : 'border-dashed border-emerald-100/45 bg-white/5 text-emerald-100/70',
                  )}
                >
                  <Stamp className="size-4" />
                </span>
              )
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
          {remaining === 0 || daysLeft > 0 ? (
            <span className="flex items-center gap-1.5 font-medium text-amber-200">
              <Trophy className="size-4" aria-hidden />
              {progress}
            </span>
          ) : null}
          <span className="flex flex-wrap items-center gap-x-1.5 text-emerald-50/85">
            <CalendarDays className="size-4" aria-hidden />
            {daysLeft > 0 ? `${countdown} · Antes del` : 'Plazo cerrado ·'}{' '}
            <time dateTime={deadline}>19 de marzo</time>
          </span>
        </div>
      </div>
    </section>
  )
}
