import type { CollectionMode, DeviceStatus } from '../../types/device'
import { statusLabel } from '../../utils/format'

export function StatusBadge({ status }: { status: DeviceStatus }) {
  return <span className={`badge status-${status.toLowerCase()}`} title={status === 'ONLINE' ? 'NORMAL' : status === 'OFFLINE' ? 'DOWN' : status}><span className="status-dot" />{statusLabel[status]}</span>
}
export function SourceBadge({ source }: { source: CollectionMode }) {
  return <span className={`source-badge ${source === 'SIMULATION' ? 'simulation' : ''}`}>{source === 'SIMULATION' ? '시뮬레이션' : '실제 Ping'}</span>
}
