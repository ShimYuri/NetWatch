import type {
  MonitoringEventMessage,
} from '../types/monitoring'


// REST 이벤트 이력과 WebSocket 실시간 이벤트를 병합한다.
export const mergeMonitoringEvents = (
  ...eventLists: MonitoringEventMessage[][]
): MonitoringEventMessage[] => {
  // eventId를 기준으로 같은 이벤트의 중복을 제거한다.
  const eventsById =
    new Map<number, MonitoringEventMessage>()

  eventLists.forEach(eventList => {
    eventList.forEach(event => {
      // 동일 eventId가 다시 들어오면
      // 나중에 들어온 최신 데이터로 교체한다.
      //
      // 예:
      // ACTIVE → RECOVERED
      eventsById.set(
        event.eventId,
        event,
      )
    })
  })

  return Array.from(eventsById.values())
    .sort(
      (firstEvent, secondEvent) =>
        // 최근 발생한 이벤트가 위로 오도록 정렬한다.
        new Date(
          secondEvent.startedAt,
        ).getTime()
        - new Date(
          firstEvent.startedAt,
        ).getTime(),
    )
    // 화면에는 최근 20개까지만 유지한다.
    .slice(0, 20)
}