'use client'

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

type Position = { top: number; left: number }
type ScrollHistory = { positions: Map<string, Position>; target: string | null }
const Context = createContext<ScrollHistory | null>(null)

function currentView() {
  return `${location.pathname}?${new URLSearchParams(location.search)}`
}

/** The document does not scroll in this app. Keep positions only in this mounted workspace. */
export function ListScrollHistory({ children }: { children: ReactNode }) {
  const [history] = useState<ScrollHistory>(() => ({ positions: new Map(), target: null }))
  useEffect(() => {
    function pop() {
      const key = currentView()
      history.target = history.positions.has(key) ? key : null
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [history])
  return <Context.Provider value={history}>{children}</Context.Provider>
}

export function useListScroll(view: string) {
  const history = useContext(Context)
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = ref.current
    const main = element?.closest('main')
    if (!history || !element || !main) return
    const table = element.querySelector('table')?.parentElement
    const saved = history.target === view ? history.positions.get(view) : null
    const positions = history.positions
    history.target = null
    let frame: number | undefined
    if (saved) {
      const restore = () => {
        main.scrollTop = saved.top
        if (table) table.scrollLeft = saved.left
      }
      restore()
      // Column preferences can affect width and wrapping just after hydration.
      frame = requestAnimationFrame(restore)
    }
    const remember = () => {
      if (currentView() !== view || !element.isConnected) return
      if (positions.size >= 16 && !positions.has(view)) {
        const first = positions.keys().next().value
        if (first) positions.delete(first)
      }
      positions.set(view, { top: main.scrollTop, left: table?.scrollLeft ?? 0 })
    }
    main.addEventListener('scroll', remember, { passive: true })
    table?.addEventListener('scroll', remember, { passive: true })
    return () => {
      if (frame != null) cancelAnimationFrame(frame)
      main.removeEventListener('scroll', remember)
      table?.removeEventListener('scroll', remember)
    }
  }, [history, view])
  return ref
}
