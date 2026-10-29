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

export interface DeviceMetricMessage {
  deviceId: number
  deviceName: string
  reachable: boolean
  latencyMs: number | null
  packetLossPercent: number
  collectedAt: string
}

export interface DeviceMetricChartPoint {
  collectedAt: string
  time: string
  latencyMs: number | null
  packetLossPercent: number
}

export type SocketConnectionStatus =
  | 'CONNECTING'
  | 'CONNECTED'
  | 'RECONNECTING'
  | 'DISCONNECTED'