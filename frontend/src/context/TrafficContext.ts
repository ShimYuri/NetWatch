import { createContext, useContext } from 'react'
import type { TrafficSample } from '../types/traffic'
export const TrafficEvents = createContext<
  ((listener: (sample: TrafficSample) => void) => () => void) | null
>(null)
export const TrafficContext = createContext<{
  rows: TrafficSample[]
  error: string | null
  merge: (rows: TrafficSample[]) => void
} | null>(null)
export function useTraffic() {
  const state = useContext(TrafficContext)
  if (!state) throw new Error('TrafficProvider가 필요합니다.')
  return state
}
