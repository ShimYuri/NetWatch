import { useEffect, useState } from 'react'
import { getNetworkQuality } from '../../api/qualityApi'
import type { NetworkQuality } from '../../api/qualityApi'
import { getApiError } from '../../api/client'
import { formatDate, formatNumber, formatLatency } from '../../utils/format'
import { useMonitoring } from '../../context/MonitoringContext'

export function NetworkQualityPanel({
  deviceId,
  session,
}: {
  deviceId: number
  session?: string | null
}) {
  const [minutes, setMinutes] = useState(15)
  const [result, setResult] = useState<{ key: string; data: NetworkQuality } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { connectionVersion } = useMonitoring()
  const key = `${deviceId}:${minutes}:${session}`
  useEffect(() => {
    let request: AbortController | null = null
    const load = async () => {
      request?.abort()
      request = new AbortController()
      const signal = request.signal
      try {
        const data = await getNetworkQuality(deviceId, minutes, signal)
        if (!signal.aborted) {
          setResult({ key, data })
          setError(null)
        }
      } catch (cause) {
        if (!signal.aborted) setError(getApiError(cause))
      }
    }
    void load()
    const timer = setInterval(() => void load(), 10000)
    return () => {
      clearInterval(timer)
      request?.abort()
    }
  }, [deviceId, minutes, session, key, connectionVersion])
  const data = result?.key === key ? result.data : null
  return (
    <section className="panel quality-panel" aria-label="실제 Ping 품질 통계">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">MEASURED NETWORK QUALITY</span>
          <h2>실제 Ping 품질</h2>
        </div>
        <select
          aria-label="품질 측정 기간"
          value={minutes}
          onChange={(event) => setMinutes(Number(event.target.value))}
        >
          <option value={5}>최근 5분</option>
          <option value={15}>최근 15분</option>
          <option value={60}>최근 1시간</option>
        </select>
      </div>
      {error && (
        <div className="notice danger" role="alert">
          {error} · 통계 갱신을 재시도합니다.
        </div>
      )}
      {!data ? (
        <p className="quality-description">
          {error ? '통계를 가져오지 못했습니다.' : '저장된 실제 표본을 조회하고 있습니다.'}
        </p>
      ) : (
        <>
          <div className="quality-grid">
            {[
              ['평균 응답', formatLatency(data.averageLatencyMs)],
              ['최소 응답', formatLatency(data.minLatencyMs)],
              ['최대 응답', formatLatency(data.maxLatencyMs)],
              ['응답 성공률', formatNumber(data.availabilityPercent, '%')],
              ['패킷 손실률', formatNumber(data.packetLossPercent, '%')],
              ['실제 ICMP 표본', `${data.sampleCount}회`],
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p className="quality-description">
            {formatDate(data.windowStart)} ~ {formatDate(data.windowEnd)} · 성공 {data.successCount}{' '}
            / 무응답 {data.failureCount} / 수집 오류 {data.collectionErrorCount}회<br />
            성공률은 실제 ICMP 표본 수 기준이며 시간 기준 가동률이 아닙니다. 수집 오류·미수집
            시간·과거 간격 저장 표본은 제외합니다. 10초마다 갱신합니다.
            {data.sampleCount === 0 && ' 측정 데이터가 없습니다.'}
          </p>
        </>
      )}
    </section>
  )
}
