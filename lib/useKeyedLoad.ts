import { useEffect, useEffectEvent, useState } from 'react'

/**
 * Charge des données à chaque changement de `key` (clé vide = rien à charger).
 * Les réponses arrivées après un changement de clé sont ignorées.
 */
export function useKeyedLoad<T>(
  key: string,
  load: () => Promise<T>,
  onLoaded: (data: T) => void,
  context: string,
): { loading: boolean; error: string | null } {
  const [settled, setSettled] = useState<{ key: string; error: string | null } | null>(null)

  // Oublie le résultat précédent dès le rendu où la clé change
  if (settled && settled.key !== key) setSettled(null)

  const start = useEffectEvent((isStale: () => boolean) => {
    load().then(
      data => {
        if (isStale()) return
        onLoaded(data)
        setSettled({ key, error: null })
      },
      err => {
        if (isStale()) return
        console.error(`${context} : échec du chargement`, key, err)
        setSettled({ key, error: err instanceof Error ? err.message : 'Erreur inconnue' })
      },
    )
  })

  useEffect(() => {
    if (!key) return
    let stale = false
    start(() => stale)
    return () => { stale = true }
  }, [key])

  const current = settled?.key === key ? settled : null
  return { loading: key !== '' && !current, error: current?.error ?? null }
}
