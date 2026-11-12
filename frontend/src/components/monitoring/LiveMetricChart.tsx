import { LocalInterfaceHistory } from './LocalInterfaceHistory'
import { memo, useMemo } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { DeviceMetricMessage } from '../../types/monitoring'
import type { CollectionMode } from '../../types/device'
import { EmptyState } from '../ui/PageState'
import { SourceBadge } from '../ui/StatusBadge'
import type { TrafficSample } from '../../types/traffic'
import { trafficChartRows } from '../../utils/traffic'

interface Props {
  deviceName: string
  metricHistory: DeviceMetricMessage[]
  collectionMode: CollectionMode
  trafficHistory?: TrafficSample[]
}
export const LiveMetricChart = memo(function LiveMetricChart({
  deviceName,
  metricHistory,
  collectionMode,
  trafficHistory,
}: Props) {
  const data = useMemo(
    () =>
      metricHistory.map((m) => ({
        ...m,
        time: new Date(m.collectedAt).toLocaleTimeString('ko-KR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        cpuPercent: m.cpuPercent == null ? null : Math.round(m.cpuPercent * 10) / 10,
        memoryPercent: m.memoryPercent == null ? null : Math.round(m.memoryPercent * 10) / 10,
        networkInMbps: m.networkInMbps == null ? null : Math.round(m.networkInMbps * 10) / 10,
        networkOutMbps: m.networkOutMbps == null ? null : Math.round(m.networkOutMbps * 10) / 10,
      })),
    [metricHistory],
  )
  const axes = (
    <>
      <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--border-subtle)" />
      <XAxis
        dataKey="time"
        tickLine={false}
        axisLine={false}
        minTickGap={45}
        tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
      />
      <Tooltip
        contentStyle={{
          borderRadius: 10,
          border: '1px solid var(--border)',
          fontSize: 12,
          background: 'var(--surface)',
          color: 'var(--text-primary)',
        }}
      />
    </>
  )
  const simulated = collectionMode === 'SIMULATION'
  const empty = (
    <EmptyState
      title="수집 데이터를 기다리고 있습니다"
      description="첫 번째 수집이 완료되면 그래프가 표시됩니다."
    />
  )
  if (trafficHistory) return <InterfaceTrafficChart history={trafficHistory} />
  if (collectionMode === 'LOCAL_INTERFACE') return <LocalInterfaceHistory history={metricHistory} />
  return (
    <section className="chart-grid" aria-label={`${deviceName} 성능 그래프`}>
      {simulated && (
        <>
          <article className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">RESOURCE USAGE</span>
                <h2>CPU · 메모리</h2>
              </div>
              <SourceBadge source={collectionMode} />
            </div>
            {data.length === 0 ? (
              empty
            ) : (
              <>
                <div className="chart-legend">
                  <span>
                    <i className="legend-green" />
                    CPU
                  </span>
                  <span>
                    <i className="legend-gray" />
                    메모리
                  </span>
                  <small>사용률 %</small>
                </div>
                <div className="chart-box">
                  <ResponsiveContainer>
                    <AreaChart data={data} margin={{ top: 14, right: 12, left: -20, bottom: 0 }}>
                      {axes}
                      <YAxis
                        domain={[0, 100]}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                      />
                      <Area
                        type="monotone"
                        dataKey="cpuPercent"
                        name="CPU (%)"
                        stroke="var(--chart-primary)"
                        fill="var(--chart-fill)"
                        strokeWidth={2}
                        isAnimationActive={false}
                      />
                      <Area
                        type="monotone"
                        dataKey="memoryPercent"
                        name="메모리 (%)"
                        stroke="var(--chart-secondary)"
                        fill="transparent"
                        strokeWidth={1.5}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </article>
          <article className="panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">NETWORK THROUGHPUT</span>
                <h2>네트워크 트래픽</h2>
              </div>
              <SourceBadge source={collectionMode} />
            </div>
            {data.length === 0 ? (
              empty
            ) : (
              <>
                <div className="chart-legend">
                  <span>
                    <i className="legend-green" />
                    수신 In
                  </span>
                  <span>
                    <i className="legend-gray" />
                    송신 Out
                  </span>
                  <small>Mbps</small>
                </div>
                <div className="chart-box">
                  <ResponsiveContainer>
                    <AreaChart data={data} margin={{ top: 14, right: 12, left: -20, bottom: 0 }}>
                      {axes}
                      <YAxis
                        domain={[0, 'auto']}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                      />
                      <Area
                        type="monotone"
                        dataKey="networkInMbps"
                        name="In (Mbps)"
                        stroke="var(--chart-primary)"
                        fill="var(--chart-fill)"
                        strokeWidth={2}
                        isAnimationActive={false}
                      />
                      <Area
                        type="monotone"
                        dataKey="networkOutMbps"
                        name="Out (Mbps)"
                        stroke="var(--chart-secondary)"
                        fill="transparent"
                        strokeWidth={1.5}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </article>
        </>
      )}
      {!simulated && (
        <p className="chart-capability-note">
          실제 ICMP 표본의 지연·손실을 표시합니다. CPU·메모리·인터페이스 트래픽은 Ping으로 측정할 수
          없습니다. 그래프의 0ms는 Windows Ping의 1ms 미만 응답입니다.
        </p>
      )}
      <article className="panel ping-chart">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">CONNECTIVITY</span>
            <h2>응답 지연 · 패킷 손실</h2>
          </div>
          <span className="muted small">최근 {data.length}개 표본</span>
        </div>
        {data.length === 0 ? (
          empty
        ) : (
          <div className="chart-box">
            <ResponsiveContainer>
              <LineChart data={data} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>
                {axes}
                <YAxis
                  yAxisId="latency"
                  domain={[0, 'auto']}
                  unit="ms"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                />
                <YAxis
                  yAxisId="loss"
                  orientation="right"
                  domain={[0, 100]}
                  unit="%"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                />
                <Line
                  yAxisId="latency"
                  dataKey="latencyMs"
                  name="지연시간 (ms)"
                  stroke="var(--chart-primary)"
                  strokeWidth={2}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="loss"
                  dataKey="packetLossPercent"
                  name="패킷 손실 (최근 최대 100회, %)"
                  stroke="var(--chart-warning)"
                  strokeDasharray="5 4"
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </article>
    </section>
  )
})

const InterfaceTrafficChart = memo(function InterfaceTrafficChart({
  history,
}: {
  history: TrafficSample[]
}) {
  const data = useMemo(() => trafficChartRows(history), [history])
  if (!data.some((s) => s.rx !== null || s.tx !== null))
    return (
      <EmptyState
        title="속도 데이터를 기다리고 있습니다"
        description="두 번의 유효한 64비트 카운터 측정이 필요합니다. 첫 표본·초기화·수집 공백은 0 Mbps로 표시하지 않습니다."
      />
    )
  return (
    <div className="traffic-plot" aria-label="실측 RX TX 그래프">
      <div className="chart-legend">
        <span>
          <i className="legend-green" />
          RX 수신
        </span>
        <span>
          <i className="legend-gray" />
          TX 송신
        </span>
        <small>Mbps · 실제 측정 시각</small>
      </div>
      <div className="chart-box">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 10, right: 15, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--border-subtle)" />
            <XAxis
              dataKey="time"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(v) => new Date(v).toLocaleTimeString('ko-KR')}
              minTickGap={50}
              tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
            />
            <YAxis domain={[0, 'auto']} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} />
            <Tooltip
              labelFormatter={(v) => new Date(Number(v)).toLocaleTimeString('ko-KR')}
              contentStyle={{
                background: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            />
            <Line
              dataKey="rx"
              name="RX (Mbps)"
              stroke="var(--chart-primary)"
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="tx"
              name="TX (Mbps)"
              stroke="var(--chart-secondary)"
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
})
