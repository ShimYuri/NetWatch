import { api } from './client'
import type { DeviceMetricMessage } from '../types/monitoring'

export const getDeviceMetrics = async (
  id: number,
  signal?: AbortSignal,
): Promise<DeviceMetricMessage[]> =>
  (await api.get<DeviceMetricMessage[]>(`/devices/${id}/metrics`, { signal })).data
export const getLatestMetrics = async (signal?: AbortSignal): Promise<DeviceMetricMessage[]> =>
  (await api.get<DeviceMetricMessage[]>('/metrics/latest', { signal })).data
