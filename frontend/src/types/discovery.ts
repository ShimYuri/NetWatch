import type { DeviceType } from './device'
import type { LocalNetwork } from '../api/localNetworkApi'

export type DiscoveryMode = 'PASSIVE' | 'ACTIVE'
export type DiscoveryState =
  | 'RUNNING'
  | 'CANCELLING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'TIMED_OUT'
  | 'NETWORK_CHANGED'
  | 'FAILED'
  | 'INTERRUPTED'
export type DiscoveryMethod =
  | 'NEIGHBOR_CACHE'
  | 'LOCAL_INTERFACE'
  | 'GATEWAY'
  | 'ICMP'
export type DiscoveryResponseStatus =
  | 'CACHE_ONLY'
  | 'LOCAL_OBSERVED'
  | 'UNTESTED'
  | 'RESPONDED'
  | 'NO_RESPONSE'
  | 'ERROR'
export interface DiscoveryCandidate {
  id: number
  ipAddress: string
  macAddress: string | null
  name: string | null
  type: DeviceType
  method: DiscoveryMethod
  responseStatus: DiscoveryResponseStatus
  neighborState: string | null
  latencyMs: number | null
  discoveredAt: string
  lastObservedAt: string
  message: string
  errorCode: string | null
  monitoredDeviceId: number | null
  registrationState: 'NONE' | 'EXISTING_IP' | 'ARCHIVED_IP'
}
export interface DiscoverySession {
  id: number
  version: number
  mode: DiscoveryMode
  state: DiscoveryState
  startedAt: string
  completedAt: string | null
  deadlineAt: string
  approvedAt: string | null
  interfaceIndex: number
  interfaceName: string
  localIp: string
  gateway: string
  passiveCidr: string
  activeCidr: string
  fingerprint: string
  concurrency: number
  requestsPerSecond: number
  probeTimeoutMs: number
  totalCount: number
  processedCount: number
  resultCount: number
  message: string
  candidates: DiscoveryCandidate[]
}
export interface DiscoveryScopeResponse {
  scope: {
    network: LocalNetwork
    passiveCidr: string | null
    activeCidr: string | null
    fingerprint: string
    passiveAllowed: boolean
    activeAllowed: boolean
    targetCount: number
    blockedReason: string | null
  }
  concurrency: number
  requestsPerSecond: number
  probeTimeoutMs: number
  totalTimeoutMs: number
  cooldownMs: number
}
