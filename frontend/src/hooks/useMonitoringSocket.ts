import { useEffect, useRef, useState } from 'react'
import { Client } from '@stomp/stompjs'
import type {
  DeviceMetricMessage,
  DeviceStatusMessage,
  MonitoringEventMessage,
  InventoryMessage,
  SocketConnectionStatus,
} from '../types/monitoring'
import { isMetric, isStatus, isEvent, isInventory } from '../utils/monitoringData'
import { isTraffic } from '../utils/traffic'
import type { TrafficSample } from '../types/traffic'
import type { ConnectedChange } from '../types/connected'
import { isConnectedChange } from '../utils/connected'

interface MonitoringSocketHandlers {
  onDeviceStatusMessage?: (message: DeviceStatusMessage) => void
  onDeviceMetricMessage?: (message: DeviceMetricMessage) => void
  onMonitoringEventMessage?: (message: MonitoringEventMessage) => void
  onInventoryMessage?: (message: InventoryMessage) => void
  onTrafficMessage?: (message: TrafficSample) => void
  onConnectedDevicesMessage?: (message: ConnectedChange) => void
  onConnected?: () => void
  onInvalidMessage?: () => void
  onMessage?: () => void
}

export const useMonitoringSocket = (handlers: MonitoringSocketHandlers) => {
  const [connectionStatus, setConnectionStatus] = useState<SocketConnectionStatus>('CONNECTING')
  const handlersRef = useRef(handlers)
  useEffect(() => {
    handlersRef.current = handlers
  }, [handlers])

  useEffect(() => {
    let disposed = false
    const client = new Client({
      brokerURL: `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`,
      reconnectDelay: 3000,
      connectionTimeout: 7000,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
    })
    const subscribe = <T>(
      topic: string,
      validate: (value: unknown) => value is T,
      handle: (value: T) => void,
    ) => {
      client.subscribe(topic, (message) => {
        if (disposed) return
        try {
          const value: unknown = JSON.parse(message.body)
          if (validate(value)) {
            handlersRef.current.onMessage?.()
            handle(value)
          } else handlersRef.current.onInvalidMessage?.()
        } catch {
          handlersRef.current.onInvalidMessage?.()
        }
      })
    }
    client.onConnect = () => {
      if (disposed) return
      subscribe('/topic/devices', isStatus, (m) => handlersRef.current.onDeviceStatusMessage?.(m))
      subscribe('/topic/metrics', isMetric, (m) => handlersRef.current.onDeviceMetricMessage?.(m))
      subscribe('/topic/events', isEvent, (m) => handlersRef.current.onMonitoringEventMessage?.(m))
      subscribe('/topic/inventory', isInventory, (m) => handlersRef.current.onInventoryMessage?.(m))
      subscribe('/topic/traffic', isTraffic, (m) => handlersRef.current.onTrafficMessage?.(m))
      subscribe('/topic/connected-devices', isConnectedChange, (m) =>
        handlersRef.current.onConnectedDevicesMessage?.(m),
      )
      setConnectionStatus('CONNECTED')
      handlersRef.current.onConnected?.()
    }
    client.onWebSocketClose = () => {
      if (!disposed) setConnectionStatus('RECONNECTING')
    }
    client.onWebSocketError = () => {
      if (!disposed) setConnectionStatus('RECONNECTING')
    }
    client.onStompError = () => {
      if (!disposed) {
        setConnectionStatus('RECONNECTING')
        client.forceDisconnect()
      }
    }
    client.activate()
    return () => {
      disposed = true
      void client.deactivate({ force: true })
    }
  }, [])
  return connectionStatus
}
