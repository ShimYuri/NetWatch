export type DeviceType = 'ROUTER' | 'SWITCH' | 'SERVER' | 'COMPUTER' | 'UNKNOWN'
export type DeviceStatus =
  | 'UNKNOWN'
  | 'ONLINE'
  | 'WARNING'
  | 'CRITICAL'
  | 'OFFLINE'
  | 'COLLECTION_ERROR'
export type CollectionMode = 'PING' | 'LOCAL_INTERFACE' | 'SIMULATION'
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
  localBinding?: 'LOCAL_HOST' | 'PRIMARY_GATEWAY' | null
  dataSource?: 'REAL' | 'SIMULATION'
  lastObservedAt?: string | null
  consecutiveFailures?: number
}

export type DeviceRequest = Pick<
  Device,
  | 'name'
  | 'type'
  | 'ipAddress'
  | 'hostname'
  | 'snmpEnabled'
  | 'collectionMode'
  | 'simulationScenario'
>
