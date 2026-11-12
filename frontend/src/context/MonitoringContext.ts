import { createContext, useContext } from 'react'
import type { Device } from '../types/device'
import type {
  DeviceMetricMessage,
  MonitoringEventMessage,
  SocketConnectionStatus,
} from '../types/monitoring'

export interface MonitoringState {
  devices: Device[]
  histories: Record<number, DeviceMetricMessage[]>
  events: MonitoringEventMessage[]
  loading: boolean
  error: string | null
  connectionStatus: SocketConnectionStatus
  connectionVersion: number
  invalidMessages: number
  now: number
  lastMessageAt: number | null
  lastSyncAt: number | null
  refresh: () => Promise<void>
  mergeHistory: (id: number, metrics: DeviceMetricMessage[]) => void
}
export const MonitoringContext = createContext<MonitoringState | null>(null)
export function useMonitoring() {
  const state = useContext(MonitoringContext)
  if (!state) throw new Error('MonitoringProvider가 필요합니다.')
  return state
}
