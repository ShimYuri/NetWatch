import type { MonitoringEventMessage } from '../types/monitoring'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMonitoring } from '../context/MonitoringContext'
import StatusSummary from '../components/dashboard/StatusSummary'
import { DeviceTable } from '../components/devices/DeviceTable'
import { LiveMetricChart } from '../components/monitoring/LiveMetricChart'
import { RecentEvents } from '../components/events/RecentEvents'
import { SourceBadge } from '../components/ui/StatusBadge'
import { EmptyState, LoadingState, ErrorState } from '../components/ui/PageState'
import { Icon } from '../components/ui/Icon'
import { formatNumber } from '../utils/format'

// REST로 가져온 기존 이벤트와
// WebSocket으로 받은 실시간 이벤트를 하나로 합친다.
const mergeMonitoringEvents = (
    ...eventLists: MonitoringEventMessage[][]
): MonitoringEventMessage[] => {
    // eventId를 key로 사용해서
    // 같은 장애 이벤트가 중복되는 것을 방지한다.
    const eventsById =
        new Map<number, MonitoringEventMessage>()

    eventLists.forEach(eventList => {
        eventList.forEach(event => {
            // 동일한 eventId가 다시 들어오면
            // 뒤에 전달된 최신 데이터로 교체한다.
            //
            // 예:
            // ACTIVE → RECOVERED
            eventsById.set(event.eventId, event)
        })
    })

    return Array.from(eventsById.values())
        .sort(
            (firstEvent, secondEvent) =>
                // 최근 발생한 이벤트가 위에 표시되도록 정렬한다.
                new Date(secondEvent.startedAt).getTime()
                - new Date(firstEvent.startedAt).getTime(),
        )
        // 대시보드에서는 최근 20개까지만 유지한다.
        .slice(0, 20)
}


export default function DashboardPage() {
  const { devices, histories, events, loading, error, refresh } = useMonitoring()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const chartDevice = devices.find(d => d.id === selectedId) ?? devices[0]
  const history = chartDevice ? histories[chartDevice.id] ?? [] : []
  const latest = history.at(-1)
  const recentEvents = useMemo(() => mergeMonitoringEvents(events).slice(0, 6), [events])
  const online = devices.filter(d => d.status === 'ONLINE').length
  const ratio = devices.length ? Math.round(online / devices.length * 100) : 0
  return <>
    <div className="page-heading"><div><span className="eyebrow">NETWORK OVERVIEW</span><h1>네트워크 대시보드<span className="heading-dot">.</span></h1><p>지금, 네트워크의 흐름을 확인하세요.</p></div><Link className="button primary" to="/devices"><Icon name="plus" size={17} />장비 관리</Link></div>
    <StatusSummary devices={devices} />
    {loading ? <LoadingState /> : error && !devices.length ? <ErrorState message={error} onRetry={() => void refresh()} /> : <>
      <div className="overview-strip"><div className="overview-icon"><Icon name="network" size={24} /></div><div><strong>{devices.length ? `${devices.length}대의 장비를 모니터링하고 있습니다` : '첫 번째 장비를 등록해 보세요'}</strong><p>{devices.filter(d => d.collectionMode === 'PING').length}대 실제 Ping · {devices.filter(d => d.collectionMode === 'SIMULATION').length}대 시뮬레이션 · {devices.filter(d => d.status === 'UNKNOWN').length}대 확인 중</p></div><div className="health-rate"><span>현재 정상 비율</span><strong>{devices.length ? ratio : '—'}<small>%</small></strong></div><div className="health-track"><span style={{ width: `${ratio}%` }} /></div></div>
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">MONITORED DEVICES</span><h2>장비 현황</h2></div><Link className="text-link" to="/devices">전체 보기 <Icon name="arrow" size={15} /></Link></div><DeviceTable devices={devices.slice(0, 6)} histories={histories} /></section>
      <section className="performance-section"><div className="section-heading"><div><span className="eyebrow">LIVE PERFORMANCE</span><h2>실시간 성능</h2></div>{chartDevice && <label className="device-select"><span className="sr-only">차트 장비 선택</span><select value={chartDevice.id} onChange={e => setSelectedId(Number(e.target.value))}>{devices.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}</div>
        {chartDevice ? <><div className="metric-strip"><div><SourceBadge source={chartDevice.collectionMode} /><span>{chartDevice.name}</span></div><span>CPU <strong>{formatNumber(latest?.cpuPercent, '%')}</strong></span><span>Memory <strong>{formatNumber(latest?.memoryPercent, '%')}</strong></span><span>In <strong>{formatNumber(latest?.networkInMbps, ' Mbps')}</strong></span><span>Out <strong>{formatNumber(latest?.networkOutMbps, ' Mbps')}</strong></span></div><LiveMetricChart deviceName={chartDevice.name} metricHistory={history} collectionMode={chartDevice.collectionMode} /></> : <div className="panel"><EmptyState title="모니터링할 장비가 없습니다" description="장비 관리에서 실제 장비 또는 시뮬레이션 장비를 등록하세요." /></div>}
      </section>
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">RECENT ACTIVITY</span><h2>최근 이벤트</h2></div><Link to="/alerts" className="text-link">전체 보기 <Icon name="arrow" size={15} /></Link></div><RecentEvents events={recentEvents} /></section>
    </>}
  </>
}
