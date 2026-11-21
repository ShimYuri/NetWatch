import { memo } from 'react'
import { Link } from 'react-router-dom'
import type { Device } from '../../types/device'
import type { DeviceMetricMessage } from '../../types/monitoring'
import { StatusBadge, SourceBadge } from '../ui/StatusBadge'
import { EmptyState } from '../ui/PageState'
import { Icon } from '../ui/Icon'
import { formatLatency, formatDate, typeLabel } from '../../utils/format'
import { DataFreshness } from '../monitoring/DataFreshness'

const DeviceRow = memo(function DeviceRow({
  device,
  metric,
  onEdit,
  onDelete,
}: {
  device: Device
  metric?: DeviceMetricMessage
  onEdit?: (d: Device) => void
  onDelete?: (d: Device) => void
}) {
  const matching = metric?.dataSource === device.collectionMode ? metric : undefined
  return (
    <tr>
      <td>
        <div className="device-name">
          <span className="device-icon">
            <Icon
              name={
                device.type === 'COMPUTER'
                  ? 'computer'
                  : device.type === 'SERVER'
                    ? 'server'
                    : 'network'
              }
              size={18}
            />
          </span>
          <div>
            <Link to={`/devices/${device.id}`}>{device.name}</Link>
            <small>{device.hostname || typeLabel[device.type]}</small>
          </div>
        </div>
      </td>
      <td className="mono">{device.ipAddress}</td>
      <td>{typeLabel[device.type]}</td>
      <td>
        <StatusBadge status={device.status} source={device.collectionMode} />
        <DataFreshness metric={matching} />
      </td>
      <td>
        <SourceBadge source={device.collectionMode} />
      </td>
      <td className="mono small">
        {device.lastRespondedAt ? formatDate(device.lastRespondedAt) : '응답 기록 없음'}
      </td>
      <td className="mono">{formatLatency(matching?.latencyMs)}</td>
      <td>
        <div className="row-actions">
          {onEdit && (
            <button onClick={() => onEdit(device)} aria-label={`${device.name} 수정`}>
              수정
            </button>
          )}
          {onDelete && (
            <button
              className="delete-action"
              onClick={() => onDelete(device)}
              aria-label={`${device.name} 삭제`}
            >
              삭제
            </button>
          )}
          <Link
            to={`/devices/${device.id}`}
            className="detail-link"
            aria-label={`${device.name} 상세 보기`}
          >
            <Icon name="arrow" size={17} />
          </Link>
        </div>
      </td>
    </tr>
  )
})
export function DeviceTable({
  devices,
  histories,
  onEdit,
  onDelete,
}: {
  devices: Device[]
  histories: Record<number, DeviceMetricMessage[]>
  onEdit?: (d: Device) => void
  onDelete?: (d: Device) => void
}) {
  if (!devices.length)
    return (
      <EmptyState
        title="조건에 맞는 장비가 없습니다"
        description="검색 조건을 변경하거나 새로운 장비를 등록해 주세요."
      />
    )
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>장비명</th>
            <th>IP 주소</th>
            <th>종류</th>
            <th>상태 · 수집</th>
            <th>수집 모드</th>
            <th>마지막 응답</th>
            <th>응답시간</th>
            <th>
              <span className="sr-only">관리</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {devices.map((d) => (
            <DeviceRow
              key={d.id}
              device={d}
              metric={histories[d.id]?.at(-1)}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}
