import type { DeviceType } from './device'
import type { DiscoveryMethod, DiscoveryResponseStatus } from './discovery'
export type ConnectedStatus = 'LOCAL' | 'RESPONDING' | 'OBSERVED' | 'STALE' | 'UNKNOWN'
export type ConnectionType = 'UNKNOWN' | 'WIRED' | 'WIRELESS' | 'OTHER'
export interface ConnectedDevice {
  id: number; version: number; networkKey: string; networkCidr: string
  ipAddress: string; macAddress: string | null; hostname: string | null
  userName: string | null; observedName: string | null; deviceType: DeviceType
  typeSource: 'USER' | 'LOCAL_INTERFACE' | 'UNKNOWN'
  connectionType: ConnectionType; connectionSource: 'USER' | 'UNKNOWN'
  notes: string; confirmed: boolean; firstSeenAt: string; lastSeenAt: string
  lastRespondedAt: string | null; lastCheckedAt: string | null
  responseSource: 'DISCOVERY' | 'PING_MONITORING'; pingStatus: DiscoveryResponseStatus
  discoveryMethod: DiscoveryMethod; neighborState: string | null
  status: ConnectedStatus; currentNetwork: boolean; monitoredDeviceId: number | null
  registrationState: 'SAME_IP' | 'NONE'; identityUncertain: boolean
}
export interface ConnectedEvent { id: number; candidateId: number; ipAddress: string; createdAt: string; message: string }
export interface ConnectedSnapshot {
  revision: number; generatedAt: string; currentNetworkKey: string; networkCidr: string | null
  scopeAvailable: boolean; totalStored: number; truncated: boolean
  lastScanAt: string | null; lastScanState: string | null
  summary: { discovered: number; responding: number; observed: number; newCandidates: number; monitored: number }
  devices: ConnectedDevice[]; events: ConnectedEvent[]
}
export interface ConnectedEvidence {
  id: number; sessionId: number; ipAddress: string; macAddress: string | null
  method: DiscoveryMethod; responseStatus: DiscoveryResponseStatus; neighborState: string | null
  observedAt: string; latencyMs: number | null; errorCode: string | null
}
export interface ConnectedDetail { device: ConnectedDevice; history: ConnectedEvidence[]; possibleRelatedIds: number[] }
export interface ConnectedChange {
  type: 'CONNECTED_DEVICES_CHANGED'; reason: string; candidateId: number | null; revision: number; occurredAt: string
}
export interface ConnectedUpdate {
  version: number; userName: string; deviceType: DeviceType; connectionType: ConnectionType; notes: string; confirmed: boolean
}
