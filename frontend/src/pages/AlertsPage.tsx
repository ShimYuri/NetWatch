import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMonitoring } from '../context/MonitoringContext'
import { getAlerts, getRecentEvents, getDeviceEvents } from '../api/eventApi'
import { getApiError } from '../api/client'
import type {
  MonitoringEventMessage,
  MonitoringEventSeverity,
  MonitoringEventStatus,
} from '../types/monitoring'
import { RecentEvents } from '../components/events/RecentEvents'
import { ErrorState, LoadingState } from '../components/ui/PageState'
import { mergeMonitoringEvents } from '../utils/monitoringEventUtils'
import { ConnectedCandidateAlerts } from '../components/connected/ConnectedCandidateAlerts'

export default function AlertsPage() {
  const { devices, events, connectionVersion } = useMonitoring()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<'alerts' | 'history'>('alerts')
  const [severity, setSeverity] = useState<MonitoringEventSeverity | ''>('')
  const [status, setStatus] = useState<MonitoringEventStatus | ''>('')
  const [fetched, setFetched] = useState<MonitoringEventMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const rawId = params.get('deviceId') ?? ''
  const deviceId =
    rawId && Number.isSafeInteger(Number(rawId)) && Number(rawId) > 0 ? Number(rawId) : undefined
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const result =
          tab === 'alerts'
            ? await getAlerts(
                { deviceId, severity: severity || undefined, status: status || undefined },
                controller.signal,
              )
            : deviceId
              ? await getDeviceEvents(deviceId, controller.signal)
              : await getRecentEvents(controller.signal)
        if (!controller.signal.aborted) {
          setFetched(result)
          setError(null)
        }
      } catch (cause) {
        if (!controller.signal.aborted) setError(getApiError(cause))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [deviceId, severity, status, tab, connectionVersion, retry])
  const visible = useMemo(
    () =>
      mergeMonitoringEvents(fetched, events)
        .filter(
          (e) =>
            (tab === 'history' || e.eventType !== 'STATUS_CHANGED') &&
            (!deviceId || e.deviceId === deviceId) &&
            (!severity || e.severity === severity) &&
            (!status || e.eventStatus === status),
        )
        .slice(0, 100),
    [fetched, events, tab, deviceId, severity, status],
  )
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">ALERTS & ACTIVITY</span>
          <h1>
            알림 · 이벤트<span className="heading-dot">.</span>
          </h1>
          <p>이상 징후를 확인하고, 발생부터 복구까지 추적하세요.</p>
        </div>
        <span className="live-label">
          <span className="status-dot" />
          실시간 이벤트 반영
        </span>
      </div>
      <ConnectedCandidateAlerts />
      <div className="notice">
        CPU·메모리 알림은 시뮬레이션 장비에서 제공됩니다. 실제 장비는 Ping 연결 상태와 지연시간을
        감시합니다.
      </div>
      <section className="panel">
        <div className="tabs" role="tablist" aria-label="이벤트 종류">
          <button
            role="tab"
            aria-selected={tab === 'alerts'}
            onClick={() => setTab('alerts')}
            className={tab === 'alerts' ? 'selected' : ''}
          >
            알림
          </button>
          <button
            role="tab"
            aria-selected={tab === 'history'}
            onClick={() => setTab('history')}
            className={tab === 'history' ? 'selected' : ''}
          >
            전체 이벤트
          </button>
        </div>
        <div className="filter-bar">
          <select
            aria-label="심각도 필터"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as MonitoringEventSeverity | '')}
          >
            <option value="">모든 심각도</option>
            <option value="CRITICAL">CRITICAL · 심각</option>
            <option value="WARNING">WARNING · 경고</option>
            <option value="INFO">INFO · 정보</option>
          </select>
          <select
            aria-label="알림 상태 필터"
            value={status}
            onChange={(e) => setStatus(e.target.value as MonitoringEventStatus | '')}
          >
            <option value="">모든 상태</option>
            <option value="ACTIVE">진행 중</option>
            <option value="RECOVERED">복구 · 기록됨</option>
          </select>
          <select
            aria-label="장비 필터"
            value={deviceId ?? ''}
            onChange={(e) => setParams(e.target.value ? { deviceId: e.target.value } : {})}
          >
            <option value="">모든 장비</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
            {deviceId && !devices.some((d) => d.id === deviceId) && (
              <option value={deviceId}>장비 #{deviceId}</option>
            )}
          </select>
          <span className="filter-count">최근 최대 100건 · {visible.length}개 표시</span>
        </div>
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={() => setRetry((n) => n + 1)} />
        ) : (
          <RecentEvents events={visible} />
        )}
      </section>
    </>
  )
}
