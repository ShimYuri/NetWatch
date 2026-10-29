import { useEffect, useRef, useState } from 'react'
import { Client } from '@stomp/stompjs'
import type {
    DeviceMetricMessage,
    DeviceStatusMessage,
    MonitoringEventMessage,
    SocketConnectionStatus,
} from '../types/monitoring'

interface MonitoringSocketHandlers {
    onDeviceStatusMessage: (
        deviceStatusMessage: DeviceStatusMessage
    ) => void

    onDeviceMetricMessage: (
        deviceMetricMessage: DeviceMetricMessage
    ) => void

    // 장애 발생/복구 이벤트 처리
    onMonitoringEventMessage: (
        monitoringEventMessage: MonitoringEventMessage
    ) => void
}

export const useMonitoringSocket = ({
    onDeviceStatusMessage,
    onDeviceMetricMessage,
    onMonitoringEventMessage,
}: MonitoringSocketHandlers) => {
    const [connectionStatus, setConnectionStatus] =
        useState<SocketConnectionStatus>('CONNECTING')

    const deviceStatusHandlerRef =
        useRef(onDeviceStatusMessage)

    const deviceMetricHandlerRef =
        useRef(onDeviceMetricMessage)

    // WebSocket 자체는 다시 연결하지 않고
    // 최신 callback만 참조하기 위해 ref에 저장한다.
    const monitoringEventHandlerRef =
        useRef(onMonitoringEventMessage)

    useEffect(() => {
        monitoringEventHandlerRef.current =
            onMonitoringEventMessage
    }, [onMonitoringEventMessage])

    useEffect(() => {
        deviceStatusHandlerRef.current =
            onDeviceStatusMessage
    }, [onDeviceStatusMessage])

    useEffect(() => {
        deviceMetricHandlerRef.current =
            onDeviceMetricMessage
    }, [onDeviceMetricMessage])

    useEffect(() => {
        const webSocketProtocol =
            window.location.protocol === 'https:'
                ? 'wss'
                : 'ws'

        const brokerUrl =
            `${webSocketProtocol}://${window.location.host}/ws`

        const stompClient = new Client({
            brokerURL: brokerUrl,
            reconnectDelay: 3000,
            heartbeatIncoming: 10000,
            heartbeatOutgoing: 10000,
        })

        stompClient.onConnect = () => {
            setConnectionStatus('CONNECTED')

            stompClient.subscribe(
                '/topic/events',
                receivedMessage => {
                    const monitoringEventMessage =
                        JSON.parse(
                            receivedMessage.body,
                        ) as MonitoringEventMessage

                    // App.tsx에서 전달한 이벤트 처리 함수 실행
                    monitoringEventHandlerRef.current(
                        monitoringEventMessage,
                    )
                },
            )

    stompClient.subscribe(
        '/topic/metrics',
        receivedMessage => {
            const deviceMetricMessage =
                JSON.parse(
                    receivedMessage.body,
                ) as DeviceMetricMessage

            deviceMetricHandlerRef.current(
                deviceMetricMessage,
            )
        },
    )
}

stompClient.onWebSocketClose = () => {
    if (stompClient.active) {
        setConnectionStatus('RECONNECTING')
        return
    }

    setConnectionStatus('DISCONNECTED')
}

stompClient.onWebSocketError = () => {
    setConnectionStatus('RECONNECTING')
}

stompClient.onStompError = () => {
    setConnectionStatus('RECONNECTING')
}

stompClient.activate()

return () => {
    setConnectionStatus('DISCONNECTED')
    void stompClient.deactivate()
}
    }, [])

return connectionStatus
}