import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { IntentLink } from './intent-link'

vi.mock('next/link', () => ({
  default: ({
    children,
    prefetch,
    ...props
  }: {
    children: ReactNode
    prefetch: boolean | null
    href: string
  }) => (
    <a data-prefetch={prefetch === null ? 'auto' : 'disabled'} {...props}>
      {children}
    </a>
  ),
}))

describe('IntentLink', () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  it('skips incidental hovers and opts into partial prefetch after intentional focus', () => {
    vi.useFakeTimers()
    render(<IntentLink href="/finance/expenses">Gastos</IntentLink>)
    const link = screen.getByRole('link', { name: 'Gastos' })
    expect(link.getAttribute('data-prefetch')).toBe('disabled')
    fireEvent.pointerEnter(link, { pointerType: 'mouse' })
    act(() => {
      vi.advanceTimersByTime(60)
    })
    fireEvent.pointerLeave(link)
    act(() => {
      vi.runOnlyPendingTimers()
    })
    expect(link.getAttribute('data-prefetch')).toBe('disabled')
    fireEvent.focus(link)
    act(() => {
      vi.advanceTimersByTime(160)
    })
    expect(link.getAttribute('data-prefetch')).toBe('auto')
    fireEvent.blur(link)
    expect(link.getAttribute('data-prefetch')).toBe('disabled')
  })
})
