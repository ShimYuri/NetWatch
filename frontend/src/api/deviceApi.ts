import axios from 'axios'
import type { Device } from '../types/device'

export const getDevices = async (): Promise<Device[]> => {
  const response = await axios.get<Device[]>('/api/devices')

  return response.data
}