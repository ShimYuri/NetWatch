import { useEffect, useRef, useState } from 'react'
import { Client } from '@stomp/stompjs'
import type {
  DeviceMetricMessage,
  DeviceStatusMessage,
  SocketConnectionStatus,
} from '../types/monitoring'

interface MonitoringSocketHandlers {
  onDeviceStatusMessage: (
    deviceStatusMessage: DeviceStatusMessage
  ) => void

  onDeviceMetricMessage: (
    deviceMetricMessage: DeviceMetricMessage
  ) => void
}

export const useMonitoringSocket = ({
  onDeviceStatusMessage,
  onDeviceMetricMessage,
}: MonitoringSocketHandlers) => {
  const [connectionStatus, setConnectionStatus] =
    useState<SocketConnectionStatus>('CONNECTING')

  const deviceStatusHandlerRef =
    useRef(onDeviceStatusMessage)

  const deviceMetricHandlerRef =
    useRef(onDeviceMetricMessage)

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
        '/topic/devices',
        receivedMessage => {
          const deviceStatusMessage =
            JSON.parse(
              receivedMessage.body,
            ) as DeviceStatusMessage

          deviceStatusHandlerRef.current(
            deviceStatusMessage,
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