import type { DeviceStatus } from '../types/device'

export const statusLabel: Record<DeviceStatus, string> = {
  UNKNOWN: '확인 중',
  ONLINE: '정상',
  WARNING: '경고',
  CRITICAL: '심각',
  OFFLINE: '응답 없음',
  COLLECTION_ERROR: '수집 오류',
}
export const typeLabel = {
  ROUTER: '라우터',
  SWITCH: '스위치',
  SERVER: '서버',
  COMPUTER: '컴퓨터',
  UNKNOWN: '미확인',
}
export function formatDate(value: string | null | undefined) {
  return value
    ? new Date(value).toLocaleString('ko-KR', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '응답 기록 없음'
}
export function formatNumber(value: number | null | undefined, unit = '') {
  return value == null
    ? '—'
    : `${value.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}${unit}`
}
export function formatLatency(value: number | null | undefined) {
  return value === 0 ? '1 ms 미만' : formatNumber(value, ' ms')
}
