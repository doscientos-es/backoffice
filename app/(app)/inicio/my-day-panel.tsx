'use client'

import { Inbox, ListTodo, CircleUser as UserRound } from 'lucide-react'

import { claimLead } from '@/app/(app)/leads/actions'
import { updateTaskStatus } from '@/app/(app)/tasks/actions'
import { useOptimisticRemoval } from '@/lib/hooks/use-optimistic-removal'

import { MyDayColumn } from './_components/my-day-column'
import { getMyDayLeadsCopy, isTeamScope } from './_components/my-day-copy'
import { MyDayLeadItem, MyDayTaskItem } from './_components/my-day-items'
import type { MyDayPanelProps } from './_components/my-day-types'

export type { MyDayPanelProps } from './_components/my-day-types'

/**
 * "Tu día": a personal action queue, with an admin/owner scope selector.
 */
export function MyDayPanel({
  tasks,
  myLeads,
  unassignedLeads,
  scope,
  showLeads,
  canComplete,
  canClaim,
}: MyDayPanelProps) {
  const { items: visibleTasks, remove: completeTaskOptimistic } = useOptimisticRemoval(tasks)
  const { items: visibleUnassigned, remove: claimOptimistic } =
    useOptimisticRemoval(unassignedLeads)
  const teamScope = isTeamScope(scope)
  const leadsCopy = getMyDayLeadsCopy(scope)

  return (
    <div className={showLeads ? 'grid min-w-0 gap-3 xl:grid-cols-3' : 'min-w-0'}>
      <MyDayColumn
        icon={<ListTodo className="size-4 text-primary" aria-hidden />}
        title="Tareas y recordatorios"
        count={visibleTasks.length}
        href="/tasks"
        empty="No hay tareas pendientes."
      >
        {visibleTasks.map((t) => (
          <MyDayTaskItem
            key={t.id}
            task={t}
            showAssignee={teamScope}
            onCompleteAction={
              canComplete
                ? (id) =>
                    completeTaskOptimistic(id, () =>
                      updateTaskStatus({ taskId: id, status: 'done' }),
                    )
                : undefined
            }
          />
        ))}
      </MyDayColumn>

      {showLeads ? (
        <>
          <MyDayColumn
            icon={<UserRound className="size-4 text-primary" aria-hidden />}
            title={leadsCopy.title}
            count={myLeads.length}
            href={scope.value && !teamScope ? `/leads?assignee=${scope.value}` : '/leads'}
            empty={leadsCopy.empty}
          >
            {myLeads.map((l) => (
              <MyDayLeadItem key={l.id} lead={l} showAssignee={teamScope} />
            ))}
          </MyDayColumn>

          <MyDayColumn
            icon={<Inbox className="size-4 text-primary" aria-hidden />}
            title="Leads sin asignar"
            count={visibleUnassigned.length}
            href="/leads?attention=unassigned"
            empty="Todos los leads tienen responsable."
          >
            {visibleUnassigned.map((l) => (
              <MyDayLeadItem
                key={l.id}
                lead={l}
                showAssignee={false}
                onClaimAction={
                  canClaim
                    ? (id) => claimOptimistic(id, () => claimLead({ leadId: id }))
                    : undefined
                }
              />
            ))}
          </MyDayColumn>
        </>
      ) : null}
    </div>
  )
}
