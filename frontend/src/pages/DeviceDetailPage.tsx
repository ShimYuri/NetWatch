import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getDevice, updateDevice } from '../api/deviceApi'
import { getDeviceMetrics } from '../api/metricApi'
import { getDeviceEvents } from '../api/eventApi'
import { getApiError } from '../api/client'
import type { Device } from '../types/device'
import type { MonitoringEventMessage } from '../types/monitoring'
import { useMonitoring } from '../context/MonitoringContext'
import { LiveMetricChart } from '../components/monitoring/LiveMetricChart'
import { RecentEvents } from '../components/events/RecentEvents'
import { DeviceForm } from '../components/devices/DeviceForm'
import { StatusBadge, SourceBadge } from '../components/ui/StatusBadge'
import { ErrorState, LoadingState } from '../components/ui/PageState'
import { formatDate, formatNumber, formatLatency, typeLabel } from '../utils/format'
import { mergeMonitoringEvents } from '../utils/monitoringEventUtils'
import { NetworkQualityPanel } from '../components/monitoring/NetworkQualityPanel'
import { DataFreshness } from '../components/monitoring/DataFreshness'
import { belongsToDevice } from '../utils/measurement'
import { TrafficPanel } from '../components/monitoring/TrafficPanel'
import { SnmpPanel } from '../components/monitoring/SnmpPanel'

function DeviceDetail({ id }: { id: number }) {
  const { devices, histories, events, connectionVersion, mergeHistory, refresh } = useMonitoring()
  const [snapshot, setSnapshot] = useState<Device | null>(null)
  const [historyEvents, setHistoryEvents] = useState<MonitoringEventMessage[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [retry, setRetry] = useState(0)
  const liveDevice = devices.find((d) => d.id === id)
  const mode = liveDevice?.collectionMode
  const scenario = liveDevice?.simulationScenario
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const [d, metrics, fetchedEvents] = await Promise.all([
          getDevice(id, controller.signal),
          getDeviceMetrics(id, controller.signal),
          getDeviceEvents(id, controller.signal),
        ])
        if (controller.signal.aborted) return
        setSnapshot(d)
        setHistoryEvents(fetchedEvents)
        mergeHistory(id, metrics)
        setError(null)
      } catch (cause) {
        if (!controller.signal.aborted) setError(getApiError(cause))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [id, connectionVersion, mergeHistory, mode, scenario, retry])
  const device = liveDevice ?? snapshot
  const deviceEvents = useMemo(
    () =>
      mergeMonitoringEvents(
        historyEvents,
        events.filter((e) => e.deviceId === id),
      ),
    [events, historyEvents, id],
  )
  if (loading) return <LoadingState />
  if (error || !device)
    return (
      <>
        <Link className="back-link" to="/devices">
          ← 장비 목록
        </Link>
        <ErrorState
          message={error ?? '장비를 찾을 수 없습니다.'}
          onRetry={() => setRetry((n) => n + 1)}
        />
      </>
    )
  const history = (histories[id] ?? []).filter((m) => belongsToDevice(m, device))
  const latest = history.at(-1)
  const lastResponse = history.findLast((m) => m.reachable)?.collectedAt ?? device.lastRespondedAt
  const activeAlerts = deviceEvents.filter(
    (e) => e.eventType !== 'STATUS_CHANGED' && e.eventStatus === 'ACTIVE',
  )
  return (
    <>
      <Link className="back-link" to="/devices">
        ← 장비 목록
      </Link>
      <div className="page-heading">
        <div>
          <span className="eyebrow">DEVICE MONITORING</span>
          <h1>
            {device.name}
            <span className="heading-dot">.</span>
          </h1>
          <p>
            {device.ipAddress} <span className="divider">/</span> {typeLabel[device.type]}{' '}
            <span className="divider">/</span> <SourceBadge source={device.collectionMode} />
          </p>
        </div>
        <div className="heading-actions">
          <StatusBadge status={device.status} source={device.collectionMode} />
          <button className="button secondary" onClick={() => setEditing(true)}>
            정보 수정
          </button>
        </div>
      </div>
      {device.collectionMode === 'SIMULATION' && (
        <div className="notice">
          시연용 장비입니다. 아래 CPU·메모리·트래픽 및 연결 상태는 생성된 데이터이며 실제 측정값이
          아닙니다. 현재 시나리오: <strong>{device.simulationScenario}</strong>
        </div>
      )}
      <div className="measurement-status">
        <DataFreshness metric={latest} />
        <span>마지막 측정 {latest ? formatDate(latest.collectedAt) : '데이터 없음'}</span>
        {latest?.collectionError && (
          <span>
            수집 오류: {latest.collectionError} · 네트워크 응답 여부를 판단할 수 없습니다.
          </span>
        )}
      </div>
      {device.collectionMode === 'PING' && (
        <NetworkQualityPanel deviceId={id} session={device.monitoringStartedAt} />
      )}
      {device.collectionMode !== 'SIMULATION' && (
        <>
          <TrafficPanel deviceId={id} />
          <SnmpPanel deviceId={id} />
        </>
      )}
      {device.collectionMode === 'SIMULATION' && (
        <section className="detail-metrics">
          {[
            ['CPU 사용률', formatNumber(latest?.cpuPercent, '%'), '시뮬레이션 데이터'],
            ['Memory 사용률', formatNumber(latest?.memoryPercent, '%'), '시뮬레이션 데이터'],
            ['Network In', formatNumber(latest?.networkInMbps, ' Mbps'), '시뮬레이션 수신 트래픽'],
            [
              'Network Out',
              formatNumber(latest?.networkOutMbps, ' Mbps'),
              '시뮬레이션 송신 트래픽',
            ],
          ].map(([label, value, description]) => (
            <article className="detail-metric" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
              <small>{description}</small>
            </article>
          ))}
        </section>
      )}
      <section className="panel device-information">
        <div className="panel-heading">
          <h2>장비 정보</h2>
          <span className="muted small">마지막 수집 {formatDate(latest?.collectedAt)}</span>
        </div>
        <dl className="information-grid">
          <div>
            <dt>IP 주소</dt>
            <dd className="mono">{device.ipAddress}</dd>
          </div>
          <div>
            <dt>호스트명</dt>
            <dd>{device.hostname || '미지정'}</dd>
          </div>
          <div>
            <dt>
              {device.collectionMode === 'LOCAL_INTERFACE' ? '마지막 연결 확인' : '마지막 응답'}
            </dt>
            <dd>{formatDate(lastResponse)}</dd>
          </div>
          <div>
            <dt>응답 지연</dt>
            <dd>
              {device.collectionMode === 'LOCAL_INTERFACE'
                ? '측정 미지원'
                : formatLatency(latest?.latencyMs)}
            </dd>
          </div>
          <div>
            <dt>패킷 손실</dt>
            <dd>
              {device.collectionMode === 'LOCAL_INTERFACE'
                ? '측정 미지원'
                : formatNumber(latest?.packetLossPercent, '%')}
            </dd>
          </div>
          <div>
            <dt>연속 관측 실패</dt>
            <dd>
              {latest
                ? (device.consecutiveFailures ?? latest.consecutiveFailures ?? '기록 없음')
                : '미측정'}
            </dd>
          </div>
          <div>
            <dt>SNMP 설정</dt>
            <dd>{device.snmpEnabled ? '사용 설정됨 · 상세 관제에서 상태 확인' : '사용 안 함'}</dd>
          </div>
        </dl>
      </section>
      <LiveMetricChart
        deviceName={device.name}
        metricHistory={history}
        collectionMode={device.collectionMode}
      />
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">ACTIVE ALERTS</span>
            <h2>
              진행 중인 알림 <span className="count-badge">{activeAlerts.length}</span>
            </h2>
          </div>
          <Link className="text-link" to={`/alerts?deviceId=${id}`}>
            알림 보기 ↗
          </Link>
        </div>
        <RecentEvents events={activeAlerts} />
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">EVENT HISTORY</span>
            <h2>상태 변경 · 이벤트 이력</h2>
          </div>
          <span className="muted small">최근 100건 조회</span>
        </div>
        <RecentEvents events={deviceEvents.slice(0, 100)} />
      </section>
      {editing && (
        <DeviceForm
          device={device}
          onClose={() => setEditing(false)}
          onSave={async (request) => {
            await updateDevice(id, request)
            await refresh()
            setRetry((n) => n + 1)
          }}
        />
      )}
    </>
  )
}
export default function DeviceDetailPage() {
  const { deviceId } = useParams()
  const id = Number(deviceId)
  if (!Number.isSafeInteger(id) || id <= 0)
    return <ErrorState message="올바르지 않은 장비 ID입니다." />
  return <DeviceDetail key={id} id={id} />
}
