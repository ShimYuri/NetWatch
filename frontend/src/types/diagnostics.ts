export const checkTypes = [
  'INTERFACES',
  'GATEWAY',
  'EXTERNAL_TCP',
  'EXTERNAL_ICMP',
  'DNS',
  'MONITORING',
] as const
export type CheckType = (typeof checkTypes)[number]
export type CheckStatus = 'PASS' | 'FAIL' | 'UNKNOWN' | 'SKIPPED'
export interface DiagnosticCheck {
  checkType: CheckType
  target: string
  status: CheckStatus
  latencyMs: number | null
  message: string
  errorCode: string | null
  details: string
  startedAt: string
  completedAt: string
}
export interface DiagnosticFinding {
  category: string
  description: string
  evidence: string
  recommendation: string
}
export interface DiagnosticSession {
  id: number
  version: number
  startedAt: string
  completedAt: string | null
  deadlineAt: string
  state: 'RUNNING' | 'COMPLETED' | 'INTERRUPTED'
  overallStatus: 'HEALTHY' | 'ATTENTION' | 'INCONCLUSIVE' | null
  targetScope: 'BACKEND_HOST_IPV4'
  summary: string
  currentCheck: CheckType | null
  checkStartedAt: string | null
  checks: DiagnosticCheck[]
  findings: DiagnosticFinding[]
}
export interface DiagnosticConfig {
  targetScope: 'BACKEND_HOST_IPV4'
  externalIp: string
  externalPort: number
  dnsName: string
  externalIcmp: boolean
  checkTimeoutMs: number
  totalTimeoutMs: number
  cooldownMs: number
}
