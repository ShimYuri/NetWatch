import { memo, useEffect, useMemo, useState } from 'react'
import { useMonitoring } from '../../context/MonitoringContext'
import { useTraffic } from '../../context/TrafficContext'
import { getTraffic } from '../../api/trafficApi'
import { getApiError } from '../../api/client'
import {
  latestInterfaces,
  trafficKey,
  isTrafficStale,
  formatBytes,
  trafficStatusLabel,
} from '../../utils/traffic'
import { formatDate, formatNumber } from '../../utils/format'
import { LiveMetricChart } from './LiveMetricChart'
import { EmptyState } from '../ui/PageState'
import type { DeviceMetricMessage } from '../../types/monitoring'
import './traffic.css'
const noPingMetrics: DeviceMetricMessage[] = []
export const TrafficPanel = memo(function TrafficPanel({
  deviceId,
}: {
  deviceId?: number
}) {
  const { devices, connectionVersion, now } = useMonitoring()
  const { rows, error, merge } = useTraffic()
  const [chosenDevice, setChosenDevice] = useState<number | null>(null)
  const [chosenInterface, setChosenInterface] = useState('')
  const [minutes, setMinutes] = useState(15)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const id =
    deviceId ??
    chosenDevice ??
    devices.find((d) => d.localBinding === 'LOCAL_HOST')?.id ??
    devices[0]?.id
  const device = devices.find((d) => d.id === id)
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    void getTraffic(id, minutes, controller.signal)
      .then((history) => {
        if (!controller.signal.aborted) {
          merge(history)
          setLoadError(null)
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setLoadError(getApiError(cause))
      })
    return () => controller.abort()
  }, [id, minutes, connectionVersion, retry, merge])
  const interfaces = useMemo(
    () => latestInterfaces(rows.filter((s) => s.deviceId === id)),
    [rows, id],
  )
  const latest =
    interfaces.find((s) => trafficKey(s) === chosenInterface) ??
    interfaces.find((s) => s.primaryInterface) ??
    interfaces[0]
  const key = latest ? trafficKey(latest) : null
  const history = useMemo(
    () =>
      rows.filter(
        (s) =>
          trafficKey(s) === key &&
          Date.parse(s.counterAt) >= now - minutes * 60000,
      ),
    [rows, key, now, minutes],
  )
  const stale = latest ? isTrafficStale(latest, now) : true
  const validRate = latest?.status === 'OK' && !stale
  return (
    <section
      className="traffic-panel panel"
      aria-label="실측 인터페이스 트래픽"
    >
      <div className="panel-heading">
        <div>
          <span className="eyebrow">REAL INTERFACE THROUGHPUT</span>
          <h2>실시간 인터페이스 트래픽</h2>
        </div>
        <span className="source-badge">
          {latest?.dataSource === 'SNMP'
            ? 'SNMP · 해당 인터페이스'
            : 'LOCAL OS · 실행 PC'}
        </span>
      </div>
      <div className="traffic-controls">
        {!deviceId && (
          <label>
            장비
            <select
              aria-label="트래픽 장비"
              value={id ?? ''}
              onChange={(e) => {
                setChosenDevice(Number(e.target.value))
                setChosenInterface('')
              }}
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          인터페이스
          <select
            aria-label="트래픽 인터페이스"
            value={key ?? ''}
            onChange={(e) => setChosenInterface(e.target.value)}
          >
            {!interfaces.length && <option value="">데이터 없음</option>}
            {interfaces.map((s) => (
              <option key={trafficKey(s)} value={trafficKey(s)}>
                {s.interfaceName} · {s.interfaceKind}
                {s.primaryInterface ? ' · 기본 경로' : ''} · {s.dataSource}
              </option>
            ))}
          </select>
        </label>
        <label>
          조회 기간
          <select
            aria-label="트래픽 조회 기간"
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
          >
            {[5, 15, 60].map((n) => (
              <option key={n} value={n}>
                최근 {n}분
              </option>
            ))}
          </select>
        </label>
        <button
          className="button secondary"
          onClick={() => setRetry((n) => n + 1)}
        >
          이력 새로고침
        </button>
      </div>
      <p className="traffic-scope-note">
        {latest?.dataSource === 'SNMP'
          ? '선택한 SNMP 인터페이스의 실측값입니다. WAN 여부·다른 포트와의 연결은 추정하지 않습니다.'
          : '백엔드 실행 PC의 OS 카운터입니다. 공유기 전체 WAN 트래픽을 의미하지 않습니다.'}{' '}
        CPU·메모리는 수집하지 않습니다.
      </p>
      {(error || loadError) && (
        <div className="notice warning" role="alert">
          {loadError ?? error} 마지막 관측은 유지하며 최신값으로 간주하지
          않습니다.
        </div>
      )}
      {!latest ? (
        <EmptyState
          title="트래픽 데이터 없음"
          description="실행 PC의 로컬 관제 등록 또는 승인된 SNMP 수집이 필요합니다. Ping으로 트래픽을 추정하지 않습니다."
        />
      ) : (
        <>
          <div
            className={`traffic-state ${stale || latest.status !== 'OK' ? 'attention' : ''}`}
            role="status"
          >
            <span>
              {stale
                ? '⚠ 데이터 갱신 중단 · 현재 속도 확인 불가'
                : latest.status === 'OK'
                  ? '● ' + trafficStatusLabel.OK
                  : '⚠ ' + trafficStatusLabel[latest.status]}
            </span>
            <time dateTime={latest.counterAt}>
              마지막 측정 {formatDate(latest.counterAt)}
            </time>
          </div>
          <div className="traffic-readings">
            <div>
              <span>↓ 수신 RX</span>
              <strong>
                {validRate
                  ? formatNumber(latest.rxMbps, ' Mbps')
                  : '데이터 없음'}
              </strong>
              <small>누적 {formatBytes(latest.rxBytes)}</small>
            </div>
            <div>
              <span>↑ 송신 TX</span>
              <strong>
                {validRate
                  ? formatNumber(latest.txMbps, ' Mbps')
                  : '데이터 없음'}
              </strong>
              <small>누적 {formatBytes(latest.txBytes)}</small>
            </div>
            <div>
              <span>오류 / 폐기 패킷</span>
              <strong className="traffic-counter">
                {latest.errors ?? '미지원'} / {latest.discards ?? '미지원'}
              </strong>
              <small>
                {latest.counterBits}비트 카운터 ·{' '}
                {latest.connected ? '연결 관측' : '연결 확인 불가'}
              </small>
            </div>
          </div>
          {latest.errorCode && (
            <p className="traffic-error">수집 오류: {latest.errorCode}</p>
          )}
          <LiveMetricChart
            deviceName={device?.name ?? '선택 장비'}
            collectionMode={device?.collectionMode ?? 'PING'}
            metricHistory={noPingMetrics}
            trafficHistory={history}
          />
          <p className="traffic-scope-note">
            실제 카운터 시각 차이로 계산 · 첫 표본/초기화/30초 초과 공백은 속도
            없음 · 선이 끊긴 구간은 미측정 · 조회 최대 2,000개, 브라우저 전체
            최대 4,096개 표본
          </p>
        </>
      )}
    </section>
  )
})
export function TrafficMini({ deviceId }: { deviceId: number }) {
  const { rows } = useTraffic()
  const { now } = useMonitoring()
  const latest =
    latestInterfaces(rows.filter((s) => s.deviceId === deviceId)).find(
      (s) => s.primaryInterface,
    ) ?? latestInterfaces(rows.filter((s) => s.deviceId === deviceId))[0]
  if (!latest)
    return (
      <p className="inspector-source-note">
        인터페이스 트래픽 데이터 없음 · Ping으로 추정하지 않습니다.
      </p>
    )
  return (
    <p className="inspector-source-note">
      <strong>
        {latest.dataSource} · {latest.interfaceName}
      </strong>
      <br />
      {latest.status === 'OK' && !isTrafficStale(latest, now)
        ? `RX ${formatNumber(latest.rxMbps, ' Mbps')} / TX ${formatNumber(latest.txMbps, ' Mbps')}`
        : '현재 속도 데이터 없음'}
      <br />
      {formatDate(latest.counterAt)}
    </p>
  )
}
