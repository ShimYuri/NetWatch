import type { Device } from '../types/device'

export interface TopologyPoint {
  x: number
  y: number
}
export interface TopologyLink {
  source: string
  target: string
}
export interface TopologyLayout {
  version: 1
  positions: Record<string, TopologyPoint>
  links: TopologyLink[]
}

export const TOPOLOGY_STORAGE_KEY = 'netwatch.topology.v1'
export const emptyTopology = (): TopologyLayout => ({ version: 1, positions: {}, links: [] })
export const deviceKey = (device: Pick<Device, 'id' | 'ipAddress'>) =>
  `${device.id}@${device.ipAddress}`
export const topologyLinkId = ({ source, target }: TopologyLink) =>
  [source, target].sort().join('--')
const validKey = (value: unknown): value is string =>
  typeof value === 'string' && /^[1-9]\d*@\d{1,3}(\.\d{1,3}){3}$/.test(value)
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const validPoint = (value: unknown): value is TopologyPoint =>
  isRecord(value) &&
  typeof value.x === 'number' &&
  Number.isFinite(value.x) &&
  Math.abs(value.x) <= 100000 &&
  typeof value.y === 'number' &&
  Number.isFinite(value.y) &&
  Math.abs(value.y) <= 100000

export function parseTopology(raw: string | null): TopologyLayout {
  if (!raw || raw.length > 500000) return emptyTopology()
  try {
    const data: unknown = JSON.parse(raw)
    if (
      !isRecord(data) ||
      data.version !== 1 ||
      !isRecord(data.positions) ||
      !Array.isArray(data.links) ||
      Object.keys(data.positions).length > 1000 ||
      data.links.length > 2000
    )
      return emptyTopology()
    const positions: Record<string, TopologyPoint> = {}
    for (const [key, point] of Object.entries(data.positions)) {
      if (validKey(key) && validPoint(point)) positions[key] = { x: point.x, y: point.y }
    }
    const seen = new Set<string>()
    const links: TopologyLink[] = []
    for (const link of data.links) {
      if (
        !isRecord(link) ||
        !validKey(link.source) ||
        !validKey(link.target) ||
        link.source === link.target
      )
        continue
      const candidate = { source: link.source, target: link.target }
      const id = topologyLinkId(candidate)
      if (!seen.has(id)) {
        links.push(candidate)
        seen.add(id)
      }
    }
    return { version: 1, positions, links }
  } catch {
    return emptyTopology()
  }
}

export function visibleTopology(layout: TopologyLayout, devices: Device[]): TopologyLayout {
  const keys = new Set(devices.map(deviceKey))
  return {
    version: 1,
    positions: Object.fromEntries(
      Object.entries(layout.positions).filter(([key]) => keys.has(key)),
    ),
    links: layout.links.filter((link) => keys.has(link.source) && keys.has(link.target)),
  }
}

export function addTopologyLink(
  layout: TopologyLayout,
  link: TopologyLink,
  devices: Device[],
): TopologyLayout {
  const clean = visibleTopology(layout, devices)
  const keys = new Set(devices.map(deviceKey))
  if (
    link.source === link.target ||
    !keys.has(link.source) ||
    !keys.has(link.target) ||
    clean.links.length >= 2000 ||
    clean.links.some((existing) => topologyLinkId(existing) === topologyLinkId(link))
  )
    return clean
  return { ...clean, links: [...clean.links, link] }
}

export function defaultTopologyPositions(devices: Device[]): Record<string, TopologyPoint> {
  const columns = { ROUTER: 0, SWITCH: 1, SERVER: 2, COMPUTER: 2, UNKNOWN: 3 }
  const rows = { ROUTER: 0, SWITCH: 0, SERVER: 0, COMPUTER: 0, UNKNOWN: 0 }
  return Object.fromEntries(
    [...devices]
      .sort((a, b) => a.id - b.id)
      .map((device) => [
        deviceKey(device),
        {
          x: columns[device.type] * 285,
          y: rows[device.type === 'COMPUTER' ? 'SERVER' : device.type]++ * 155,
        },
      ]),
  )
}
