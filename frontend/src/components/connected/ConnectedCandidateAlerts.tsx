import { Link } from 'react-router-dom'
import { useConnected } from '../../context/ConnectedContext'
import { formatDate } from '../../utils/format'
export function ConnectedCandidateAlerts() {
  const { snapshot } = useConnected()
  return (
    <section className="panel connected-new-events" aria-label="발견 후보 알림 연동">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">OBSERVATION HISTORY</span>
          <h2>새 장비 후보 알림</h2>
        </div>
        <Link className="text-link" to="/connected-devices">
          관측 기록 열기 ↗
        </Link>
      </div>
      <p className="connected-hint">
        기기 연결을 확정하는 장애 알림이 아닙니다. DHCP·비공개 MAC 때문에 같은 기기가 새 후보로 보일
        수 있습니다.
      </p>
      <ul>
        {snapshot?.events.map((e) => (
          <li key={e.id}>
            <Link className="text-link" to={`/connected-devices?candidate=${e.candidateId}`}>
              {e.message}
            </Link>
            <time>{formatDate(e.createdAt)}</time>
          </li>
        ))}
      </ul>
    </section>
  )
}
