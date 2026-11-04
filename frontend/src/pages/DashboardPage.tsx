import {
    useCallback,
    useEffect,
    useState,
} from 'react'
import { Link } from 'react-router-dom'

import { getDevices } from '../api/deviceApi'
import { getRecentEvents } from '../api/eventApi'

import type { Device } from '../types/device'
import type {
    DeviceMetricChartPoint,
    DeviceMetricMessage,
    DeviceStatusMessage,
    MonitoringEventMessage,
} from '../types/monitoring'

import { useMonitoringSocket } from '../hooks/useMonitoringSocket'

import StatusSummary from '../components/dashboard/StatusSummary'
import { LiveMetricChart } from '../components/monitoring/LiveMetricChart'
import { RecentEvents } from '../components/events/RecentEvents'

import '../App.css'


// REST로 가져온 기존 이벤트와
// WebSocket으로 받은 실시간 이벤트를 하나로 합친다.
const mergeMonitoringEvents = (
    ...eventLists: MonitoringEventMessage[][]
): MonitoringEventMessage[] => {
    // eventId를 key로 사용해서
    // 같은 장애 이벤트가 중복되는 것을 방지한다.
    const eventsById =
        new Map<number, MonitoringEventMessage>()

    eventLists.forEach(eventList => {
        eventList.forEach(event => {
            // 동일한 eventId가 다시 들어오면
            // 뒤에 전달된 최신 데이터로 교체한다.
            //
            // 예:
            // ACTIVE → RECOVERED
            eventsById.set(event.eventId, event)
        })
    })

    return Array.from(eventsById.values())
        .sort(
            (firstEvent, secondEvent) =>
                // 최근 발생한 이벤트가 위에 표시되도록 정렬한다.
                new Date(secondEvent.startedAt).getTime()
                - new Date(firstEvent.startedAt).getTime(),
        )
        // 대시보드에서는 최근 20개까지만 유지한다.
        .slice(0, 20)
}


function DashboardPage() {
    const [devices, setDevices] =
        useState<Device[]>([])

    const [loading, setLoading] =
        useState(true)

    const [error, setError] =
        useState<string | null>(null)

    // 장비 ID별 실시간 Metric 기록을 관리한다.
    const [
        metricHistoryByDevice,
        setMetricHistoryByDevice,
    ] =
        useState<
            Record<number, DeviceMetricChartPoint[]>
        >({})

    // 최근 장애/복구 이벤트 목록
    const [recentEvents, setRecentEvents] =
        useState<MonitoringEventMessage[]>([])


    // --------------------------------------------------
    // 장비 상태 WebSocket 처리
    // --------------------------------------------------

    const handleDeviceStatusMessage =
        useCallback(
            (
                deviceStatusMessage: DeviceStatusMessage,
            ) => {
                setDevices(currentDevices =>
                    currentDevices.map(device => {
                        // 메시지에 해당하지 않는 장비는 그대로 유지한다.
                        if (
                            device.id
                            !== deviceStatusMessage.deviceId
                        ) {
                            return device
                        }

                        // 해당 장비의 상태만 실시간으로 갱신한다.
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


    // --------------------------------------------------
    // Metric WebSocket 처리
    // --------------------------------------------------

    const handleDeviceMetricMessage =
        useCallback(
            (
                deviceMetricMessage: DeviceMetricMessage,
            ) => {
                const collectedTime =
                    new Date(
                        deviceMetricMessage.collectedAt,
                    ).toLocaleTimeString()

                // 차트에 추가할 새로운 데이터 포인트
                const newMetricPoint:
                    DeviceMetricChartPoint = {
                    collectedAt:
                        deviceMetricMessage.collectedAt,

                    time:
                        collectedTime,

                    latencyMs:
                        deviceMetricMessage.latencyMs,

                    packetLossPercent:
                        deviceMetricMessage.packetLossPercent,
                }

                setMetricHistoryByDevice(
                    currentHistory => {
                        const currentDeviceHistory =
                            currentHistory[
                            deviceMetricMessage.deviceId
                            ] ?? []

                        // 가장 최근 Metric 60개만 유지한다.
                        // Ping이 2초 주기이므로 약 2분 분량이다.
                        const updatedDeviceHistory = [
                            ...currentDeviceHistory,
                            newMetricPoint,
                        ].slice(-60)

                        return {
                            ...currentHistory,

                            [deviceMetricMessage.deviceId]:
                                updatedDeviceHistory,
                        }
                    },
                )
            },
            [],
        )


    // --------------------------------------------------
    // 장애 이벤트 WebSocket 처리
    // --------------------------------------------------

    const handleMonitoringEventMessage =
        useCallback(
            (
                monitoringEventMessage:
                    MonitoringEventMessage,
            ) => {
                setRecentEvents(currentEvents =>
                    // 새로운 장애면 추가하고,
                    // 같은 eventId의 복구 메시지면 기존 항목을 갱신한다.
                    mergeMonitoringEvents(
                        currentEvents,
                        [monitoringEventMessage],
                    ),
                )
            },
            [],
        )


    // --------------------------------------------------
    // WebSocket 연결
    // --------------------------------------------------

    const socketConnectionStatus =
        useMonitoringSocket({
            onDeviceStatusMessage:
                handleDeviceStatusMessage,

            onDeviceMetricMessage:
                handleDeviceMetricMessage,

            onMonitoringEventMessage:
                handleMonitoringEventMessage,
        })


    // --------------------------------------------------
    // 최초 장비 목록 조회
    // --------------------------------------------------

    useEffect(() => {
        const fetchDevices = async () => {
            try {
                const data =
                    await getDevices()

                setDevices(data)
            } catch (error) {
                console.error(
                    '장비 정보를 불러오지 못했습니다.',
                    error,
                )

                setError(
                    '장비 정보를 불러오지 못했습니다.',
                )
            } finally {
                setLoading(false)
            }
        }

        void fetchDevices()
    }, [])


    // --------------------------------------------------
    // 최초 장애 이벤트 이력 조회
    // --------------------------------------------------

    useEffect(() => {
        const loadRecentEvents = async () => {
            try {
                // DB에 저장된 최근 이벤트를 REST API로 가져온다.
                const fetchedEvents =
                    await getRecentEvents()

                setRecentEvents(currentEvents =>
                    // REST 요청을 하는 동안 WebSocket으로
                    // 최신 이벤트가 들어왔을 수도 있다.
                    //
                    // currentEvents를 뒤에 넣어서
                    // 동일한 eventId라면 실시간 데이터가 우선되게 한다.
                    mergeMonitoringEvents(
                        fetchedEvents,
                        currentEvents,
                    ),
                )
            } catch (error) {
                console.error(
                    '최근 이벤트 조회에 실패했습니다.',
                    error,
                )
            }
        }

        void loadRecentEvents()
    }, [])


    // --------------------------------------------------
    // 차트에 표시할 장비
    // --------------------------------------------------

    // 현재는 기능 확인을 위해 첫 번째 장비를 사용한다.
    // 추후 장비 상세 페이지에서 선택한 장비로 변경할 예정이다.
    const chartDevice =
        devices[0]

    const chartMetricHistory =
        chartDevice
            ? metricHistoryByDevice[
            chartDevice.id
            ] ?? []
            : []


    // --------------------------------------------------
    // 모든 Hook 호출이 끝난 뒤에 조건부 return
    // --------------------------------------------------

    if (loading) {
        return (
            <div>
                장비 정보를 불러오는 중...
            </div>
        )
    }

    if (error) {
        return <div>{error}</div>
    }


    return (
        <main>
            <h1>NetWatch</h1>

            <p>
                실시간 네트워크 관제 시스템
            </p>

            <p>
                WebSocket: {socketConnectionStatus}
            </p>


            {/* 장비 상태 요약 */}
            <StatusSummary
                devices={devices}
            />


            {/* 장비 목록 */}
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
                    {devices.map(device => (
                        <tr key={device.id}>
                            <td>
                                {device.status}
                            </td>

                            <td>
                                <Link to={`/devices/${device.id}`}>
                                    {device.name}
                                </Link>
                            </td>

                            <td>
                                {device.type}
                            </td>

                            <td>
                                {device.ipAddress}
                            </td>

                            <td>
                                {device.hostname ?? '-'}
                            </td>

                            <td>
                                {device.snmpEnabled
                                    ? 'ON'
                                    : 'OFF'}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>


            {/* 최근 장애 및 복구 이벤트 */}
            <RecentEvents
                events={recentEvents}
            />


            {/* 첫 번째 장비의 실시간 Metric */}
            {chartDevice && (
                <LiveMetricChart
                    deviceName={
                        chartDevice.name
                    }
                    metricHistory={
                        chartMetricHistory
                    }
                />
            )}
        </main>
    )
}

export default DashboardPage