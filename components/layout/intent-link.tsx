'use client'

import Link from 'next/link'
import { type ComponentProps, useEffect, useRef, useState } from 'react'

type Props = Omit<ComponentProps<typeof Link>, 'prefetch'>

/** Enable Next's partial prefetch only after the pointer or focus has settled on this destination. */
export function IntentLink({ onPointerEnter, onPointerLeave, onFocus, onBlur, ...props }: Props) {
  const [ready, setReady] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  function prepare() {
    if (ready || timer.current || props['aria-current'] === 'page') return
    const network = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    if (network?.saveData) return
    timer.current = setTimeout(() => {
      timer.current = null
      setReady(true)
    }, 140)
  }
  function cancel() {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (ready) setReady(false)
  }
  return (
    <Link
      {...props}
      prefetch={ready ? null : false}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch') prepare()
        onPointerEnter?.(event)
      }}
      onPointerLeave={(event) => {
        cancel()
        onPointerLeave?.(event)
      }}
      onFocus={(event) => {
        prepare()
        onFocus?.(event)
      }}
      onBlur={(event) => {
        cancel()
        onBlur?.(event)
      }}
    />
  )
}
