import { CalendarDays } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import {
  AccountsReceivableSkeleton,
  AccountsReceivableWidget,
} from '@/components/finance/accounts-receivable-card'
import {
  MonthExpensesSkeleton,
  MonthExpensesWidget,
} from '@/components/finance/month-expenses-card'
import { PasskeyStatusCard } from '@/components/security/passkey-status-card'
import { Button } from '@/components/ui/button'
import { SectionBoundary } from '@/components/ui/error-boundary'
import { type CurrentUser, canViewFinance, requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { hasRegisteredPasskey } from '@/lib/security/webauthn'
import { getGreeting, parseDashboardRange } from '@/lib/utils/date'

import { AvisosWidget } from './_components/avisos-widget'
import { CreateMenu } from './_components/create-menu'
import { EnablePushBanner } from './_components/enable-push-banner'
import { GoalsWidget } from './_components/goals-widget'
import { IndonesiaChallengeWidget } from './_components/indonesia-challenge-widget'
import { KpiGrid } from './_components/kpi-grid'
import { getMyDayScope } from './_components/my-day-scope'
import { MyDayScopeSelector } from './_components/my-day-scope-selector'
import { MyDayWidget } from './_components/my-day-widget'
import { RangeSelector } from './_components/range-selector'
import { RevenueWidget } from './_components/revenue-widget'
import {
  AvisosWidgetSkeleton,
  KpiGridSkeleton,
  MyDayWidgetSkeleton,
  RangeSelectorSkeleton,
  RevenueWidgetSkeleton,
} from './_components/widget-skeletons'
import { ActionCenterWidget } from './action-center-widget'

export const metadata: Metadata = { title: 'Inicio · doscientos' }
export const dynamic = 'force-dynamic'

type PageProps = {
  searchParams: Promise<{ range?: string | string[]; member?: string | string[] }>
}

async function PasskeyNotice({ userId }: { userId: string }) {
  if (await hasRegisteredPasskey(userId)) return null
  return <PasskeyStatusCard configured={false} setupHref="/settings/security" />
}

async function Priorities({ user, member }: { user: CurrentUser; member?: string | string[] }) {
  const scope = await getMyDayScope({ user, member })
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Prioridades</h2>
        {scope.canViewTeam ? <MyDayScopeSelector scope={scope} /> : null}
      </div>
      <SectionBoundary
        pending={<MyDayWidgetSkeleton />}
        label="No se pudieron cargar las prioridades"
      >
        <MyDayWidget
          userId={user.id}
          scope={scope}
          showLeads={can(user.role, 'leads.read')}
          canClaim={can(user.role, 'leads.write')}
          canComplete={can(user.role, 'tasks.write')}
        />
      </SectionBoundary>
    </>
  )
}

export default async function InicioPage({ searchParams }: PageProps) {
  const [user, params] = await Promise.all([requireUser(), searchParams])
  const range = parseDashboardRange(params.range)
  const greeting = getGreeting()
  const firstName = user.name.split(' ')[0]
  const showFinance = canViewFinance(user.role)
  const showLeads = can(user.role, 'leads.read')
  const today = new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Madrid',
  }).format(new Date())

  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 pb-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance lg:text-[1.75rem]">
            {greeting}, {firstName}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground first-letter:uppercase">{today}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" asChild className="min-h-11 gap-2 bg-card sm:min-h-9">
            <Link href="/calendar" prefetch={false}>
              <CalendarDays className="size-4" aria-hidden /> Agenda
            </Link>
          </Button>
          <CreateMenu role={user.role} />
        </div>
      </header>

      <SectionBoundary pending={null} label="No se pudo cargar el reto Rumbo a Indonesia">
        <IndonesiaChallengeWidget />
      </SectionBoundary>

      <div className="flex flex-col gap-3 empty:hidden">
        <EnablePushBanner />
        <SectionBoundary pending={null} label="No se pudo consultar la llave de acceso">
          <PasskeyNotice userId={user.id} />
        </SectionBoundary>
      </div>

      <section
        id="inicio-prioridades"
        className="flex min-w-0 flex-col gap-3"
        aria-label="Prioridades"
      >
        <SectionBoundary pending={<MyDayWidgetSkeleton />} label="No se pudo cargar tu día">
          <Priorities user={user} member={params.member} />
        </SectionBoundary>
        <SectionBoundary
          pending={<AvisosWidgetSkeleton />}
          label="No se pudieron cargar los avisos"
        >
          <AvisosWidget showFinance={showFinance} />
        </SectionBoundary>
        <SectionBoundary pending={null} label="No se pudieron cargar las acciones">
          <ActionCenterWidget />
        </SectionBoundary>
      </section>

      <section className="flex min-w-0 flex-col gap-4" aria-labelledby="inicio-negocio">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="inicio-negocio" className="text-lg font-semibold tracking-tight">
              Actividad
            </h2>
            <SectionBoundary
              pending={<RangeSelectorSkeleton />}
              label="No se pudo cargar el selector"
            >
              <RangeSelector current={range} />
            </SectionBoundary>
          </div>

          <SectionBoundary
            key={range}
            pending={<KpiGridSkeleton />}
            label="No se pudieron cargar los KPIs"
          >
            <KpiGrid range={range} showFinance={showFinance} showLeads={showLeads} />
          </SectionBoundary>

          <SectionBoundary pending={null} label="No se pudieron cargar las metas">
            <GoalsWidget
              showFinance={showFinance}
              showLeads={showLeads}
              canManage={can(user.role, 'team.manage')}
            />
          </SectionBoundary>

          {showFinance ? (
            <>
              <div className="grid gap-4 lg:grid-cols-2">
                <SectionBoundary
                  pending={<AccountsReceivableSkeleton />}
                  label="No se pudo cargar el cobro pendiente"
                >
                  <AccountsReceivableWidget />
                </SectionBoundary>
                <SectionBoundary
                  pending={<MonthExpensesSkeleton />}
                  label="No se pudo cargar el gasto del mes"
                >
                  <MonthExpensesWidget />
                </SectionBoundary>
              </div>

              <SectionBoundary
                pending={<RevenueWidgetSkeleton />}
                label="No se pudieron cargar los ingresos"
              >
                <RevenueWidget range={range} />
              </SectionBoundary>
            </>
          ) : null}
        </div>
      </section>
    </div>
  )
}
