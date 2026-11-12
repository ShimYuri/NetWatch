import type { CollectionMode, DeviceStatus } from '../../types/device'
import { statusLabel } from '../../utils/format'
import { Icon } from './Icon'

export function StatusBadge({ status, source }: { status: DeviceStatus; source?: CollectionMode }) {
  return (
    <span
      className={`badge status-${status.toLowerCase()}`}
      title={
        source === 'LOCAL_INTERFACE'
          ? '로컬 인터페이스·IPv4·경로 관측 상태이며 자기 Ping 결과가 아닙니다'
          : status === 'OFFLINE'
            ? 'ICMP 응답 없음 · 장비 고장을 확정하지 않습니다'
            : status === 'COLLECTION_ERROR'
              ? '수집기 오류 · 장비 상태를 판단할 수 없습니다'
              : status
      }
    >
      <Icon
        name={
          status === 'ONLINE'
            ? 'pulse'
            : status === 'OFFLINE'
              ? 'network'
              : status === 'UNKNOWN'
                ? 'clock'
                : status === 'COLLECTION_ERROR'
                  ? 'refresh'
                  : 'bell'
        }
        size={12}
      />
      {source === 'LOCAL_INTERFACE' && status === 'OFFLINE' ? '연결 없음' : statusLabel[status]}
    </span>
  )
}
export function SourceBadge({ source }: { source: CollectionMode }) {
  return (
    <span className={`source-badge ${source === 'SIMULATION' ? 'simulation' : ''}`}>
      {source === 'SIMULATION'
        ? '시뮬레이션 · 테스트'
        : source === 'LOCAL_INTERFACE'
          ? 'REAL · 인터페이스'
          : 'REAL · 실제 Ping'}
    </span>
  )
}
