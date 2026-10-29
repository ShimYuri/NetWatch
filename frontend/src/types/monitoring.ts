import type { DeviceStatus } from './device'

export interface DeviceStatusMessage {
  deviceId: number
  deviceName: string
  status: DeviceStatus
  reachable: boolean
  latencyMs: number | null
  packetLossPercent: number
  statusChangedAt: string
}

export type SocketConnectionStatus =
  | 'CONNECTING'
  | 'CONNECTED'
  | 'RECONNECTING'
  | 'DISCONNECTED'