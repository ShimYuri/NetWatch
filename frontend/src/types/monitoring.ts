import type { CollectionMode, DeviceStatus } from './device'

export interface DeviceStatusMessage {
  deviceId: number
  deviceName: string
  status: DeviceStatus
  reachable: boolean
  latencyMs: number | null
  packetLossPercent: number | null
  statusChangedAt: string
  dataSource?: CollectionMode
}
export interface DeviceMetricMessage {
  deviceId: number
  deviceName: string
  reachable: boolean
  latencyMs: number | null
  packetLossPercent: number | null
  collectedAt: string
  cpuPercent: number | null
  memoryPercent: number | null
  networkInMbps: number | null
  networkOutMbps: number | null
  dataSource: CollectionMode
  collectionError?: string | null
  consecutiveFailures?: number | null
  observationDetails?: string | null
  collectionGapSeconds?: number | null
  deviceStatus?: DeviceStatus | null
  lastRespondedAt?: string | null
}
export interface DeviceMetricChartPoint {
  collectedAt: string
  time: string
  latencyMs: number | null
  packetLossPercent: number
  cpuPercent?: number | null
  memoryPercent?: number | null
  networkInMbps?: number | null
  networkOutMbps?: number | null
}
export type SocketConnectionStatus = 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'DISCONNECTED'
export type MonitoringEventType =
  | 'DEVICE_DOWN'
  | 'CPU_HIGH'
  | 'MEMORY_HIGH'
  | 'LATENCY_HIGH'
  | 'PACKET_LOSS_HIGH'
  | 'STATUS_CHANGED'
  | 'COLLECTION_ERROR'
export type MonitoringEventSeverity = 'INFO' | 'WARNING' | 'CRITICAL'
export type MonitoringEventStatus = 'ACTIVE' | 'RECOVERED'
export interface MonitoringEventMessage {
  eventId: number
  deviceId: number
  deviceName: string
  eventType: MonitoringEventType
  severity: MonitoringEventSeverity
  eventStatus: MonitoringEventStatus
  message: string
  startedAt: string
  recoveredAt: string | null
  durationSeconds: number | null
  dataSource: CollectionMode
}
export interface InventoryMessage {
  deviceId: number
  action: 'CREATED' | 'UPDATED' | 'DELETED'
}
