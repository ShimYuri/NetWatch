import axios from 'axios'
import type { DeviceMetricMessage } from '../types/monitoring'

export const getDeviceMetrics =
  async (
    deviceId: number,
  ): Promise<DeviceMetricMessage[]> => {
    const response =
      await axios.get<DeviceMetricMessage[]>(
        `/api/devices/${deviceId}/metrics`,
      )

    return response.data
  }