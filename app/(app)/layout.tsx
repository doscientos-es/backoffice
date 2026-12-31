import Link from 'next/link'

import { Logo } from '@/components/branding'
import { CallReminderWatcher } from '@/components/layout/call-reminder-watcher'
import { CommandPaletteLoader } from '@/components/layout/command-palette-loader'
import { CommandPaletteTrigger } from '@/components/layout/command-palette-trigger'
import { KeyboardShortcuts } from '@/components/layout/keyboard-shortcuts'
import { MobileNav } from '@/components/layout/mobile-nav'
import { MobileTabBar } from '@/components/layout/mobile-tab-bar'
import { NavProgress } from '@/components/layout/nav-progress'
import { ShortcutsDialog } from '@/components/layout/shortcuts-dialog'
import { Sidebar } from '@/components/layout/sidebar'
import { TablePreferences } from '@/components/layout/table-settings'
import { AssistantSessionProvider } from '@/components/leads/assistant-session-provider'
import { PwaInstallPrompt } from '@/components/pwa-install-prompt'
import { MfaSessionGate } from '@/components/security/mfa-session-gate'
import { WebMcpPilotTools } from '@/components/webmcp/pilot-tools'
import { hasMfaAccess, requireUser } from '@/lib/auth'

export default async function AppLayout({
  children,
  modal,
}: {
  children: React.ReactNode
  modal: React.ReactNode
}) {
  const user = await requireUser()
  const mfaVerified =
    user.role === 'owner' || user.role === 'admin' ? await hasMfaAccess(user.id) : true

  return (
    <AssistantSessionProvider
      user={{ id: user.id, role: user.role, accessScope: user.accessScope }}
    >
      <div className="app-shell flex h-dvh overflow-hidden bg-background">
        <a
          href="#app-main"
          className="sr-only z-[100] rounded-md bg-card px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Saltar al contenido
        </a>
        <Sidebar user={user} />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="app-mobile-header h-14 shrink-0 items-center gap-2 border-b border-border/60 px-3">
            <MobileNav user={user} />
            <Link
              href="/inicio"
              aria-label="doscientos · Inicio"
              className="inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Logo size="sm" />
            </Link>
            <CommandPaletteTrigger variant="icon" className="ml-auto" />
          </header>
          <main
            id="app-main"
            tabIndex={-1}
            className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-background px-3 py-3 md:px-6 md:py-6 lg:px-8"
          >
            <TablePreferences userId={user.id}>{children}</TablePreferences>
          </main>
        </div>
        <MobileTabBar user={user} />
        {modal}
        <NavProgress />
        <CommandPaletteLoader role={user.role} />
        <KeyboardShortcuts />
        <ShortcutsDialog />
        <CallReminderWatcher />
        <MfaSessionGate memberRole={user.role} mfaVerified={mfaVerified} />
        <PwaInstallPrompt />
        {process.env.WEBMCP_PILOT === 'true' && mfaVerified ? (
          <WebMcpPilotTools key={user.id} userId={user.id} memberRole={user.role} />
        ) : null}
      </div>
    </AssistantSessionProvider>
  )
}
