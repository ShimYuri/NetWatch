import { memo } from 'react'
import type { Device } from '../../types/device'
import { Icon } from '../ui/Icon'

function StatusSummary({ devices }: { devices: Device[] }) {
  const cards = [
    { label: '전체 장비', value: devices.length, detail: '등록된 모니터링 대상', tone: 'neutral', icon: 'server' as const },
    { label: '정상', value: devices.filter(d => d.status === 'ONLINE').length, detail: '안정적으로 동작 중', tone: 'healthy', icon: 'pulse' as const },
    { label: '경고', value: devices.filter(d => d.status === 'WARNING').length, detail: '성능 확인이 필요해요', tone: 'warning', icon: 'bell' as const },
    { label: '응답 이상', value: devices.filter(d => d.status === 'CRITICAL' || d.status === 'OFFLINE').length, detail: '심각 상태 또는 ICMP 무응답', tone: 'critical', icon: 'network' as const },
    { label: '수집 오류', value: devices.filter(d => d.status === 'COLLECTION_ERROR').length, detail: `수집기 확인 · ${devices.filter(d => d.status === 'UNKNOWN').length}대 미확인`, tone: 'warning', icon: 'clock' as const },
  ]
  return <section className="summary-grid" aria-label="전체 장비 상태 요약">{cards.map(card => <article className={`summary-card ${card.tone}`} key={card.label}><div className="summary-top"><span>{card.label}</span><span className="summary-icon"><Icon name={card.icon} size={19} /></span></div><div className="summary-value">{card.value.toString().padStart(2, '0')}<span>대</span></div><p><span className="status-dot" />{card.detail}</p></article>)}</section>
}
export default memo(StatusSummary)
