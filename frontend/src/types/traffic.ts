export type TrafficSource = 'LOCAL_OS' | 'SNMP'
export type TrafficStatus =
  | 'OK'
  | 'BASELINE'
  | 'COUNTER_RESET'
  | 'GAP'
  | 'DISCONNECTED'
  | 'ERROR'
  | 'UNSUPPORTED'
export interface TrafficSample {
  id: number
  deviceId: number
  interfaceId: string
  interfaceName: string
  interfaceKind: string
  primaryInterface: boolean
  connected: boolean
  dataSource: TrafficSource
  metricType: 'INTERFACE_TRAFFIC'
  rxBytes: string | null
  txBytes: string | null
  rxPackets: string | null
  txPackets: string | null
  errors: string | null
  discards: string | null
  rxBytesPerSecond: number | null
  txBytesPerSecond: number | null
  rxMbps: number | null
  txMbps: number | null
  counterBits: number
  counterAt: string
  collectedAt: string
  status: TrafficStatus
  errorCode: string | null
}
export interface SnmpView {
  deviceId: number
  version: number
  status:
    | 'NOT_CONFIGURED'
    | 'CONNECTED'
    | 'TIMEOUT'
    | 'AUTH_FAILED'
    | 'UNSUPPORTED'
    | 'STALE'
  enabled: boolean
  configurationReady: boolean
  profileId: string | null
  protocol: string | null
  expectedIp: string
  networkFingerprint: string
  approvedAt: string | null
  lastCheckedAt: string | null
  sysDescr: string | null
  uptimeTicks: number | null
  errorCode: string | null
  message: string
}
