import { createContext, useContext } from 'react'
import type { ConnectedChange, ConnectedSnapshot } from '../types/connected'
export const ConnectedEvents = createContext<
  ((listener: (change: ConnectedChange) => void) => () => void) | null
>(null)
export const ConnectedContext = createContext<{
  snapshot: ConnectedSnapshot | null
  error: string | null
  loading: boolean
  refresh: () => Promise<void>
} | null>(null)
export function useConnected() {
  const state = useContext(ConnectedContext)
  if (!state) throw new Error('ConnectedProvider가 필요합니다.')
  return state
}
