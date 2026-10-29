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

export type MonitoringEventType =
    | 'DEVICE_DOWN'

export type MonitoringEventSeverity =
    | 'INFO'
    | 'WARNING'
    | 'CRITICAL'

export type MonitoringEventStatus =
    | 'ACTIVE'
    | 'RECOVERED'

// 백엔드 MonitoringEventMessage와 동일한 구조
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
}