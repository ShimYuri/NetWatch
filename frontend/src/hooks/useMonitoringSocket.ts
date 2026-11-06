import {
  useEffect,
  useRef,
  useState,
} from 'react'

import { Client } from '@stomp/stompjs'

import type {
  DeviceMetricMessage,
  DeviceStatusMessage,
  MonitoringEventMessage,
  SocketConnectionStatus,
} from '../types/monitoring'


interface MonitoringSocketHandlers {
  onDeviceStatusMessage?: (
    deviceStatusMessage:
      DeviceStatusMessage
  ) => void

  onDeviceMetricMessage?: (
    deviceMetricMessage:
      DeviceMetricMessage
  ) => void

  onMonitoringEventMessage?: (
    monitoringEventMessage:
      MonitoringEventMessage
  ) => void
}


export const useMonitoringSocket = ({
  onDeviceStatusMessage,
  onDeviceMetricMessage,
  onMonitoringEventMessage,
}: MonitoringSocketHandlers) => {
  const [
    connectionStatus,
    setConnectionStatus,
  ] =
    useState<SocketConnectionStatus>(
      'CONNECTING',
    )


  // 최신 callback을 저장한다.
  // callback이 바뀌더라도 WebSocket 연결 자체를 다시 만들지 않는다.
  const deviceStatusHandlerRef =
    useRef(onDeviceStatusMessage)

  const deviceMetricHandlerRef =
    useRef(onDeviceMetricMessage)

  const monitoringEventHandlerRef =
    useRef(onMonitoringEventMessage)


  useEffect(() => {
    deviceStatusHandlerRef.current =
      onDeviceStatusMessage
  }, [onDeviceStatusMessage])


  useEffect(() => {
    deviceMetricHandlerRef.current =
      onDeviceMetricMessage
  }, [onDeviceMetricMessage])


  useEffect(() => {
    monitoringEventHandlerRef.current =
      onMonitoringEventMessage
  }, [onMonitoringEventMessage])


  useEffect(() => {
    const webSocketProtocol =
      window.location.protocol === 'https:'
        ? 'wss'
        : 'ws'

    const brokerUrl =
      `${webSocketProtocol}://${window.location.host}/ws`


    const stompClient =
      new Client({
        brokerURL: brokerUrl,

        // 연결이 끊기면 3초 뒤 재연결한다.
        reconnectDelay: 3000,

        heartbeatIncoming: 10000,
        heartbeatOutgoing: 10000,
      })


    stompClient.onConnect = () => {
      setConnectionStatus('CONNECTED')


      // ---------------------------------------------
      // 장비 상태 변경 구독
      // ---------------------------------------------

      stompClient.subscribe(
        '/topic/devices',
        receivedMessage => {
          const deviceStatusMessage =
            JSON.parse(
              receivedMessage.body,
            ) as DeviceStatusMessage

          deviceStatusHandlerRef.current?.(
            deviceStatusMessage,
          )
        },
      )


      // ---------------------------------------------
      // 실시간 Metric 구독
      // ---------------------------------------------

      stompClient.subscribe(
        '/topic/metrics',
        receivedMessage => {
          const deviceMetricMessage =
            JSON.parse(
              receivedMessage.body,
            ) as DeviceMetricMessage

          deviceMetricHandlerRef.current?.(
            deviceMetricMessage,
          )
        },
      )


      // ---------------------------------------------
      // 장애/복구 Event 구독
      // ---------------------------------------------

      stompClient.subscribe(
        '/topic/events',
        receivedMessage => {
          const monitoringEventMessage =
            JSON.parse(
              receivedMessage.body,
            ) as MonitoringEventMessage

          monitoringEventHandlerRef.current?.(
            monitoringEventMessage,
          )
        },
      )
    }


    // 연결이 끊어졌을 때 상태 표시
    stompClient.onWebSocketClose = () => {
      if (stompClient.active) {
        setConnectionStatus(
          'RECONNECTING',
        )
        return
      }

      setConnectionStatus(
        'DISCONNECTED',
      )
    }


    stompClient.onWebSocketError = () => {
      setConnectionStatus(
        'RECONNECTING',
      )
    }


    stompClient.onStompError = () => {
      setConnectionStatus(
        'RECONNECTING',
      )
    }


    stompClient.activate()


    // 페이지가 사라질 때 WebSocket 연결을 정리한다.
    return () => {
      setConnectionStatus(
        'DISCONNECTED',
      )

      void stompClient.deactivate()
    }
  }, [])


  return connectionStatus
}