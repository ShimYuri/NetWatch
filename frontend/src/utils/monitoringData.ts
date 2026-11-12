import type {
  DeviceMetricMessage,
  InventoryMessage,
  DeviceStatusMessage,
  MonitoringEventMessage,
} from '../types/monitoring'

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const percent = (v: unknown) => number(v) && v >= 0 && v <= 100
const nullableNumber = (v: unknown) => v === null || (number(v) && v >= 0)
const nullablePercent = (v: unknown) => v === null || percent(v)
const date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v))
const id = (v: unknown) => number(v) && Number.isSafeInteger(v) && v > 0
const source = (v: unknown) => v === 'PING' || v === 'LOCAL_INTERFACE' || v === 'SIMULATION'
const statuses = ['UNKNOWN', 'ONLINE', 'WARNING', 'CRITICAL', 'OFFLINE', 'COLLECTION_ERROR']

export function isMetric(v: unknown): v is DeviceMetricMessage {
  return (
    record(v) &&
    id(v.deviceId) &&
    typeof v.deviceName === 'string' &&
    typeof v.reachable === 'boolean' &&
    date(v.collectedAt) &&
    nullableNumber(v.latencyMs) &&
    (percent(v.packetLossPercent) ||
      ((typeof v.collectionError === 'string' || v.dataSource === 'LOCAL_INTERFACE') &&
        v.packetLossPercent === null)) &&
    (v.collectionError == null ||
      (typeof v.collectionError === 'string' &&
        v.collectionError.length <= 100 &&
        !v.reachable &&
        v.latencyMs === null &&
        v.packetLossPercent === null)) &&
    (v.dataSource !== 'LOCAL_INTERFACE' ||
      (v.latencyMs === null && v.packetLossPercent === null)) &&
    (v.consecutiveFailures == null ||
      (number(v.consecutiveFailures) &&
        Number.isSafeInteger(v.consecutiveFailures) &&
        v.consecutiveFailures >= 0)) &&
    (v.collectionGapSeconds == null || nullableNumber(v.collectionGapSeconds)) &&
    (v.observationDetails == null ||
      (typeof v.observationDetails === 'string' && v.observationDetails.length <= 16000)) &&
    (v.deviceStatus == null || statuses.includes(String(v.deviceStatus))) &&
    (v.lastRespondedAt == null || date(v.lastRespondedAt)) &&
    nullablePercent(v.cpuPercent) &&
    nullablePercent(v.memoryPercent) &&
    nullableNumber(v.networkInMbps) &&
    nullableNumber(v.networkOutMbps) &&
    source(v.dataSource) &&
    (v.dataSource === 'SIMULATION' ||
      [v.cpuPercent, v.memoryPercent, v.networkInMbps, v.networkOutMbps].every((n) => n === null))
  )
}
export function isStatus(v: unknown): v is DeviceStatusMessage {
  return (
    record(v) &&
    id(v.deviceId) &&
    typeof v.deviceName === 'string' &&
    statuses.includes(String(v.status)) &&
    typeof v.reachable === 'boolean' &&
    date(v.statusChangedAt) &&
    nullableNumber(v.latencyMs) &&
    (percent(v.packetLossPercent) ||
      ((v.status === 'COLLECTION_ERROR' || v.dataSource === 'LOCAL_INTERFACE') &&
        v.packetLossPercent === null))
  )
}
export function isEvent(v: unknown): v is MonitoringEventMessage {
  return (
    record(v) &&
    id(v.eventId) &&
    id(v.deviceId) &&
    typeof v.deviceName === 'string' &&
    [
      'DEVICE_DOWN',
      'CPU_HIGH',
      'MEMORY_HIGH',
      'LATENCY_HIGH',
      'PACKET_LOSS_HIGH',
      'STATUS_CHANGED',
      'COLLECTION_ERROR',
    ].includes(String(v.eventType)) &&
    ['INFO', 'WARNING', 'CRITICAL'].includes(String(v.severity)) &&
    ['ACTIVE', 'RECOVERED'].includes(String(v.eventStatus)) &&
    typeof v.message === 'string' &&
    date(v.startedAt) &&
    (v.recoveredAt === null || date(v.recoveredAt)) &&
    nullableNumber(v.durationSeconds) &&
    source(v.dataSource)
  )
}
export function isInventory(v: unknown): v is InventoryMessage {
  return record(v) && id(v.deviceId) && ['CREATED', 'UPDATED', 'DELETED'].includes(String(v.action))
}
export function mergeMetrics(...lists: DeviceMetricMessage[][]): DeviceMetricMessage[] {
  const byTime = new Map<number, DeviceMetricMessage>()
  lists
    .flat()
    .filter(isMetric)
    .forEach((m) => byTime.set(Date.parse(m.collectedAt), m))
  return [...byTime.values()]
    .sort((a, b) => Date.parse(a.collectedAt) - Date.parse(b.collectedAt))
    .slice(-60)
}
