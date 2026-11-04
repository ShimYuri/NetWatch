import axios from 'axios'
import type { Device } from '../types/device'


// 전체 장비 목록을 조회한다.
export const getDevices =
  async (): Promise<Device[]> => {
    const response =
      await axios.get<Device[]>(
        '/api/devices',
      )

    return response.data
  }


// 특정 장비 하나의 상세 정보를 조회한다.
export const getDevice =
  async (
    deviceId: number,
  ): Promise<Device> => {
    const response =
      await axios.get<Device>(
        `/api/devices/${deviceId}`,
      )

    return response.data
  }