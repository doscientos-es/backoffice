import { fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../view-action', () => ({ trackExternalProposalOpen: vi.fn(async () => undefined) }))

import { trackExternalProposalOpen } from '../view-action'
import { VisibleProposalOpen } from './visible-proposal-open'

describe('visible proposal open', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
  })

  it('waits for visibility and does not report focus changes as further opens', () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    render(<VisibleProposalOpen token="example" surface="portal" />)
    expect(trackExternalProposalOpen).not.toHaveBeenCalled()

    visibility.mockReturnValue('visible')
    fireEvent(document, new Event('visibilitychange'))
    fireEvent(document, new Event('visibilitychange'))
    expect(trackExternalProposalOpen).toHaveBeenCalledExactlyOnceWith('example', 'portal')
  })
})
