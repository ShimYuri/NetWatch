import type { Device } from '../types/device'
import type { DeviceMetricMessage } from '../types/monitoring'

export const STALE_AFTER_MS = 30000
export type MeasurementFreshness = 'EMPTY' | 'FRESH' | 'STALE' | 'ERROR'
export function measurementFreshness(
  metric: DeviceMetricMessage | undefined,
  now: number,
): MeasurementFreshness {
  if (!metric) return 'EMPTY'
  const age = now - Date.parse(metric.collectedAt)
  if (!Number.isFinite(age) || age > STALE_AFTER_MS || age < -5000) return 'STALE'
  return metric.collectionError ? 'ERROR' : 'FRESH'
}
export function belongsToDevice(metric: DeviceMetricMessage, device: Device) {
  return (
    metric.deviceId === device.id &&
    metric.dataSource === device.collectionMode &&
    (!device.monitoringStartedAt ||
      Date.parse(metric.collectedAt) >= Date.parse(device.monitoringStartedAt))
  )
}
export function deviceAttentionReason(
  device: Device,
  metric: DeviceMetricMessage | undefined,
  now: number,
) {
  const freshness = measurementFreshness(metric, now)
  if (freshness === 'EMPTY') return '미측정'
  if (freshness === 'STALE') return '갱신 중단'
  if (metric?.collectionError === 'GATEWAY_MAPPING_CHANGED') return '게이트웨이 매핑 확인'
  if (metric?.collectionError === 'ROUTE_UNKNOWN') return '기본 경로 확인 불가'
  if (freshness === 'ERROR' || device.status === 'COLLECTION_ERROR') return '수집 오류'
  if (metric?.collectionError === 'ROUTE_UNKNOWN') return '기본 경로 확인 불가'
  if (!metric?.reachable)
    return device.collectionMode === 'LOCAL_INTERFACE' ? '로컬 연결 없음' : '최근 ICMP 무응답'
  if (device.status === 'OFFLINE') return '응답 복구 확인 중'
  return device.status === 'ONLINE' ? null : '상태 확인 필요'
}
export function applyDeviceMetric(device: Device, metric: DeviceMetricMessage): Device {
  if (!belongsToDevice(metric, device)) return device
  const response = metric.lastRespondedAt ?? (metric.reachable ? metric.collectedAt : null)
  const lastRespondedAt =
    response &&
    (!device.lastRespondedAt || Date.parse(response) > Date.parse(device.lastRespondedAt))
      ? response
      : device.lastRespondedAt
  const isNewer = Date.parse(metric.collectedAt) >= Date.parse(device.updatedAt)
  return {
    ...device,
    lastRespondedAt,
    ...(isNewer
      ? {
          lastObservedAt: metric.collectedAt,
          consecutiveFailures: metric.consecutiveFailures ?? device.consecutiveFailures,
        }
      : {}),
    ...(isNewer && metric.deviceStatus
      ? { status: metric.deviceStatus, updatedAt: metric.collectedAt }
      : {}),
  }
}
