// @vitest-environment jsdom
// The Claude model map can route a family over a whole capability tier
// (tier:pro | tier:mid | tier:normal), which the server already resolves
// (services/anthropic-map.ts). The editor must offer those values and save them.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { I18nProvider } from '@/i18n'
import { apiFetch } from '@/lib/api'
import { AnthropicSection } from './anthropic-section'

vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }))
// A native <select> stands in for the Base UI listbox so the test can read and pick options.
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
    <select data-testid="family" value={value} onChange={e => onValueChange(e.target.value)}>{children}</select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}))

const MAP = { default: 'auto', opus: 'auto', sonnet: 'auto', haiku: 'tier:normal' }
let root: Root
let container: HTMLDivElement

beforeAll(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // Vite defines this at build time; the section reads it to show the gateway URL in dev.
  ;(globalThis as unknown as { __SERVER_PORT__: number }).__SERVER_PORT__ = 3001
})
beforeEach(async () => {
  vi.mocked(apiFetch).mockReset().mockImplementation(async (path: string) => {
    if (path === '/api/settings/anthropic-map') return { map: MAP }
    if (path === '/api/fallback') return [{ modelId: 'some-model', displayName: 'Some Model', enabled: true }]
    return {}
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(<QueryClientProvider client={client}><I18nProvider initialLocale="en"><AnthropicSection /></I18nProvider></QueryClientProvider>)
  })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const selects = () => Array.from(container.querySelectorAll<HTMLSelectElement>('[data-testid="family"]'))

describe('AnthropicSection tier options', () => {
  it('offers the three tiers on every family, each once', () => {
    expect(selects()).toHaveLength(4)
    for (const select of selects()) {
      const values = Array.from(select.options).map(o => o.value)
      for (const tier of ['tier:pro', 'tier:mid', 'tier:normal']) {
        expect(values.filter(v => v === tier)).toHaveLength(1)
      }
      expect(values).toContain('auto')
      expect(values).toContain('some-model')
    }
  })

  it('shows a saved tier as selected and saves a newly chosen tier', async () => {
    const [, opus, , haiku] = selects()
    expect(haiku.value).toBe('tier:normal')
    await act(async () => {
      opus.value = 'tier:pro'
      opus.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const save = Array.from(container.querySelectorAll('button')).find(b => !b.disabled)
    expect(save).toBeTruthy()
    await act(async () => { save!.click() })
    const put = vi.mocked(apiFetch).mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'PUT')
    expect(put).toBeTruthy()
    expect(JSON.parse((put![1] as RequestInit).body as string)).toMatchObject({ opus: 'tier:pro', haiku: 'tier:normal' })
  })
})
