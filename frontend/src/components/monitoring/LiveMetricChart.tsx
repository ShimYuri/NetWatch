import { memo, useMemo } from 'react'
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { DeviceMetricMessage } from '../../types/monitoring'
import type { CollectionMode } from '../../types/device'
import { EmptyState } from '../ui/PageState'
import { SourceBadge } from '../ui/StatusBadge'

interface Props { deviceName: string; metricHistory: DeviceMetricMessage[]; collectionMode: CollectionMode }
export const LiveMetricChart = memo(function LiveMetricChart({ deviceName, metricHistory, collectionMode }: Props) {
  const data = useMemo(() => metricHistory.map(m => ({
    ...m, time: new Date(m.collectedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    cpuPercent: m.cpuPercent == null ? null : Math.round(m.cpuPercent * 10) / 10,
    memoryPercent: m.memoryPercent == null ? null : Math.round(m.memoryPercent * 10) / 10,
    networkInMbps: m.networkInMbps == null ? null : Math.round(m.networkInMbps * 10) / 10,
    networkOutMbps: m.networkOutMbps == null ? null : Math.round(m.networkOutMbps * 10) / 10,
  })), [metricHistory])
  const axes = <><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#e7ece8" /><XAxis dataKey="time" tickLine={false} axisLine={false} minTickGap={45} tick={{ fontSize: 10, fill: '#88938c' }} /><Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e0e6e1', fontSize: 12 }} /></>
  const empty = <EmptyState title="수집 데이터를 기다리고 있습니다" description="첫 번째 수집이 완료되면 그래프가 표시됩니다." />
  return <section className="chart-grid" aria-label={`${deviceName} 성능 그래프`}>
    <article className="panel"><div className="panel-heading"><div><span className="eyebrow">RESOURCE USAGE</span><h2>CPU · 메모리</h2></div><SourceBadge source={collectionMode} /></div>
      {collectionMode === 'PING' ? <EmptyState title="성능 수집기가 연결되지 않았습니다" description="Ping으로 CPU와 메모리를 측정할 수 없습니다. 시뮬레이션 장비에서 시연할 수 있습니다." /> : data.length === 0 ? empty : <>
        <div className="chart-legend"><span><i className="legend-green" />CPU</span><span><i className="legend-gray" />메모리</span><small>사용률 %</small></div>
        <div className="chart-box"><ResponsiveContainer><AreaChart data={data} margin={{ top: 14, right: 12, left: -20, bottom: 0 }}>{axes}<YAxis domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#88938c' }} /><Area type="monotone" dataKey="cpuPercent" name="CPU (%)" stroke="#557c66" fill="#e8f0e9" strokeWidth={2} isAnimationActive={false} /><Area type="monotone" dataKey="memoryPercent" name="메모리 (%)" stroke="#a0afa4" fill="transparent" strokeWidth={1.5} isAnimationActive={false} /></AreaChart></ResponsiveContainer></div></>}
    </article>
    <article className="panel"><div className="panel-heading"><div><span className="eyebrow">NETWORK THROUGHPUT</span><h2>네트워크 트래픽</h2></div><SourceBadge source={collectionMode} /></div>
      {collectionMode === 'PING' ? <EmptyState title="트래픽 측정값이 없습니다" description="실제 트래픽은 SNMP 또는 별도 에이전트 연동이 필요합니다." /> : data.length === 0 ? empty : <>
        <div className="chart-legend"><span><i className="legend-green" />수신 In</span><span><i className="legend-gray" />송신 Out</span><small>Mbps</small></div>
        <div className="chart-box"><ResponsiveContainer><AreaChart data={data} margin={{ top: 14, right: 12, left: -20, bottom: 0 }}>{axes}<YAxis domain={[0, 'auto']} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#88938c' }} /><Area type="monotone" dataKey="networkInMbps" name="In (Mbps)" stroke="#557c66" fill="#edf3ee" strokeWidth={2} isAnimationActive={false} /><Area type="monotone" dataKey="networkOutMbps" name="Out (Mbps)" stroke="#a0afa4" fill="transparent" strokeWidth={1.5} isAnimationActive={false} /></AreaChart></ResponsiveContainer></div></>}
    </article>
    <article className="panel ping-chart"><div className="panel-heading"><div><span className="eyebrow">CONNECTIVITY</span><h2>응답 지연 · 패킷 손실</h2></div><span className="muted small">최근 {data.length}개 표본</span></div>
      {data.length === 0 ? empty : <div className="chart-box"><ResponsiveContainer><LineChart data={data} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>{axes}<YAxis yAxisId="latency" domain={[0, 'auto']} unit="ms" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#88938c' }} /><YAxis yAxisId="loss" orientation="right" domain={[0, 100]} unit="%" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#88938c' }} /><Line yAxisId="latency" dataKey="latencyMs" name="지연시간 (ms)" stroke="#557c66" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} /><Line yAxisId="loss" dataKey="packetLossPercent" name="패킷 손실 (%)" stroke="#c3945c" strokeDasharray="5 4" dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer></div>}
    </article>
  </section>
})
