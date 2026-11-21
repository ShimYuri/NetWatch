import { memo } from 'react'
import type { Device } from '../../types/device'
import { Icon } from '../ui/Icon'
import { useMonitoring } from '../../context/MonitoringContext'
import { measurementFreshness } from '../../utils/measurement'

function StatusSummary({ devices }: { devices: Device[] }) {
  const { histories, now } = useMonitoring()
  const real = devices.filter((d) => d.collectionMode !== 'SIMULATION')
  const fresh = real.filter((d) => measurementFreshness(histories[d.id]?.at(-1), now) === 'FRESH')
  const missing = real.filter((d) =>
    ['EMPTY', 'STALE'].includes(measurementFreshness(histories[d.id]?.at(-1), now)),
  ).length
  const cards = [
    {
      label: '전체 장비',
      value: real.length,
      detail: '등록된 실제 관제 대상',
      tone: 'neutral',
      icon: 'server' as const,
    },
    {
      label: '정상',
      value: fresh.filter((d) => d.status === 'ONLINE' && histories[d.id]?.at(-1)?.reachable)
        .length,
      detail: '최근 응답·인터페이스 확인',
      tone: 'healthy',
      icon: 'pulse' as const,
    },
    {
      label: '경고',
      value: fresh.filter((d) => d.status === 'WARNING').length,
      detail: '최근 관측의 품질 확인 필요',
      tone: 'warning',
      icon: 'bell' as const,
    },
    {
      label: '응답 이상',
      value: fresh.filter(
        (d) =>
          d.status === 'CRITICAL' || d.status === 'OFFLINE' || !histories[d.id]?.at(-1)?.reachable,
      ).length,
      detail: '관측 실패 · 고장 확정 아님',
      tone: 'critical',
      icon: 'network' as const,
    },
    {
      label: '수집 상태',
      value: real.filter((d) => d.status === 'COLLECTION_ERROR').length,
      detail: `수집 오류 · ${missing}대 미측정/갱신 중단`,
      tone: 'warning',
      icon: 'clock' as const,
    },
  ]
  return (
    <section className="summary-grid" aria-label="전체 장비 상태 요약">
      {cards.map((card) => (
        <article className={`summary-card ${card.tone}`} key={card.label}>
          <div className="summary-top">
            <span>{card.label}</span>
            <span className="summary-icon">
              <Icon name={card.icon} size={19} />
            </span>
          </div>
          <div className="summary-value">
            {card.value.toString().padStart(2, '0')}
            <span>대</span>
          </div>
          <p>
            <span className="status-dot" />
            {card.detail}
          </p>
        </article>
      ))}
    </section>
  )
}
export default memo(StatusSummary)
