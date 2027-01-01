import type { Policy, ToolMeta, ToolContext } from './core.js'
export type ConfirmationRequest = Readonly<{ id: number; tool: ToolMeta; summary: string }>
/** Connect this broker to a real dialog in the host app. It never approves automatically. */
export function createConfirmationBroker(timeoutMs = 60_000) {
  let current: ConfirmationRequest | null = null
  let nextId = 0
  let finish: ((approved: boolean) => void) | undefined
  const listeners = new Set<() => void>()
  const publish = () => {
    for (const listener of listeners) {
      try {
        listener()
      } catch {
        /* isolate UI subscribers */
      }
    }
  }
  const confirm: NonNullable<Policy['confirm']> = (request, { signal }: ToolContext) => {
    if (current || signal.aborted || !Number.isFinite(timeoutMs) || timeoutMs <= 0) return false
    return new Promise<boolean>((resolve) => {
      const abort = () => finish?.(false)
      const timer = setTimeout(abort, timeoutMs)
      finish = (approved) => {
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
        current = null
        finish = undefined
        publish()
        resolve(approved && !signal.aborted)
      }
      current = Object.freeze({ ...request, id: ++nextId })
      signal.addEventListener('abort', abort, { once: true })
      publish()
    })
  }
  return {
    confirm,
    getSnapshot: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    respond(id: number, approved: boolean) {
      if (current?.id === id) finish?.(approved === true)
    },
    dismiss() {
      finish?.(false)
    },
  }
}
