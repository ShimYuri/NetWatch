import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import {
  Link,
  useParams,
} from 'react-router-dom'

import { getDevice } from '../api/deviceApi'
import { getDeviceMetrics } from '../api/metricApi'
import { getDeviceEvents } from '../api/eventApi'

import type {
  DeviceMetricChartPoint,
  DeviceMetricMessage,
  DeviceStatusMessage,
  MonitoringEventMessage,
} from '../types/monitoring'
import type { Device } from '../types/device'

import { useMonitoringSocket } from '../hooks/useMonitoringSocket'
import { LiveMetricChart } from '../components/monitoring/LiveMetricChart'
import { RecentEvents } from '../components/events/RecentEvents'
import { mergeMonitoringEvents } from '../utils/monitoringEventUtils'

// REST Metric과 WebSocket Metric을
// Recharts에서 사용할 데이터 구조로 변환한다.
const toMetricChartPoint = (
  deviceMetric: DeviceMetricMessage,
): DeviceMetricChartPoint => {
  return {
    collectedAt:
      deviceMetric.collectedAt,

    time:
      new Date(
        deviceMetric.collectedAt,
      ).toLocaleTimeString(),

    latencyMs:
      deviceMetric.latencyMs,

    packetLossPercent:
      deviceMetric.packetLossPercent,
  }
}


// 과거 Metric과 실시간 Metric을 합치고
// 최근 60개만 유지한다.
const mergeMetricHistory = (
  ...metricLists: DeviceMetricChartPoint[][]
): DeviceMetricChartPoint[] => {
  const metricsByCollectedAt =
    new Map<string, DeviceMetricChartPoint>()

  metricLists.forEach(metricList => {
    metricList.forEach(metric => {
      // 같은 시간의 데이터가 들어오면 최신 값으로 교체한다.
      metricsByCollectedAt.set(
        metric.collectedAt,
        metric,
      )
    })
  })

  return Array.from(
    metricsByCollectedAt.values(),
  )
    .sort(
      (firstMetric, secondMetric) =>
        new Date(
          firstMetric.collectedAt,
        ).getTime()
        - new Date(
          secondMetric.collectedAt,
        ).getTime(),
    )
    // 가장 최근 60개만 차트에 유지한다.
    .slice(-60)
}


function DeviceDetailPage() {
  const { deviceId } =
    useParams<{ deviceId: string }>()

  // URL parameter는 문자열이므로 숫자로 변환한다.
  const parsedDeviceId =
    Number(deviceId)

  const hasValidDeviceId =
    deviceId !== undefined
    && Number.isInteger(parsedDeviceId)
    && parsedDeviceId > 0


  const [device, setDevice] =
    useState<Device | null>(null)

  const [metricHistory, setMetricHistory] =
    useState<DeviceMetricChartPoint[]>([])

    const [deviceEvents, setDeviceEvents] =
    useState<MonitoringEventMessage[]>([])

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState<string | null>(null)


  // --------------------------------------------------
  // 실시간 장비 상태 변경 처리
  // --------------------------------------------------

  const handleDeviceStatusMessage =
    useCallback(
      (
        deviceStatusMessage:
          DeviceStatusMessage,
      ) => {
        setDevice(currentDevice => {
          if (
            !currentDevice
            || currentDevice.id
              !== deviceStatusMessage.deviceId
          ) {
            return currentDevice
          }

          // 현재 상세 화면의 장비 상태만 갱신한다.
          return {
            ...currentDevice,
            status:
              deviceStatusMessage.status,
            updatedAt:
              deviceStatusMessage.statusChangedAt,
          }
        })
      },
      [],
    )


  // --------------------------------------------------
  // 실시간 Metric 처리
  // --------------------------------------------------

  const handleDeviceMetricMessage =
    useCallback(
      (
        deviceMetricMessage:
          DeviceMetricMessage,
      ) => {
        // 현재 보고 있는 장비의 Metric만 사용한다.
        if (
          deviceMetricMessage.deviceId
          !== parsedDeviceId
        ) {
          return
        }

        const newMetricPoint =
          toMetricChartPoint(
            deviceMetricMessage,
          )

        setMetricHistory(
          currentHistory =>
            mergeMetricHistory(
              currentHistory,
              [newMetricPoint],
            ),
        )
      },
      [parsedDeviceId],
    )

    const handleMonitoringEventMessage =
  useCallback(
    (
      monitoringEventMessage:
        MonitoringEventMessage,
    ) => {
      // 현재 보고 있는 장비의 이벤트만 처리한다.
      if (
        monitoringEventMessage.deviceId
        !== parsedDeviceId
      ) {
        return
      }

      setDeviceEvents(currentEvents =>
        // 새 장애는 추가하고,
        // 같은 eventId의 복구 메시지는 기존 이벤트를 갱신한다.
        mergeMonitoringEvents(
          currentEvents,
          [monitoringEventMessage],
        ),
      )
    },
    [parsedDeviceId],
  )
  
  // 상세 페이지에서는 현재
  // Device 상태와 Metric만 구독해 사용한다.
 const socketConnectionStatus =
  useMonitoringSocket({
    onDeviceStatusMessage:
      handleDeviceStatusMessage,

    onDeviceMetricMessage:
      handleDeviceMetricMessage,

    // 현재 장비의 장애/복구 이벤트도 실시간으로 수신한다.
    onMonitoringEventMessage:
      handleMonitoringEventMessage,
  })




  // --------------------------------------------------
  // 장비 기본 정보 조회
  // --------------------------------------------------

  useEffect(() => {
    const loadDevice = async () => {
      if (!hasValidDeviceId) {
        setError(
          '올바르지 않은 장비 ID입니다.',
        )
        setLoading(false)
        return
      }

      try {
        const fetchedDevice =
          await getDevice(
            parsedDeviceId,
          )

        setDevice(fetchedDevice)
      } catch (error) {
        console.error(
          '장비 상세 정보를 불러오지 못했습니다.',
          error,
        )

        setError(
          '장비 상세 정보를 불러오지 못했습니다.',
        )
      } finally {
        setLoading(false)
      }
    }

    void loadDevice()
  }, [
    hasValidDeviceId,
    parsedDeviceId,
  ])


  // --------------------------------------------------
  // DB에 저장된 기존 Metric 이력 조회
  // --------------------------------------------------

  useEffect(() => {
    const loadMetricHistory =
      async () => {
        if (!hasValidDeviceId) {
          return
        }

        try {
          const fetchedMetrics =
            await getDeviceMetrics(
              parsedDeviceId,
            )

          const fetchedMetricHistory =
            fetchedMetrics.map(
              toMetricChartPoint,
            )

          setMetricHistory(
            currentHistory =>
              // REST 요청 중 WebSocket Metric이 들어왔을 수도 있으므로
              // 기존 실시간 데이터를 함께 병합한다.
              mergeMetricHistory(
                fetchedMetricHistory,
                currentHistory,
              ),
          )
        } catch (error) {
          console.error(
            'Metric 이력을 불러오지 못했습니다.',
            error,
          )
        }
      }

    void loadMetricHistory()
  }, [
    hasValidDeviceId,
    parsedDeviceId,
  ])

  useEffect(() => {
  const loadDeviceEvents = async () => {
    if (!hasValidDeviceId) {
      return
    }

    try {
      // DB에 저장되어 있는 현재 장비의
      // 최근 장애/복구 이벤트를 가져온다.
      const fetchedEvents =
        await getDeviceEvents(
          parsedDeviceId,
        )

      setDeviceEvents(currentEvents =>
        // REST 요청 중 WebSocket 이벤트가 먼저 들어왔을 수 있으므로
        // 현재 실시간 데이터와 병합한다.
        mergeMonitoringEvents(
          fetchedEvents,
          currentEvents,
        ),
      )
    } catch (error) {
      console.error(
        '장비 이벤트 이력을 불러오지 못했습니다.',
        error,
      )
    }
  }

  void loadDeviceEvents()
}, [
  hasValidDeviceId,
  parsedDeviceId,
])

  // React Hook은 조건부 return보다 위에서
  // 항상 동일한 순서로 호출되어야 한다.
  if (loading) {
    return (
      <div>
        장비 정보를 불러오는 중...
      </div>
    )
  }


  if (error) {
    return (
      <main>
        <p>{error}</p>

        <Link to="/">
          대시보드로 돌아가기
        </Link>
      </main>
    )
  }


  if (!device) {
    return (
      <main>
        <p>
          장비 정보가 없습니다.
        </p>

        <Link to="/">
          대시보드로 돌아가기
        </Link>
      </main>
    )
  }


  return (
    <main>
      <Link to="/">
        ← Dashboard
      </Link>


      <h1>{device.name}</h1>

      <p>
        WebSocket:
        {' '}
        {socketConnectionStatus}
      </p>


      <section>
        <h2>Device Information</h2>

        <dl>
          <dt>Status</dt>
          <dd>{device.status}</dd>

          <dt>Type</dt>
          <dd>{device.type}</dd>

          <dt>IP Address</dt>
          <dd>{device.ipAddress}</dd>

          <dt>Hostname</dt>
          <dd>
            {device.hostname ?? '-'}
          </dd>

          <dt>SNMP</dt>
          <dd>
            {device.snmpEnabled
              ? 'ON'
              : 'OFF'}
          </dd>

          <dt>Last Updated</dt>
          <dd>
            {new Date(
              device.updatedAt,
            ).toLocaleString()}
          </dd>
        </dl>
      </section>


        {/* DB Metric 이력 위에 WebSocket Metric을 계속 이어 붙인다. */}
        <LiveMetricChart
        deviceName={device.name}
        metricHistory={metricHistory}
        />


        {/* 현재 장비의 장애 및 복구 이벤트 */}
        <RecentEvents
        events={deviceEvents}
        />
    </main>
  )
}

export default DeviceDetailPage