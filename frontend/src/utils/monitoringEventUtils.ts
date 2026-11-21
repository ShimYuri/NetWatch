import type { MonitoringEventMessage } from '../types/monitoring'

export const mergeMonitoringEvents = (
  ...lists: MonitoringEventMessage[][]
): MonitoringEventMessage[] => {
  const byId = new Map<number, MonitoringEventMessage>()
  for (const list of lists) {
    for (const event of list) {
      const previous = byId.get(event.eventId)
      if (previous?.eventStatus === 'RECOVERED' && event.eventStatus === 'ACTIVE') continue
      byId.set(event.eventId, event)
    }
  }
  return [...byId.values()]
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt) || b.eventId - a.eventId)
    .slice(0, 200)
}
