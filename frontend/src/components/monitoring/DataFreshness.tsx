import type { DeviceMetricMessage } from '../../types/monitoring'
import { useMonitoring } from '../../context/MonitoringContext'
import { measurementFreshness } from '../../utils/measurement'
import { formatDate } from '../../utils/format'

export function DataFreshness({ metric }: { metric?: DeviceMetricMessage }) {
  const { now } = useMonitoring()
  const freshness = measurementFreshness(metric, now)
  const labels = {
    EMPTY: '미측정',
    FRESH: '수집 중',
    STALE: '갱신 중단 · 확인 필요',
    ERROR: '수집 오류',
  }
  return (
    <span
      className={`freshness freshness-${freshness.toLowerCase()}`}
      title={`마지막 측정: ${metric ? formatDate(metric.collectedAt) : '데이터 없음'} · 30초 이상 갱신이 없으면 중단으로 표시`}
    >
      <span className="status-dot" />
      {metric?.collectionError === 'ROUTE_UNKNOWN'
        ? '경로 확인 불가'
        : metric?.collectionError === 'GATEWAY_MAPPING_CHANGED'
          ? '게이트웨이 매핑 확인'
          : labels[freshness]}
    </span>
  )
}
