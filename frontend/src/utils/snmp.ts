import type { SnmpView } from '../types/traffic.ts'

export const snmpApprovalKey = (view: SnmpView) =>
  JSON.stringify([
    view.deviceId,
    view.expectedIp,
    view.profileId,
    view.protocol,
    view.networkFingerprint,
  ])

export function mergeSnmpView(current: SnmpView | null, incoming: SnmpView) {
  return current?.deviceId === incoming.deviceId && current.version > incoming.version
    ? current
    : incoming
}
