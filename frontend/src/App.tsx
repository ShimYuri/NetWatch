import { useEffect, useState, useCallback } from 'react'
import { getDevices } from './api/deviceApi'
import type { Device } from './types/device'
import { useMonitoringSocket } from './hooks/useMonitoringSocket'
import type { DeviceStatusMessage } from './types/monitoring'
import './App.css'

import StatusSummary from './components/dashboard/StatusSummary'


function App() {
  const [devices, setDevices] = useState<Device[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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

  const socketConnectionStatus =
    useMonitoringSocket(
      handleDeviceStatusMessage,
    )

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
    </main>
  )
}

export default App