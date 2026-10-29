import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import type {
  DeviceMetricChartPoint,
} from '../../types/monitoring'

interface LiveMetricChartProps {
  deviceName: string
  metricHistory: DeviceMetricChartPoint[]
}

export const LiveMetricChart = ({
  deviceName,
  metricHistory,
}: LiveMetricChartProps) => {
  return (
    <section>
      <h2>{deviceName} 실시간 Metric</h2>

      {metricHistory.length === 0 ? (
        <p>실시간 데이터를 기다리고 있습니다.</p>
      ) : (
        <>
          <h3>Latency</h3>

          <div style={{ width: '100%', height: 250 }}>
            <ResponsiveContainer>
              <LineChart data={metricHistory}>
                <CartesianGrid />

                <XAxis
                  dataKey="time"
                  minTickGap={30}
                />

                <YAxis
                  unit="ms"
                  domain={[0, 'auto']}
                />

                <Tooltip />

                <Line
                  type="monotone"
                  dataKey="latencyMs"
                  name="Latency"
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <h3>Packet Loss</h3>

          <div style={{ width: '100%', height: 250 }}>
            <ResponsiveContainer>
              <LineChart data={metricHistory}>
                <CartesianGrid />

                <XAxis
                  dataKey="time"
                  minTickGap={30}
                />

                <YAxis
                  unit="%"
                  domain={[0, 100]}
                />

                <Tooltip />

                <Line
                  type="monotone"
                  dataKey="packetLossPercent"
                  name="Packet Loss"
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  )
}