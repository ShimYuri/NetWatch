import type { Device } from '../types/device'
import type { DeviceMetricMessage } from '../types/monitoring'

export const STALE_AFTER_MS = 30000
export type MeasurementFreshness = 'EMPTY' | 'FRESH' | 'STALE' | 'ERROR'
export function measurementFreshness(metric: DeviceMetricMessage | undefined, now: number): MeasurementFreshness {
  if (!metric) return 'EMPTY'
  const age = now - Date.parse(metric.collectedAt)
  if (!Number.isFinite(age) || age > STALE_AFTER_MS || age < -5000) return 'STALE'
  return metric.collectionError ? 'ERROR' : 'FRESH'
}
export function belongsToDevice(metric: DeviceMetricMessage, device: Device) {
  return metric.deviceId === device.id && metric.dataSource === device.collectionMode &&
    (!device.monitoringStartedAt || Date.parse(metric.collectedAt) >= Date.parse(device.monitoringStartedAt))
}
export function applyDeviceMetric(device: Device, metric: DeviceMetricMessage): Device {
  if (!belongsToDevice(metric, device)) return device
  const response = metric.lastRespondedAt ?? (metric.reachable ? metric.collectedAt : null)
  const lastRespondedAt = response && (!device.lastRespondedAt || Date.parse(response) > Date.parse(device.lastRespondedAt)) ? response : device.lastRespondedAt
  // 늦게 도착한 표본으로 다른 토픽에서 받은 최신 장비 상태를 되돌리지 않는다.
  const isNewer = Date.parse(metric.collectedAt) >= Date.parse(device.updatedAt)
  return { ...device, lastRespondedAt, ...(isNewer && metric.deviceStatus ? { status: metric.deviceStatus, updatedAt: metric.collectedAt } : {}) }
}
