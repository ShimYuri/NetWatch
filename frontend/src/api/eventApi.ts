import axios from 'axios'
import type {
  MonitoringEventMessage,
} from '../types/monitoring'

// 페이지 최초 진입 시 DB에 저장된 최근 장애 이력을 가져온다.
export const getRecentEvents =
  async (): Promise<MonitoringEventMessage[]> => {
    const response =
      await axios.get<MonitoringEventMessage[]>(
        '/api/events',
      )

    return response.data
  }