import type { CollectionMode, DeviceStatus } from '../../types/device'
import { statusLabel } from '../../utils/format'
import { Icon } from './Icon'

export function StatusBadge({ status }: { status: DeviceStatus }) {
  return <span className={`badge status-${status.toLowerCase()}`} title={status === 'OFFLINE' ? 'ICMP 응답 없음 · 장비 고장을 확정하지 않습니다' : status === 'COLLECTION_ERROR' ? '수집기 오류 · 장비 상태를 판단할 수 없습니다' : status}><Icon name={status === 'ONLINE' ? 'pulse' : status === 'OFFLINE' ? 'network' : status === 'UNKNOWN' ? 'clock' : status === 'COLLECTION_ERROR' ? 'refresh' : 'bell'} size={12} />{statusLabel[status]}</span>
}
export function SourceBadge({ source }: { source: CollectionMode }) {
  return <span className={`source-badge ${source === 'SIMULATION' ? 'simulation' : ''}`}>{source === 'SIMULATION' ? '시뮬레이션' : '실제 Ping'}</span>
}
