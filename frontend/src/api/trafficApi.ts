import { api } from './client'
import type { TrafficSample, SnmpView } from '../types/traffic'
import { isTraffic } from '../utils/traffic'
function samples(data: unknown): TrafficSample[] {
  if (!Array.isArray(data) || data.length > 2000 || !data.every(isTraffic))
    throw new Error('트래픽 응답 형식을 확인할 수 없습니다.')
  return data
}
export async function getLatestTraffic(signal: AbortSignal) {
  return samples((await api.get<unknown>('/traffic/latest', { signal })).data)
}
export async function getTraffic(
  id: number,
  minutes: number,
  signal: AbortSignal,
) {
  return samples(
    (
      await api.get<unknown>(`/devices/${id}/traffic`, {
        params: { minutes },
        signal,
      })
    ).data,
  )
}
function snmp(data: unknown): SnmpView {
  if (!data || typeof data !== 'object') throw new Error('SNMP 상태 응답 오류')
  const value = data as Record<string, unknown>
  if (
    !Number.isSafeInteger(value.version) ||
    ![
      'NOT_CONFIGURED',
      'CONNECTED',
      'TIMEOUT',
      'AUTH_FAILED',
      'UNSUPPORTED',
      'STALE',
    ].includes(String(value.status)) ||
    typeof value.enabled !== 'boolean' ||
    typeof value.configurationReady !== 'boolean' ||
    typeof value.networkFingerprint !== 'string'
  )
    throw new Error('SNMP 상태 응답 오류')
  return data as SnmpView
}
export async function getSnmp(id: number, signal: AbortSignal) {
  return snmp((await api.get<unknown>(`/devices/${id}/snmp`, { signal })).data)
}
export async function enableSnmp(view: SnmpView, signal: AbortSignal) {
  return snmp(
    (
      await api.post<unknown>(
        `/devices/${view.deviceId}/snmp/enable`,
        {
          approved: true,
          profileId: view.profileId,
          expectedIp: view.expectedIp,
          fingerprint: view.networkFingerprint,
        },
        { signal, timeout: 30000 },
      )
    ).data,
  )
}
export async function testSnmp(id: number, signal: AbortSignal) {
  return snmp(
    (await api.post<unknown>(`/devices/${id}/snmp/test`, {}, { signal, timeout: 30000 })).data,
  )
}
export async function disableSnmp(id: number, signal: AbortSignal) {
  return snmp(
    (await api.delete<unknown>(`/devices/${id}/snmp`, { signal })).data,
  )
}
