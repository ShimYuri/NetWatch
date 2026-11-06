import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { getDevices } from '../api/deviceApi'
import { getRecentEvents, getAlerts } from '../api/eventApi'
import { getLatestMetrics } from '../api/metricApi'
import { getApiError } from '../api/client'
import type { Device } from '../types/device'
import type { DeviceMetricMessage, DeviceStatusMessage, MonitoringEventMessage } from '../types/monitoring'
import { useMonitoringSocket } from '../hooks/useMonitoringSocket'
import { mergeMonitoringEvents } from '../utils/monitoringEventUtils'
import { isMetric, isEvent, mergeMetrics } from '../utils/monitoringData'
import { MonitoringContext } from './MonitoringContext'

export function MonitoringProvider({ children }: { children: ReactNode }) {
  const [devices, setDevices] = useState<Device[]>([])
  const [histories, setHistories] = useState<Record<number, DeviceMetricMessage[]>>({})
  const [events, setEvents] = useState<MonitoringEventMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [connectionVersion, setConnectionVersion] = useState(0)
  const [invalidMessages, setInvalidMessages] = useState(0)
  const requestRef = useRef<AbortController | null>(null)
  const bufferedEvents = useRef<MonitoringEventMessage[]>([])
  const bufferedStatuses = useRef<Map<number, DeviceStatusMessage>>(new Map())

  const mergeHistory = useCallback((id: number, metrics: DeviceMetricMessage[]) => {
    setHistories(current => ({ ...current, [id]: mergeMetrics(metrics, current[id] ?? []) }))
  }, [])

  const refresh = useCallback(async () => {
    requestRef.current?.abort()
    const controller = new AbortController()
    requestRef.current = controller
    bufferedEvents.current = []
    bufferedStatuses.current = new Map()
    try {
      const [list, recent, active, latest] = await Promise.all([
        getDevices(controller.signal), getRecentEvents(controller.signal),
        getAlerts({ status: 'ACTIVE' }, controller.signal), getLatestMetrics(controller.signal),
      ])
      if (controller.signal.aborted) return
      const snapshot = list.map(d => {
        const live = bufferedStatuses.current.get(d.id)
        return live ? { ...d, status: live.status, updatedAt: live.statusChangedAt } : d
      })
      setDevices(snapshot)
      // 오래된 연결의 캐시보다 REST 스냅샷과 요청 도중 받은 메시지가 우선한다.
      setEvents(mergeMonitoringEvents(recent.filter(isEvent), active.filter(isEvent), bufferedEvents.current))
      setHistories(current => {
        const next: Record<number, DeviceMetricMessage[]> = {}
        for (const d of list) {
          next[d.id] = mergeMetrics(latest.filter(m => isMetric(m) && m.deviceId === d.id),
            current[d.id] ?? []).filter(m => m.dataSource === d.collectionMode)
        }
        return next
      })
      setError(null)
    } catch (cause) {
      if (!controller.signal.aborted) setError(getApiError(cause))
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    return () => requestRef.current?.abort()
  }, [refresh])

  const connectionStatus = useMonitoringSocket({
    onConnected: () => { setConnectionVersion(v => v + 1); void refresh() },
    onInventoryMessage: () => { setConnectionVersion(v => v + 1); void refresh() },
    onInvalidMessage: () => setInvalidMessages(n => n + 1),
    onDeviceStatusMessage: message => {
      bufferedStatuses.current.set(message.deviceId, message)
      setDevices(current => current.map(d => d.id === message.deviceId
        ? { ...d, status: message.status, updatedAt: message.statusChangedAt } : d))
    },
    onDeviceMetricMessage: message => {
      mergeHistory(message.deviceId, [message])
    },
    onMonitoringEventMessage: message => {
      bufferedEvents.current = mergeMonitoringEvents(bufferedEvents.current, [message])
      setEvents(current => mergeMonitoringEvents(current, [message]))
    },
  })
  const value = useMemo(() => ({
    devices, histories, events, loading, error, connectionStatus, connectionVersion,
    invalidMessages, refresh, mergeHistory,
  }), [devices, histories, events, loading, error, connectionStatus, connectionVersion, invalidMessages, refresh, mergeHistory])

  return <MonitoringContext.Provider value={value}>{children}</MonitoringContext.Provider>
}
