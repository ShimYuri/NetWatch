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

// 특정 장비에서 발생한 최근 장애/복구 이벤트를 조회한다.
export const getDeviceEvents =
  async (
    deviceId: number,
  ): Promise<MonitoringEventMessage[]> => {
    const response =
      await axios.get<MonitoringEventMessage[]>(
        `/api/devices/${deviceId}/events`,
      )

    return response.data
  } 