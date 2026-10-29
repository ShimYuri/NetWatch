import { useEffect, useRef, useState } from 'react'
import { Client } from '@stomp/stompjs'
import type {
  DeviceStatusMessage,
  SocketConnectionStatus,
} from '../types/monitoring'

export const useMonitoringSocket = (
  onDeviceStatusMessage: (
    deviceStatusMessage: DeviceStatusMessage
  ) => void,
) => {
  const [connectionStatus, setConnectionStatus] =
    useState<SocketConnectionStatus>('CONNECTING')

  const messageHandlerRef = useRef(onDeviceStatusMessage)

  useEffect(() => {
    messageHandlerRef.current = onDeviceStatusMessage
  }, [onDeviceStatusMessage])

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

          messageHandlerRef.current(
            deviceStatusMessage,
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