import { api } from './client'
import type { Device, DeviceRequest } from '../types/device'

export const getDevices = async (signal?: AbortSignal): Promise<Device[]> =>
  (await api.get<Device[]>('/devices', { signal })).data
export const getDevice = async (id: number, signal?: AbortSignal): Promise<Device> =>
  (await api.get<Device>(`/devices/${id}`, { signal })).data
export const createDevice = async (request: DeviceRequest): Promise<Device> =>
  (await api.post<Device>('/devices', request)).data
export const updateDevice = async (id: number, request: DeviceRequest): Promise<Device> =>
  (await api.put<Device>(`/devices/${id}`, request)).data
export const deleteDevice = async (id: number): Promise<void> => {
  await api.delete(`/devices/${id}`)
}
