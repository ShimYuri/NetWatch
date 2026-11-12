import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { getDevices } from '../api/deviceApi'
import { getRecentEvents, getAlerts } from '../api/eventApi'
import { getLatestMetrics } from '../api/metricApi'
import { getApiError } from '../api/client'
import type { Device } from '../types/device'
import type {
  DeviceMetricMessage,
  DeviceStatusMessage,
  MonitoringEventMessage,
} from '../types/monitoring'
import { useMonitoringSocket } from '../hooks/useMonitoringSocket'
import { mergeMonitoringEvents } from '../utils/monitoringEventUtils'
import { isMetric, isEvent, mergeMetrics } from '../utils/monitoringData'
import { MonitoringContext } from './MonitoringContext'
import { applyDeviceMetric, belongsToDevice } from '../utils/measurement'
import { TrafficEvents } from './TrafficContext'
import type { TrafficSample } from '../types/traffic'
import { ConnectedEvents } from './ConnectedContext'
import type { ConnectedChange } from '../types/connected'

export function MonitoringProvider({ children }: { children: ReactNode }) {
  const connectedListeners = useRef(new Set<(change: ConnectedChange) => void>())
  const subscribeConnected = useCallback((listener: (change: ConnectedChange) => void) => {
    connectedListeners.current.add(listener)
    return () => {
      connectedListeners.current.delete(listener)
    }
  }, [])
  const trafficListeners = useRef(new Set<(sample: TrafficSample) => void>())
  const subscribeTraffic = useCallback((listener: (sample: TrafficSample) => void) => {
    trafficListeners.current.add(listener)
    return () => {
      trafficListeners.current.delete(listener)
    }
  }, [])
  const [devices, setDevices] = useState<Device[]>([])
  const [histories, setHistories] = useState<Record<number, DeviceMetricMessage[]>>({})
  const [events, setEvents] = useState<MonitoringEventMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [connectionVersion, setConnectionVersion] = useState(0)
  const [invalidMessages, setInvalidMessages] = useState(0)
  const [now, setNow] = useState(Date.now)
  const [lastMessageAt, setLastMessageAt] = useState<number | null>(null)
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null)
  const requestRef = useRef<AbortController | null>(null)
  const bufferedEvents = useRef<MonitoringEventMessage[]>([])
  const bufferedStatuses = useRef<Map<number, DeviceStatusMessage>>(new Map())
  const bufferedMetrics = useRef<Map<number, DeviceMetricMessage>>(new Map())

  const mergeHistory = useCallback((id: number, metrics: DeviceMetricMessage[]) => {
    setHistories((current) => ({ ...current, [id]: mergeMetrics(metrics, current[id] ?? []) }))
  }, [])

  const refresh = useCallback(async () => {
    requestRef.current?.abort()
    const controller = new AbortController()
    requestRef.current = controller
    bufferedEvents.current = []
    bufferedStatuses.current = new Map()
    bufferedMetrics.current = new Map()
    try {
      const [list, recent, active, latest] = await Promise.all([
        getDevices(controller.signal),
        getRecentEvents(controller.signal),
        getAlerts({ status: 'ACTIVE' }, controller.signal),
        getLatestMetrics(controller.signal),
      ])
      if (controller.signal.aborted) return
      const snapshot = list.map((d) => {
        const live = bufferedStatuses.current.get(d.id)
        const status =
          live && Date.parse(live.statusChangedAt) >= Date.parse(d.updatedAt)
            ? { ...d, status: live.status, updatedAt: live.statusChangedAt }
            : d
        const metric = bufferedMetrics.current.get(d.id)
        return metric ? applyDeviceMetric(status, metric) : status
      })
      setDevices(snapshot)
      setEvents(
        mergeMonitoringEvents(
          recent.filter(isEvent),
          active.filter(isEvent),
          bufferedEvents.current,
        ),
      )
      setHistories((current) => {
        const next: Record<number, DeviceMetricMessage[]> = {}
        for (const d of snapshot) {
          next[d.id] = mergeMetrics(
            latest.filter((m) => isMetric(m) && m.deviceId === d.id),
            current[d.id] ?? [],
          ).filter((m) => belongsToDevice(m, d))
        }
        return next
      })
      setError(null)
      setLastSyncAt(Date.now())
    } catch (cause) {
      if (!controller.signal.aborted) setError(getApiError(cause))
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = setInterval(() => setNow(Date.now()), 5000)
    return () => {
      requestRef.current?.abort()
      clearInterval(timer)
    }
  }, [refresh])

  const connectionStatus = useMonitoringSocket({
    onConnectedDevicesMessage: (message) =>
      connectedListeners.current.forEach((listener) => listener(message)),
    onTrafficMessage: (message) =>
      trafficListeners.current.forEach((listener) => listener(message)),
    onConnected: () => {
      setConnectionVersion((v) => v + 1)
      void refresh()
    },
    onInventoryMessage: () => {
      setConnectionVersion((v) => v + 1)
      void refresh()
    },
    onInvalidMessage: () => setInvalidMessages((n) => n + 1),
    onMessage: () => setLastMessageAt(Date.now()),
    onDeviceStatusMessage: (message) => {
      const previous = bufferedStatuses.current.get(message.deviceId)
      if (!previous || Date.parse(message.statusChangedAt) >= Date.parse(previous.statusChangedAt))
        bufferedStatuses.current.set(message.deviceId, message)
      setDevices((current) =>
        current.map((d) =>
          d.id === message.deviceId &&
          Date.parse(message.statusChangedAt) >= Date.parse(d.updatedAt)
            ? { ...d, status: message.status, updatedAt: message.statusChangedAt }
            : d,
        ),
      )
    },
    onDeviceMetricMessage: (message) => {
      const previous = bufferedMetrics.current.get(message.deviceId)
      if (!previous || Date.parse(message.collectedAt) >= Date.parse(previous.collectedAt))
        bufferedMetrics.current.set(message.deviceId, message)
      setDevices((current) => current.map((device) => applyDeviceMetric(device, message)))
      mergeHistory(message.deviceId, [message])
    },
    onMonitoringEventMessage: (message) => {
      bufferedEvents.current = mergeMonitoringEvents(bufferedEvents.current, [message])
      setEvents((current) => mergeMonitoringEvents(current, [message]))
    },
  })
  const value = useMemo(
    () => ({
      devices,
      histories,
      events,
      loading,
      error,
      connectionStatus,
      connectionVersion,
      invalidMessages,
      refresh,
      mergeHistory,
      now,
      lastMessageAt,
      lastSyncAt,
    }),
    [
      devices,
      histories,
      events,
      loading,
      error,
      connectionStatus,
      connectionVersion,
      invalidMessages,
      refresh,
      mergeHistory,
      now,
      lastMessageAt,
      lastSyncAt,
    ],
  )

  return (
    <ConnectedEvents.Provider value={subscribeConnected}>
      <TrafficEvents.Provider value={subscribeTraffic}>
        <MonitoringContext.Provider value={value}>{children}</MonitoringContext.Provider>
      </TrafficEvents.Provider>
    </ConnectedEvents.Provider>
  )
}
