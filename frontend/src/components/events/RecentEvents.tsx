import type {
  MonitoringEventMessage,
} from '../../types/monitoring'

interface RecentEventsProps {
  events: MonitoringEventMessage[]
}

export const RecentEvents = ({
  events,
}: RecentEventsProps) => {
  return (
    <section>
      <h2>Recent Events</h2>

      {events.length === 0 ? (
        <p>발생한 이벤트가 없습니다.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>장비</th>
              <th>이벤트</th>
              <th>심각도</th>
              <th>상태</th>
              <th>발생 시간</th>
              <th>지속 시간</th>
            </tr>
          </thead>

          <tbody>
            {events.map(event => (
              <tr key={event.eventId}>
                <td>{event.deviceName}</td>
                <td>{event.eventType}</td>
                <td>{event.severity}</td>
                <td>{event.eventStatus}</td>

                <td>
                  {new Date(
                    event.startedAt,
                  ).toLocaleTimeString()}
                </td>

                <td>
                  {event.durationSeconds === null
                    ? '-'
                    : `${event.durationSeconds}초`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}