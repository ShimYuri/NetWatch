import { useEffect, useState, useCallback } from 'react'
import { getDevices } from './api/deviceApi'
import type { Device } from './types/device'
import { useMonitoringSocket } from './hooks/useMonitoringSocket'
import type {
  DeviceMetricChartPoint,
  DeviceMetricMessage,
  DeviceStatusMessage,
} from './types/monitoring'
import { LiveMetricChart } from './components/monitoring/LiveMetricChart'
import './App.css'

import StatusSummary from './components/dashboard/StatusSummary'


function App() {
  const [devices, setDevices] = useState<Device[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [metricHistoryByDevice, setMetricHistoryByDevice] =
    useState<Record<number, DeviceMetricChartPoint[]>>({})

  const chartDevice = devices[0]

  // 첫번째 장비를 차트에 표시함
  const chartMetricHistory =
    chartDevice
      ? metricHistoryByDevice[chartDevice.id] ?? []
      : []

  const handleDeviceStatusMessage =
    useCallback(
      (
        deviceStatusMessage: DeviceStatusMessage,
      ) => {
        setDevices(currentDevices =>
          currentDevices.map(device => {
            if (
              device.id
              !== deviceStatusMessage.deviceId
            ) {
              return device
            }

            return {
              ...device,
              status: deviceStatusMessage.status,
              updatedAt:
                deviceStatusMessage.statusChangedAt,
            }
          }),
        )
      },
      [],
    )

  // 선택한 장비의 Latency와 Packet Loss가 2초마다 차트에 새로 들어오고
  // 최근 60개만 유지함
  const handleDeviceMetricMessage =
    useCallback(
      (
        deviceMetricMessage: DeviceMetricMessage,
      ) => {
        const collectedTime =
          new Date(
            deviceMetricMessage.collectedAt,
          ).toLocaleTimeString()

        const newMetricPoint: DeviceMetricChartPoint = {
          collectedAt:
            deviceMetricMessage.collectedAt,
          time: collectedTime,
          latencyMs:
            deviceMetricMessage.latencyMs,
          packetLossPercent:
            deviceMetricMessage.packetLossPercent,
        }

        setMetricHistoryByDevice(currentHistory => {
          const currentDeviceHistory =
            currentHistory[
            deviceMetricMessage.deviceId
            ] ?? []

          const updatedDeviceHistory = [
            ...currentDeviceHistory,
            newMetricPoint,
          ].slice(-60)

          return {
            ...currentHistory,
            [deviceMetricMessage.deviceId]:
              updatedDeviceHistory,
          }
        })
      },
      [],
    )

  const socketConnectionStatus =
    useMonitoringSocket({
      onDeviceStatusMessage:
        handleDeviceStatusMessage,

      onDeviceMetricMessage:
        handleDeviceMetricMessage,
    })




  useEffect(() => {
    const fetchDevices = async () => {
      try {
        const data = await getDevices()
        setDevices(data)
      } catch (error) {
        console.error(error)
        setError('장비 정보를 불러오지 못했습니다.')
      } finally {
        setLoading(false)
      }
    }

    fetchDevices()
  }, [])

  if (loading) {
    return <div>장비 정보를 불러오는 중...</div>
  }

  if (error) {
    return <div>{error}</div>
  }

  return (
    <main>
      <h1>NetWatch</h1>
      <p>실시간 네트워크 관제 시스템</p>

      <p>
        WebSocket: {socketConnectionStatus}
      </p>

      <StatusSummary devices={devices} />

      <h2>Devices</h2>

      <table>
        <thead>
          <tr>
            <th>상태</th>
            <th>이름</th>
            <th>종류</th>
            <th>IP</th>
            <th>Hostname</th>
            <th>SNMP</th>
          </tr>
        </thead>

        <tbody>
          {devices.map((device) => (
            <tr key={device.id}>
              <td>{device.status}</td>
              <td>{device.name}</td>
              <td>{device.type}</td>
              <td>{device.ipAddress}</td>
              <td>{device.hostname ?? '-'}</td>
              <td>{device.snmpEnabled ? 'ON' : 'OFF'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {chartDevice && (
        <LiveMetricChart
          deviceName={chartDevice.name}
          metricHistory={chartMetricHistory}
        />
      )}
    </main>
  )
}

export default App