import type { DeviceType } from './device'
import type { DiscoveryMethod, DiscoveryResponseStatus } from './discovery'
export type ConnectedStatus = 'LOCAL' | 'RESPONDING' | 'OBSERVED' | 'STALE' | 'UNKNOWN'
export type ConnectionType = 'UNKNOWN' | 'WIRED' | 'WIRELESS' | 'OTHER'
export interface ConnectedDevice {
  id: number
  version: number
  networkKey: string
  networkCidr: string
  ipAddress: string
  macAddress: string | null
  hostname: string | null
  userName: string | null
  observedName: string | null
  deviceType: DeviceType
  typeSource: 'USER' | 'LOCAL_INTERFACE' | 'UNKNOWN'
  connectionType: ConnectionType
  connectionSource: 'USER' | 'UNKNOWN'
  notes: string
  confirmed: boolean
  firstSeenAt: string
  lastSeenAt: string
  lastRespondedAt: string | null
  lastCheckedAt: string | null
  responseSource: 'DISCOVERY' | 'PING_MONITORING'
  pingStatus: DiscoveryResponseStatus
  discoveryMethod: DiscoveryMethod
  neighborState: string | null
  status: ConnectedStatus
  currentNetwork: boolean
  monitoredDeviceId: number | null
  registrationState: 'SAME_IP' | 'NONE'
  identityUncertain: boolean
  discoveryCount: number
}
export interface ConnectedEvent {
  id: number
  candidateId: number
  ipAddress: string
  createdAt: string
  message: string
}
export interface ConnectedSnapshot {
  revision: number
  generatedAt: string
  currentNetworkKey: string
  networkCidr: string | null
  scopeAvailable: boolean
  totalStored: number
  truncated: boolean
  lastScanAt: string | null
  lastScanState: string | null
  summary: {
    discovered: number
    responding: number
    observed: number
    newCandidates: number
    monitored: number
  }
  devices: ConnectedDevice[]
  events: ConnectedEvent[]
  automaticObservation: ObservationPolicy
}
export interface ObservationPolicy {
  enabled: boolean
  eligible: boolean
  scopeAllowed: boolean
  status: 'NOT_APPROVED' | 'SUSPENDED' | 'ERROR' | 'READY'
  currentFingerprint: string
  currentCidr: string | null
  approvedCidr: string | null
  intervalSeconds: number
  approvedAt: string | null
  lastAttemptAt: string | null
  lastSuccessAt: string | null
  lastError: string | null
}
export interface ConnectedEvidence {
  id: number
  sessionId: number | null
  ipAddress: string
  macAddress: string | null
  method: DiscoveryMethod
  responseStatus: DiscoveryResponseStatus
  neighborState: string | null
  observedAt: string
  latencyMs: number | null
  errorCode: string | null
  source: 'DISCOVERY' | 'AUTOMATIC_PASSIVE'
  lastObservedAt: string
  occurrences: number
}
export interface ConnectedAddress {
  ipAddress: string
  macAddress: string | null
  firstSeenAt: string
  lastSeenAt: string
  observations: number
}
export interface ConnectedDetail {
  device: ConnectedDevice
  history: ConnectedEvidence[]
  possibleRelatedIds: number[]
  addressHistory: ConnectedAddress[]
}
export interface DeletionPreview {
  revision: number
  candidates: number
  observationRows: number
  events: number
}
export interface ConnectedChange {
  type: 'CONNECTED_DEVICES_CHANGED'
  reason: string
  candidateId: number | null
  revision: number
  occurredAt: string
}
export interface ConnectedUpdate {
  version: number
  userName: string
  deviceType: DeviceType
  connectionType: ConnectionType
  notes: string
  confirmed: boolean
}
