import type { MonitoringEventMessage } from '../types/monitoring'

// REST 이력과 WebSocket 변경을 eventId로 병합하며 복구된 상태가 과거 ACTIVE로 되돌아가지 않게 한다.
export const mergeMonitoringEvents = (...lists: MonitoringEventMessage[][]): MonitoringEventMessage[] => {
  const byId = new Map<number, MonitoringEventMessage>()
  for (const list of lists) {
    for (const event of list) {
      const previous = byId.get(event.eventId)
      if (previous?.eventStatus === 'RECOVERED' && event.eventStatus === 'ACTIVE') continue
      byId.set(event.eventId, event)
    }
  }
  return [...byId.values()].sort((a, b) =>
    Date.parse(b.startedAt) - Date.parse(a.startedAt) || b.eventId - a.eventId
  ).slice(0, 200)
}
