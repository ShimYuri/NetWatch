import { Link } from 'react-router-dom'
import { useConnected } from '../../context/ConnectedContext'
import { formatDate } from '../../utils/format'
import { Icon } from '../ui/Icon'
import './connected.css'
export function ConnectedSummary() {
  const { snapshot, error } = useConnected()
  return (
    <aside className="connected-dashboard" aria-label="발견 장비 요약">
      <Icon name="network" />
      <div>
        <strong>
          발견 장비 {snapshot?.summary.discovered ?? '—'}개{' '}
          <span>
            · 최근 응답 {snapshot?.summary.responding ?? '—'} · 새 후보{' '}
            {snapshot?.summary.newCandidates ?? '—'}
          </span>
        </strong>
        <p>
          {error
            ? '관측 현황 조회 실패 · 마지막 정보입니다.'
            : `공유기 접속 명단과 다릅니다. 마지막 탐색 ${formatDate(snapshot?.lastScanAt)}`}
        </p>
      </div>
      <Link className="text-link" to="/connected-devices">
        Connected Devices ↗
      </Link>
    </aside>
  )
}
