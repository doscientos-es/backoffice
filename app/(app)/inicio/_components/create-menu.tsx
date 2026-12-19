'use client'

import {
  ChevronDown,
  FileText,
  FolderPlus,
  ListTodo,
  Plus,
  ReceiptText,
  UserPlus,
} from 'lucide-react'
import Link from 'next/link'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { MemberRole } from '@/lib/auth'
import { can, canCreateProject } from '@/lib/permissions'

const destinations = [
  { href: '/tasks/new', label: 'Tarea', icon: ListTodo, permission: 'tasks.write' },
  { href: '/leads/new', label: 'Lead', icon: UserPlus, permission: 'leads.write' },
  { href: '/proposals/new', label: 'Propuesta', icon: FileText, permission: 'proposals.write' },
  { href: '/projects/new', label: 'Proyecto', icon: FolderPlus, permission: 'projects.write' },
  { href: '/finance/expenses/new', label: 'Gasto', icon: ReceiptText, permission: 'finance.write' },
] as const

export function CreateMenu({ role }: { role: MemberRole }) {
  const actions = destinations.filter((action) =>
    action.href === '/projects/new' ? canCreateProject(role) : can(role, action.permission),
  )
  if (!actions.length) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" className="min-h-11 gap-2 sm:min-h-9">
          <Plus className="size-4" aria-hidden /> Crear{' '}
          <ChevronDown className="size-3.5" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {actions.map(({ href, label, icon: Icon }) => (
          <DropdownMenuItem key={href} asChild>
            <Link
              href={href}
              prefetch={false}
              className="flex min-h-11 items-center gap-2.5 sm:min-h-9"
            >
              <Icon className="size-4 text-muted-foreground" aria-hidden />
              {label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
