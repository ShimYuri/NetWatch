import type { Device, DeviceStatus } from '../types/device'
export type DeviceSort = 'status' | 'name' | 'ip' | 'response'
const priority: Record<DeviceStatus, number> = {
  OFFLINE: 0,
  CRITICAL: 1,
  COLLECTION_ERROR: 2,
  WARNING: 3,
  UNKNOWN: 4,
  ONLINE: 5,
}
const ipv4 = (ip: string) => ip.split('.').reduce((value, octet) => value * 256 + Number(octet), 0)
export function sortDevices(devices: Device[], sort: DeviceSort) {
  return [...devices].sort((a, b) => {
    const order =
      sort === 'name'
        ? a.name.localeCompare(b.name, 'ko', { numeric: true })
        : sort === 'ip'
          ? ipv4(a.ipAddress) - ipv4(b.ipAddress)
          : sort === 'response'
            ? Date.parse(b.lastRespondedAt ?? '1970-01-01') -
              Date.parse(a.lastRespondedAt ?? '1970-01-01')
            : priority[a.status] - priority[b.status]
    return order || a.id - b.id
  })
}
