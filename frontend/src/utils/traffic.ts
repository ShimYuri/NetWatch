import type { TrafficSample, TrafficStatus } from '../types/traffic.ts'
export const trafficStatusLabel: Record<TrafficStatus, string> = {
  OK: '실측 속도',
  BASELINE: '첫 카운터 · 속도 대기',
  COUNTER_RESET: '카운터 초기화 · 재측정 대기',
  GAP: '수집 공백 · 재측정 대기',
  DISCONNECTED: '인터페이스 연결 끊김',
  ERROR: 'OS·프로토콜 수집 오류',
  UNSUPPORTED: '속도 측정 미지원',
}
export const trafficKey = (s: TrafficSample) =>
  `${s.deviceId}/${s.dataSource}/${s.interfaceId}`
const counter = (v: unknown) =>
  v === null || (typeof v === 'string' && /^[0-9]{1,21}$/.test(v))
const rate = (v: unknown) =>
  v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0)
export function isTraffic(v: unknown): v is TrafficSample {
  if (!v || typeof v !== 'object') return false
  const s = v as Record<string, unknown>
  return (
    Number.isSafeInteger(s.id) &&
    Number(s.id) > 0 &&
    Number.isSafeInteger(s.deviceId) &&
    Number(s.deviceId) > 0 &&
    typeof s.interfaceId === 'string' &&
    s.interfaceId.length <= 100 &&
    typeof s.interfaceName === 'string' &&
    typeof s.interfaceKind === 'string' &&
    typeof s.primaryInterface === 'boolean' &&
    typeof s.connected === 'boolean' &&
    (s.dataSource === 'LOCAL_OS' || s.dataSource === 'SNMP') &&
    s.metricType === 'INTERFACE_TRAFFIC' &&
    typeof s.status === 'string' &&
    Object.hasOwn(trafficStatusLabel, s.status) &&
    [
      'rxBytes',
      'txBytes',
      'rxPackets',
      'txPackets',
      'errors',
      'discards',
    ].every((k) => counter(s[k])) &&
    ['rxMbps', 'txMbps', 'rxBytesPerSecond', 'txBytesPerSecond'].every((k) =>
      rate(s[k]),
    ) &&
    (s.counterBits === 32 || s.counterBits === 64) &&
    [s.counterAt, s.collectedAt].every(
      (t) => typeof t === 'string' && Number.isFinite(Date.parse(t)),
    ) &&
    (s.errorCode === null || typeof s.errorCode === 'string') &&
    (s.status === 'OK' ||
      [s.rxMbps, s.txMbps, s.rxBytesPerSecond, s.txBytesPerSecond].every(
        (x) => x === null,
      ))
  )
}
export function mergeTraffic(
  current: TrafficSample[],
  incoming: TrafficSample[],
): TrafficSample[] {
  // REST 동기화와 소켓의 중복·역순 도착을 ID/측정 시각으로 병합하고 전체 메모리를 제한한다.
  const rows = new Map<number, TrafficSample>()
  for (const s of [...current, ...incoming]) if (isTraffic(s)) rows.set(s.id, s)
  return [...rows.values()]
    .sort(
      (a, b) =>
        Date.parse(a.counterAt) - Date.parse(b.counterAt) || a.id - b.id,
    )
    .slice(-4096)
}
export function latestInterfaces(rows: TrafficSample[]) {
  const latest = new Map<string, TrafficSample>()
  for (const row of mergeTraffic([], rows)) latest.set(trafficKey(row), row)
  return [...latest.values()].sort(
    (a, b) => Date.parse(b.counterAt) - Date.parse(a.counterAt),
  )
}
export const isTrafficStale = (s: TrafficSample, now: number) =>
  now - Date.parse(s.counterAt) > 30000 || Date.parse(s.counterAt) > now + 5000
export function trafficChartRows(rows: TrafficSample[]) {
  return mergeTraffic([], rows).flatMap((s, i, all) => {
    const current = {
      time: Date.parse(s.counterAt),
      rx: s.status === 'OK' ? s.rxMbps : null,
      tx: s.status === 'OK' ? s.txMbps : null,
    }
    // 수집하지 않은 시간을 0으로 채우거나 선으로 연결하지 않는다.
    return i > 0 && current.time - Date.parse(all[i - 1].counterAt) > 30000
      ? [
          { time: Date.parse(all[i - 1].counterAt) + 1, rx: null, tx: null },
          current,
        ]
      : [current]
  })
}
export function formatBytes(value: string | null) {
  if (value === null) return '데이터 없음'
  const n = Number(value)
  if (n < 1024) return `${n} B`
  const exponent = Math.min(4, Math.floor(Math.log(n) / Math.log(1024)))
  return `${(n / 1024 ** exponent).toFixed(2)} ${['B', 'KiB', 'MiB', 'GiB', 'TiB'][exponent]}`
}

export function formatMbps(value: number | null) {
  if (value === null) return '데이터 없음'
  if (value > 0 && value < 0.001) return '<0.001 Mbps'
  return `${value.toLocaleString('ko-KR', { maximumFractionDigits: 3 })} Mbps`
}
