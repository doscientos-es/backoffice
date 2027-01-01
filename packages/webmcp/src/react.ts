'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'

import { getModelContext, mountTools } from './browser.js'
import type { createConfirmationBroker } from './confirmation.js'
import type { Policy, Tool } from './core.js'

export type WebMCPState = { supported: boolean; registered: boolean; error: Error | null }
/** Memoize tools and policy. Changing either, disabling or switching session removes the previous registry. */
export function useWebMCPTools(options: {
  tools: readonly Tool[]
  policy: Policy
  enabled?: boolean
  sessionKey: string
}): WebMCPState {
  const { tools, policy, enabled, sessionKey } = options
  const [state, setState] = useState<WebMCPState>({
    supported: false,
    registered: false,
    error: null,
  })
  // biome-ignore lint/correctness/useExhaustiveDependencies: sessionKey explicitly revokes previous registration
  useEffect(() => {
    let alive = true
    let mounted: ReturnType<typeof mountTools> | undefined
    let timer: ReturnType<typeof setInterval> | undefined
    let attempts = 0
    setState({ supported: !!getModelContext(), registered: false, error: null })
    const register = () => {
      const context = getModelContext()
      if (!context) return false
      mounted = mountTools({ tools, policy, enabled: true, context })
      mounted.ready.then(
        (registered) => {
          if (alive) setState({ supported: true, registered, error: null })
        },
        () => {
          if (alive)
            setState({
              supported: true,
              registered: false,
              error: new Error('WebMCP registration failed.'),
            })
        },
      )
      return true
    }
    if (enabled === true && !register()) {
      timer = setInterval(() => {
        if (register() || ++attempts >= 20) clearInterval(timer)
      }, 500)
    }
    return () => {
      alive = false
      clearInterval(timer)
      mounted?.dispose()
    }
  }, [tools, policy, enabled, sessionKey])
  return state
}
export function WebMCPTools(options: Parameters<typeof useWebMCPTools>[0]) {
  useWebMCPTools(options)
  return null
}

/** Renders no UI; the host must present the exact summary and let the human approve or deny. */
export function useWebMCPConfirmation(broker: ReturnType<typeof createConfirmationBroker>) {
  const request = useSyncExternalStore(broker.subscribe, broker.getSnapshot, () => null)
  useEffect(() => () => broker.dismiss(), [broker])
  return { request, respond: broker.respond }
}
