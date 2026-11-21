import { memo } from 'react'
import { Link } from 'react-router-dom'
import type { MonitoringEventMessage } from '../../types/monitoring'
import { EmptyState } from '../ui/PageState'
import { SourceBadge } from '../ui/StatusBadge'
import { formatDate } from '../../utils/format'

export const RecentEvents = memo(function RecentEvents({
  events,
}: {
  events: MonitoringEventMessage[]
}) {
  if (events.length === 0)
    return (
      <EmptyState
        title="표시할 이벤트가 없습니다"
        description="장비 상태 변경과 이상 징후가 감지되면 여기에 기록됩니다."
      />
    )
  return (
    <div className="table-scroll">
      <table className="data-table event-table">
        <thead>
          <tr>
            <th>장비 · 이벤트</th>
            <th>심각도</th>
            <th>상태</th>
            <th>발생 시간</th>
            <th title="이벤트가 열린 경과 시간이며 미수집 구간도 포함할 수 있습니다. 실제 장애가 지속됐음을 보장하지 않습니다.">
              열린 경과 시간
            </th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.eventId}>
              <td>
                <div className="event-title">
                  <Link to={`/devices/${event.deviceId}`}>{event.deviceName}</Link>
                  <SourceBadge source={event.dataSource} />
                </div>
                <span className="event-message">{event.message}</span>
              </td>
              <td>
                <span className={`badge severity-${event.severity.toLowerCase()}`}>
                  {event.eventType === 'DEVICE_DOWN'
                    ? '응답 없음'
                    : event.eventType === 'COLLECTION_ERROR'
                      ? '수집 오류'
                      : event.severity === 'INFO'
                        ? '정보'
                        : event.severity}
                </span>
              </td>
              <td>
                <span className={`event-status ${event.eventStatus === 'ACTIVE' ? 'active' : ''}`}>
                  {event.eventStatus === 'ACTIVE'
                    ? '진행 중'
                    : event.eventType === 'STATUS_CHANGED'
                      ? '기록됨'
                      : '복구됨'}
                </span>
              </td>
              <td className="mono small">{formatDate(event.startedAt)}</td>
              <td className="mono small">
                {event.durationSeconds == null ? '진행 중' : `${event.durationSeconds}초`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
})
