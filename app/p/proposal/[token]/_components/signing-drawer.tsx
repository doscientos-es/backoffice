'use client'

import {
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@doscientos/ui'
import { type ReactNode, useEffect, useRef, useSyncExternalStore } from 'react'

type Props = {
  step: 'review' | 'sign' | 'draw' | 'terms' | null
  title: string
  description: string
  pending: boolean
  onClose: () => void
  children: ReactNode
  footer: ReactNode
}

const desktop = '(min-width: 640px)'
function subscribe(listener: () => void) {
  const media = window.matchMedia(desktop)
  media.addEventListener('change', listener)
  return () => media.removeEventListener('change', listener)
}
const isDesktop = () => window.matchMedia(desktop).matches
const isServerDesktop = () => false

export function SigningDrawer({
  step,
  title,
  description,
  pending,
  onClose,
  children,
  footer,
}: Props) {
  const side = useSyncExternalStore(subscribe, isDesktop, isServerDesktop) ? 'right' : 'bottom'
  const titleRef = useRef<HTMLSpanElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!step) return
    const frame = requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = 0
      titleRef.current?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [step])

  return (
    <DrawerContent
      isOpen={step !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      showCloseButton={false}
      side={side}
      className="max-h-[92dvh] gap-0 rounded-t-2xl bg-background motion-reduce:!animate-none sm:h-dvh sm:max-h-none sm:rounded-none sm:data-[side=right]:w-full sm:data-[side=right]:max-w-lg"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <DrawerHeader
          className={`shrink-0 gap-1 border-b border-border/60 px-5 pt-5 pb-4 sm:px-7 ${step === 'draw' ? '[@media(max-height:430px)]:py-2' : ''}`}
        >
          <DrawerTitle className="text-xl">
            <span ref={titleRef} tabIndex={-1} className="outline-none">
              {title}
            </span>
          </DrawerTitle>
          <DrawerDescription>{description}</DrawerDescription>
        </DrawerHeader>
        <div
          ref={scrollRef}
          className={`min-h-0 flex-1 overscroll-contain px-5 py-5 sm:px-7 ${step === 'draw' ? 'overflow-hidden [@media(max-height:430px)]:py-1' : 'overflow-y-auto'}`}
        >
          <div
            key={step}
            className="motion-safe:animate-in motion-safe:duration-150 motion-safe:fade-in"
          >
            {children}
          </div>
        </div>
        <DrawerFooter className="mt-0 shrink-0 border-t border-border/60 bg-background px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-7">
          {footer}
        </DrawerFooter>
      </div>
    </DrawerContent>
  )
}
