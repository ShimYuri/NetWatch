export type DeviceType =
  | 'ROUTER'
  | 'SWITCH'
  | 'SERVER'

export type DeviceStatus =
  | 'UNKNOWN'
  | 'ONLINE'
  | 'WARNING'
  | 'CRITICAL'
  | 'OFFLINE'

export interface Device {
  id: number
  name: string
  type: DeviceType
  ipAddress: string
  hostname: string | null
  snmpEnabled: boolean
  status: DeviceStatus
  createdAt: string
  updatedAt: string
}