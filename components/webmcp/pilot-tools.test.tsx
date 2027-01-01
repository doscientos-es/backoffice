import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { WebMcpPilotTools } from './pilot-tools'

const mocks = vi.hoisted(() => ({ push: vi.fn(), authorize: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/lib/webmcp/authorize', () => ({ authorizeWebMcp: mocks.authorize }))
type Tool = {
  name: string
  execute: (
    input: unknown,
    context: { signal: AbortSignal },
  ) => Promise<{ isError?: boolean; content: { text: string }[] }>
}
const tools = new Map<string, Tool>()
const registerTool = vi.fn(async (tool: Tool, { signal }: { signal: AbortSignal }) => {
  tools.set(tool.name, tool)
  signal.addEventListener('abort', () => tools.delete(tool.name), { once: true })
})
function installBrowser() {
  Object.defineProperty(document, 'modelContext', { configurable: true, value: { registerTool } })
}
const userId = 'c0d0e000-0000-4000-8000-000000000001'
function invoke(name: string, input: unknown, signal = new AbortController().signal) {
  const tool = tools.get(name)
  if (!tool) throw new Error(`Missing tool ${name}`)
  return tool.execute(input, { signal })
}
beforeEach(() => {
  installBrowser()
  mocks.authorize.mockResolvedValue([{ href: '/leads', label: 'Leads' }])
})
afterEach(() => {
  cleanup()
  tools.clear()
  vi.clearAllMocks()
  Reflect.deleteProperty(document, 'modelContext')
})

describe('WebMCP with native adapter and simulated browser registry', () => {
  it('registers five tools, then cleans up on unmount', async () => {
    const view = render(<WebMcpPilotTools userId={userId} memberRole="owner" />)
    await waitFor(() => expect(tools.size).toBe(5))
    view.unmount()
    expect(tools.size).toBe(0)
  })
  it('registers four tools for delivery', async () => {
    render(<WebMcpPilotTools userId={userId} memberRole="delivery" />)
    await waitFor(() => expect(tools.size).toBe(4))
    expect(tools.has('filter_leads')).toBe(false)
  })
  it('does not navigate on invalid data or a denied session', async () => {
    render(<WebMcpPilotTools userId={userId} memberRole="owner" />)
    await waitFor(() => expect(tools.size).toBe(5))
    expect((await invoke('open_section', { section: '/vault' })).isError).toBe(true)
    expect(mocks.authorize).not.toHaveBeenCalled()
    mocks.authorize.mockResolvedValue(null)
    expect((await invoke('filter_leads', { status: 'new' })).isError).toBe(true)
    expect(mocks.push).not.toHaveBeenCalled()
  })
  it('calls actual router and returns a request, never claiming the page loaded', async () => {
    render(<WebMcpPilotTools userId={userId} memberRole="owner" />)
    await waitFor(() => expect(tools.size).toBe(5))
    const cases = [
      ['open_section', { section: '/calendar' }, '/calendar'],
      [
        'filter_leads',
        { status: 'new', attention: 'urgent' },
        '/leads?view=list&status=new&attention=urgent',
      ],
      ['filter_projects', { status: 'active' }, '/projects?status=active'],
      [
        'filter_tasks',
        { status: 'todo', priority: 'urgent', blocked: true },
        '/tasks?view=list&status=todo&priority=urgent&blocked=yes',
      ],
    ] as const
    for (const [name, input, href] of cases) {
      const result = await invoke(name, input)
      expect(result.isError).not.toBe(true)
      expect(JSON.parse(result.content[0]!.text).status).toBe('navigation_requested')
      expect(mocks.push).toHaveBeenLastCalledWith(href)
    }
    const result = await invoke('list_sections', {})
    expect(JSON.parse(result.content[0]!.text)).toEqual([{ href: '/leads', label: 'Leads' }])
    expect(mocks.push).toHaveBeenCalledTimes(4)
  })
  it('does not navigate after cancellation while authorization is in flight', async () => {
    let release!: (value: unknown) => void
    mocks.authorize.mockReturnValue(
      new Promise((resolve) => {
        release = resolve
      }),
    )
    render(<WebMcpPilotTools userId={userId} memberRole="owner" />)
    await waitFor(() => expect(tools.size).toBe(5))
    const controller = new AbortController()
    const pending = invoke('open_section', { section: '/inicio' }, controller.signal)
    controller.abort()
    release([{ href: '/inicio', label: 'Inicio' }])
    expect((await pending).isError).toBe(true)
    expect(mocks.push).not.toHaveBeenCalled()
  })
  it('removes a lead tool on role downgrade and leaves other tools available', async () => {
    const view = render(<WebMcpPilotTools userId={userId} memberRole="owner" />)
    await waitFor(() => expect(tools.size).toBe(5))
    view.rerender(<WebMcpPilotTools userId={userId} memberRole="delivery" />)
    await waitFor(() => expect(tools.size).toBe(4))
    expect(tools.has('filter_leads')).toBe(false)
  })
  it('redacts internal authorization errors', async () => {
    mocks.authorize.mockRejectedValue(new Error('private database detail'))
    render(<WebMcpPilotTools userId={userId} memberRole="owner" />)
    await waitFor(() => expect(tools.size).toBe(5))
    const result = await invoke('filter_tasks', {})
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).not.toContain('private database detail')
    expect(mocks.push).not.toHaveBeenCalled()
  })
  it('remains a no-op on unsupported browsers', async () => {
    Reflect.deleteProperty(document, 'modelContext')
    const view = render(<WebMcpPilotTools userId={userId} memberRole="owner" />)
    await act(async () => {})
    expect(registerTool).not.toHaveBeenCalled()
    view.unmount()
  })
})
