import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useKeyedLoad } from '@/lib/useKeyedLoad'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function setup(initialKey: string) {
  const requests: Record<string, ReturnType<typeof deferred<string>>[]> = {}
  const load = vi.fn((key: string) => {
    const d = deferred<string>()
    ;(requests[key] ??= []).push(d)
    return d.promise
  })
  const onLoaded = vi.fn()
  const hook = renderHook(
    ({ k }) => useKeyedLoad(k, () => load(k), onLoaded, 'Test'),
    { initialProps: { k: initialKey } },
  )
  return { requests, load, onLoaded, ...hook }
}

describe('useKeyedLoad', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('est en chargement puis transmet les données', async () => {
    const { requests, onLoaded, result } = setup('a')
    expect(result.current).toEqual({ loading: true, error: null })
    await act(async () => requests.a[0].resolve('données A'))
    expect(onLoaded).toHaveBeenCalledWith('données A')
    expect(result.current).toEqual({ loading: false, error: null })
  })

  it('ne charge rien quand la clé est vide', () => {
    const { load, result } = setup('')
    expect(load).not.toHaveBeenCalled()
    expect(result.current).toEqual({ loading: false, error: null })
  })

  it('journalise et retourne le message en cas d’échec', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { requests, result } = setup('a')
    await act(async () => requests.a[0].reject(new Error('réseau coupé')))
    await waitFor(() => expect(result.current).toEqual({ loading: false, error: 'réseau coupé' }))
    expect(log).toHaveBeenCalledWith('Test : échec du chargement', 'a', expect.any(Error))
  })

  it('ignore la réponse en retard d’une ancienne clé', async () => {
    const { requests, onLoaded, rerender, result } = setup('a')
    rerender({ k: 'b' })
    await act(async () => requests.b[0].resolve('données B'))
    await act(async () => requests.a[0].resolve('données A'))
    expect(onLoaded.mock.calls).toEqual([['données B']])
    expect(result.current.loading).toBe(false)
  })

  it('repasse en chargement et oublie l’erreur quand on revient sur une clé', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { requests, rerender, result } = setup('a')
    await act(async () => requests.a[0].reject(new Error('échec')))
    rerender({ k: 'b' })
    rerender({ k: 'a' })
    expect(result.current).toEqual({ loading: true, error: null })
    expect(requests.a).toHaveLength(2)
  })
})
