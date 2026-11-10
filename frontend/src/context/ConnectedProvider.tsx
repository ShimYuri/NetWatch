import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { getConnected } from '../api/connectedApi'
import { getApiError } from '../api/client'
import { mergeConnectedSnapshot } from '../utils/connected'
import type { ConnectedSnapshot } from '../types/connected'
import { ConnectedContext, ConnectedEvents } from './ConnectedContext'
import { useMonitoring } from './MonitoringContext'
export function ConnectedProvider({ children }: { children: ReactNode }) {
  const subscribe = useContext(ConnectedEvents)
  const { connectionVersion } = useMonitoring()
  const [snapshot, setSnapshot] = useState<ConnectedSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const request = useRef<AbortController | null>(null)
  const refresh = useCallback(async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const next = await getConnected(controller.signal)
      if (!controller.signal.aborted) { setSnapshot(current => mergeConnectedSnapshot(current, next)); setError(null) }
    } catch (cause) { if (!controller.signal.aborted) setError(getApiError(cause)) }
    finally { if (!controller.signal.aborted) setLoading(false) }
  }, [])
  useEffect(() => {
    const initial = setTimeout(() => void refresh(), 0)
    const poll = setInterval(() => void refresh(), 15000)
    return () => { request.current?.abort(); clearTimeout(initial); clearInterval(poll) }
  }, [connectionVersion, refresh])
  useEffect(() => {
    let queued: ReturnType<typeof setTimeout> | undefined
    // 한 배치의 발견·Ping 메시지를 묶되 계속된 프레임 때문에 갱신이 무한히 밀리지 않게 한다.
    const stop = subscribe?.(() => { if (!queued) queued = setTimeout(() => { queued = undefined; void refresh() }, 300) })
    return () => { stop?.(); clearTimeout(queued) }
  }, [subscribe, refresh])
  const value = useMemo(() => ({ snapshot, error, loading, refresh }), [snapshot, error, loading, refresh])
  return <ConnectedContext.Provider value={value}>{children}</ConnectedContext.Provider>
}
