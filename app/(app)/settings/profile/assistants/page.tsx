import { PageHeader } from '@/components/layout/page-header'
import { requirePageRole } from '@/lib/auth'

import { AssistantSetup } from './assistant-setup'

export const metadata = { title: 'Conectar asistente · Ajustes · doscientos' }

export default async function AssistantsPage() {
  await requirePageRole(['owner'])
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Perfil', href: '/settings/profile' },
          { label: 'Conectar asistente' },
        ]}
        title="Conectar asistente"
        description="Consulta leads, clientes y proyectos desde tu asistente. El acceso es de solo lectura y puede incluir datos de contacto."
      />
      <AssistantSetup />
    </div>
  )
}
