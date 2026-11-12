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
import { NetworkTopology } from '../components/topology/NetworkTopology'
import { DeviceInspector } from '../components/topology/DeviceInspector'
import { NetworkAttention } from '../components/dashboard/NetworkAttention'
import { TrafficPanel } from '../components/monitoring/TrafficPanel'
import { DataFreshness } from '../components/monitoring/DataFreshness'

const mergeMonitoringEvents = (
  ...eventLists: MonitoringEventMessage[][]
): MonitoringEventMessage[] => {
  const eventsById = new Map<number, MonitoringEventMessage>()

  eventLists.forEach((eventList) => {
    eventList.forEach((event) => {
      eventsById.set(event.eventId, event)
    })
  })

  return Array.from(eventsById.values())
    .sort(
      (firstEvent, secondEvent) =>
        new Date(secondEvent.startedAt).getTime() - new Date(firstEvent.startedAt).getTime(),
    )
    .slice(0, 20)
}

export default function DashboardPage() {
  const { devices, histories, events, loading, error, refresh, connectionStatus } = useMonitoring()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const chartDevice =
    devices.find((d) => d.id === selectedId) ??
    devices.find((d) => d.collectionMode === 'PING') ??
    devices[0]
  const history = chartDevice ? (histories[chartDevice.id] ?? []) : []
  const latest = history.at(-1)
  const recentEvents = useMemo(() => mergeMonitoringEvents(events).slice(0, 6), [events])
  return (
    <div className="operations-dashboard">
      <div className="page-heading">
        <div>
          <span className="eyebrow">NETWORK OPERATIONS CENTER</span>
          <h1>
            네트워크 관제<span className="heading-dot">.</span>
          </h1>
          <p>연결을 살피고, 이상 징후에서 진단까지.</p>
        </div>
        <Link className="button primary" to="/devices">
          <Icon name="plus" size={17} />
          장비 관리
        </Link>
      </div>
      <StatusSummary devices={devices} />
      {loading ? (
        <LoadingState />
      ) : error && !devices.length ? (
        <ErrorState message={error} onRetry={() => void refresh()} />
      ) : (
        <>
          <NetworkAttention onSelect={setSelectedId} />
          <div className="operations-workspace">
            <NetworkTopology
              devices={devices}
              histories={histories}
              selectedId={chartDevice?.id}
              onSelect={setSelectedId}
              connectionStatus={connectionStatus}
            />
            <DeviceInspector device={chartDevice} metric={latest} events={events} />
          </div>
          <TrafficPanel />
          <section className="performance-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">LIVE PERFORMANCE</span>
                <h2>실시간 성능</h2>
              </div>
              {chartDevice && (
                <label className="device-select">
                  <span className="sr-only">차트 장비 선택</span>
                  <select
                    value={chartDevice.id}
                    onChange={(e) => setSelectedId(Number(e.target.value))}
                  >
                    {devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {chartDevice ? (
              <>
                <div className="metric-strip">
                  <div>
                    <SourceBadge source={chartDevice.collectionMode} />
                    <span>{chartDevice.name}</span>
                  </div>
                  {chartDevice.collectionMode !== 'SIMULATION' ? (
                    <>
                      <span>
                        지연{' '}
                        <strong>
                          {latest?.latencyMs === 0
                            ? '1 ms 미만'
                            : formatNumber(latest?.latencyMs, ' ms')}
                        </strong>
                      </span>
                      <span>
                        손실 <strong>{formatNumber(latest?.packetLossPercent, '%')}</strong>
                      </span>
                      <DataFreshness metric={latest} />
                    </>
                  ) : (
                    <>
                      <span>
                        CPU <strong>{formatNumber(latest?.cpuPercent, '%')}</strong>
                      </span>
                      <span>
                        Memory <strong>{formatNumber(latest?.memoryPercent, '%')}</strong>
                      </span>
                      <span>
                        In <strong>{formatNumber(latest?.networkInMbps, ' Mbps')}</strong>
                      </span>
                      <span>
                        Out <strong>{formatNumber(latest?.networkOutMbps, ' Mbps')}</strong>
                      </span>
                    </>
                  )}
                </div>
                <LiveMetricChart
                  deviceName={chartDevice.name}
                  metricHistory={history}
                  collectionMode={chartDevice.collectionMode}
                />
              </>
            ) : (
              <div className="panel">
                <EmptyState
                  title="모니터링할 장비가 없습니다"
                  description="소유·관리 장비를 등록하거나 실제 로컬 관제 대상을 연결하세요."
                />
              </div>
            )}
          </section>
          <section className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">MONITORED DEVICES</span>
                <h2>장비 현황</h2>
              </div>
              <Link className="text-link" to="/devices">
                전체 보기 <Icon name="arrow" size={15} />
              </Link>
            </div>
            <DeviceTable devices={devices.slice(0, 6)} histories={histories} />
          </section>
          <section className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">RECENT ACTIVITY</span>
                <h2>최근 이벤트</h2>
              </div>
              <Link to="/alerts" className="text-link">
                전체 보기 <Icon name="arrow" size={15} />
              </Link>
            </div>
            <RecentEvents events={recentEvents} />
          </section>
        </>
      )}
    </div>
  )
}
