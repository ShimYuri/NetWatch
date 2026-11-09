import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { TrafficContext, TrafficEvents } from './TrafficContext'
import { useMonitoring } from './MonitoringContext'
import { getLatestTraffic } from '../api/trafficApi'
import { getApiError } from '../api/client'
import { mergeTraffic } from '../utils/traffic'
import type { TrafficSample } from '../types/traffic'
export function TrafficProvider({ children }: { children: ReactNode }) {
  const subscribe = useContext(TrafficEvents)
  const { connectionVersion, devices } = useMonitoring()
  const [rows, setRows] = useState<TrafficSample[]>([])
  const [error, setError] = useState<string | null>(null)
  const merge = useCallback(
    (incoming: TrafficSample[]) =>
      setRows((current) => mergeTraffic(current, incoming)),
    [],
  )
  useEffect(() => subscribe?.((sample) => merge([sample])), [subscribe, merge])
  useEffect(() => {
    const controller = new AbortController()
    void getLatestTraffic(controller.signal)
      .then((incoming) => {
        if (!controller.signal.aborted) {
          merge(incoming)
          setError(null)
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(getApiError(cause))
      })
    return () => controller.abort()
  }, [connectionVersion, merge])
  const visible = useMemo(
    () => rows.filter((row) => devices.some((d) => d.id === row.deviceId)),
    [devices, rows],
  )
  const value = useMemo(
    () => ({ rows: visible, error, merge }),
    [visible, error, merge],
  )
  return (
    <TrafficContext.Provider value={value}>{children}</TrafficContext.Provider>
  )
}
