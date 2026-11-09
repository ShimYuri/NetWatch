export type DeviceType = 'ROUTER' | 'SWITCH' | 'SERVER'
export type DeviceStatus = 'UNKNOWN' | 'ONLINE' | 'WARNING' | 'CRITICAL' | 'OFFLINE' | 'COLLECTION_ERROR'
export type CollectionMode = 'PING' | 'SIMULATION'
export type SimulationScenario = 'NORMAL' | 'WARNING' | 'CRITICAL' | 'DOWN'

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
  collectionMode: CollectionMode
  simulationScenario: SimulationScenario
  lastRespondedAt: string | null
  monitoringStartedAt?: string | null
}

export type DeviceRequest = Pick<Device, 'name' | 'type' | 'ipAddress' | 'hostname' | 'snmpEnabled' | 'collectionMode' | 'simulationScenario'>
