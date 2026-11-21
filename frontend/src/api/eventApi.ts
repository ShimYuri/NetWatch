import { api } from './client'
import type {
  MonitoringEventMessage,
  MonitoringEventSeverity,
  MonitoringEventStatus,
} from '../types/monitoring'

export const getRecentEvents = async (signal?: AbortSignal): Promise<MonitoringEventMessage[]> =>
  (await api.get<MonitoringEventMessage[]>('/events', { signal })).data
export const getDeviceEvents = async (
  id: number,
  signal?: AbortSignal,
): Promise<MonitoringEventMessage[]> =>
  (await api.get<MonitoringEventMessage[]>(`/devices/${id}/events`, { signal })).data
export interface AlertFilters {
  severity?: MonitoringEventSeverity
  status?: MonitoringEventStatus
  deviceId?: number
}
export const getAlerts = async (
  filters: AlertFilters = {},
  signal?: AbortSignal,
): Promise<MonitoringEventMessage[]> =>
  (await api.get<MonitoringEventMessage[]>('/alerts', { params: filters, signal })).data
