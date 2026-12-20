import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const navigation = vi.hoisted(() => ({
  pathname: '/leads',
  params: new URLSearchParams(),
  replace: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => navigation.params,
}))

vi.mock('@/components/ui/input', () => ({
  Input: (props: React.ComponentProps<'input'>) => <input {...props} />,
}))

import { ListControls } from '@/components/layout/list-controls'

const FILTER = {
  key: 'assignee',
  label: 'Responsable',
  display: 'avatars' as const,
  options: [
    {
      value: 'ana',
      label: 'Ana Pérez',
      avatar: { name: 'Ana Pérez', avatar_url: null, github_handle: null },
    },
  ],
}

const STATUS_FILTER = {
  key: 'status',
  label: 'Estado',
  options: [{ value: 'new', label: 'Nuevo' }],
}

const ASSIGNEE_SELECT_FILTER = {
  key: 'assignee',
  label: 'Responsable',
  options: [{ value: 'ana', label: 'Ana Pérez' }],
}

describe('ListControls avatar filter', () => {
  it('merges an unfinished search with a filter and cancels the pending search request', () => {
    vi.useFakeTimers()
    try {
      navigation.params = new URLSearchParams('view=list&page=3')
      render(<ListControls searchPlaceholder="Buscar" filters={[STATUS_FILTER]} />)
      fireEvent.change(screen.getByPlaceholderText('Buscar'), { target: { value: 'norte' } })
      fireEvent.change(screen.getByRole('combobox', { name: 'Estado' }), {
        target: { value: 'new' },
      })
      vi.advanceTimersByTime(500)
      expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(
        '/leads?view=list&q=norte&status=new',
        { scroll: false },
      )
    } finally {
      vi.useRealTimers()
    }
  })

  beforeEach(() => {
    navigation.params = new URLSearchParams()
    navigation.replace.mockReset()
    window.localStorage.clear()
  })

  it('selects a member and resets pagination', () => {
    navigation.params = new URLSearchParams('page=2')
    render(<ListControls filters={[FILTER]} />)

    fireEvent.click(screen.getByRole('button', { name: 'Filtrar por Ana Pérez' }))

    expect(navigation.replace).toHaveBeenCalledWith('/leads?assignee=ana', { scroll: false })
  })

  it('removes the active member filter', () => {
    navigation.params = new URLSearchParams('assignee=ana')
    render(<ListControls filters={[FILTER]} />)

    const button = screen.getByRole('button', { name: 'Quitar filtro de Ana Pérez' })
    expect(button.getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(button)

    expect(navigation.replace).toHaveBeenCalledWith('/leads', { scroll: false })
  })

  it('shows the actual default and selecting archived resets pagination', () => {
    navigation.params = new URLSearchParams('page=2')
    render(
      <ListControls
        filters={[
          {
            key: 'archive',
            label: 'Archivo',
            emptyLabel: 'Activas',
            options: [{ value: 'archived', label: 'Archivadas' }],
          },
        ]}
      />,
    )

    expect(screen.getByRole('option', { name: 'Archivo: Activas' })).toBeDefined()
    fireEvent.change(screen.getByRole('combobox', { name: 'Archivo' }), {
      target: { value: 'archived' },
    })
    expect(navigation.replace).toHaveBeenCalledWith('/leads?archive=archived', { scroll: false })
  })

  it('leaves space for the search icon in the default presentation', () => {
    render(<ListControls searchPlaceholder="Buscar leads" />)

    expect(screen.getByPlaceholderText('Buscar leads').className).toContain('pl-10!')
  })

  it('leaves space for the search icon in the panel presentation', () => {
    render(<ListControls searchPlaceholder="Buscar facturas" presentation="panel" />)

    expect(screen.getByPlaceholderText('Buscar facturas').className).toContain('pl-10!')
  })

  it('keeps mobile search beside the filters button when inline mode is enabled', () => {
    render(
      <ListControls
        filters={[STATUS_FILTER]}
        presentation="panel"
        mobileInline
        searchPlaceholder="Buscar leads"
      />,
    )

    const search = screen.getByPlaceholderText('Buscar leads')
    expect(search.parentElement?.className).toContain('flex-1')
    expect(search.parentElement?.className).not.toContain('w-full')
    expect(screen.getByRole('button', { name: 'Filtros' })).toBeDefined()
  })

  it('allows panel controls to render without the card frame', () => {
    const { container } = render(
      <ListControls
        filters={[FILTER]}
        presentation="panel"
        className="rounded-none border-0 bg-transparent shadow-none"
      />,
    )

    const controls = container.firstElementChild as HTMLElement
    expect(controls.className).toContain('bg-transparent')
    expect(controls.className).not.toContain('bg-card')
    expect(controls.className).toContain('border-0')
    expect(controls.className).not.toContain('shadow-xs')
  })

  it('collapses every filter on phones, including promoted fields and member filters', async () => {
    const originalMatchMedia = window.matchMedia.bind(window)
    const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
      const match = originalMatchMedia(query)
      if (query === '(max-width: 47.999rem)') {
        Object.defineProperty(match, 'matches', { value: true })
      }
      return match
    })
    try {
      navigation.params = new URLSearchParams('status=new&assignee=ana&page=2')
      render(
        <ListControls
          filters={[{ ...STATUS_FILTER, toolbar: true }, FILTER]}
          searchPlaceholder="Buscar leads"
          presentation="panel"
        />,
      )
      expect(screen.queryByRole('combobox', { name: 'Estado' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Quitar filtro de Ana Pérez' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Filtros 2' }))
      expect(await screen.findByRole('combobox', { name: 'Estado' })).toBeDefined()
      expect(screen.getByRole('combobox', { name: 'Responsable' })).toBeDefined()
      fireEvent.change(screen.getByRole('combobox', { name: 'Responsable' }), {
        target: { value: '' },
      })
      expect(navigation.replace).toHaveBeenLastCalledWith('/leads?status=new', { scroll: false })
    } finally {
      media.mockRestore()
    }
  })

  it('limits promoted desktop filters to two and keeps all others accessible', () => {
    render(
      <ListControls
        presentation="panel"
        filters={[
          { ...STATUS_FILTER, toolbar: true },
          { ...ASSIGNEE_SELECT_FILTER, toolbar: true },
          { ...STATUS_FILTER, key: 'other', label: 'Otro', toolbar: true },
        ]}
      />,
    )
    expect(screen.getByRole('combobox', { name: 'Estado' })).toBeDefined()
    expect(screen.getByRole('combobox', { name: 'Responsable' })).toBeDefined()
    expect(screen.queryByRole('combobox', { name: 'Otro' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }))
    expect(screen.getByRole('combobox', { name: 'Otro' })).toBeDefined()
  })

  it('moves secondary filters into a popover in panel mode', () => {
    navigation.params = new URLSearchParams('status=new')
    render(<ListControls filters={[ASSIGNEE_SELECT_FILTER, STATUS_FILTER]} presentation="panel" />)

    fireEvent.click(screen.getByRole('button', { name: /filtros 1/i }))

    expect(screen.getByText('Filtrar el listado')).toBeDefined()
    expect(screen.getByRole('combobox', { name: 'Estado' })).toBeDefined()
    expect(screen.getByRole('combobox', { name: 'Responsable' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(navigation.replace).toHaveBeenCalledWith('/leads', { scroll: false })
  })

  it('shows the searchable client filter directly and resets the page on selection', async () => {
    navigation.params = new URLSearchParams('status=new&page=3')
    render(
      <ListControls
        filters={[
          {
            key: 'client',
            label: 'Cliente',
            searchable: true,
            toolbar: true,
            options: [{ value: 'client-1', label: 'Cliente sin facturas' }],
          },
          STATUS_FILTER,
        ]}
        presentation="panel"
      />,
    )

    const selector = screen.getByRole('combobox', { name: 'Cliente' })
    fireEvent.click(screen.getByRole('button', { name: 'Abrir opciones' }))
    fireEvent.change(selector, { target: { value: 'sin facturas' } })
    fireEvent.click(await screen.findByRole('option', { name: 'Cliente sin facturas' }))

    expect(navigation.replace).toHaveBeenLastCalledWith('/leads?status=new&client=client-1', {
      scroll: false,
    })
  })

  it('keeps panel avatar filters horizontally scrollable on narrow screens', () => {
    render(<ListControls filters={[FILTER]} presentation="panel" />)

    const avatarFilter = screen.getByRole('button', {
      name: 'Filtrar por Ana Pérez',
    }).parentElement
    expect(avatarFilter?.className).toContain('max-w-full')
    expect(avatarFilter?.className).toContain('overflow-x-auto')
  })

  it('saves, applies and deletes a browser-local view through URL filters', () => {
    navigation.params = new URLSearchParams('status=new&source=web&page=2')
    render(
      <ListControls
        filters={[STATUS_FILTER]}
        savedViews={{
          storageKey: 'test:lead-views',
          filterKeys: ['q', 'status', 'source'],
        }}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Vistas' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar filtros actuales' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Nombre de la vista' }), {
      target: { value: 'Leads nuevos' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(JSON.parse(window.localStorage.getItem('test:lead-views') ?? '[]')).toMatchObject([
      { name: 'Leads nuevos', filters: { status: 'new', source: 'web' } },
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Leads nuevos' }))
    expect(navigation.replace).toHaveBeenCalledWith('/leads?status=new&source=web', {
      scroll: false,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar vista Leads nuevos' }))
    expect(JSON.parse(window.localStorage.getItem('test:lead-views') ?? '[]')).toEqual([])
  })
})
