import { api } from './client'

export interface NetworkAdapter {
  index: number
  name: string
  up: boolean
  virtual: boolean
  ipv4: string[]
  kind: string
}
export interface LocalNetwork {
  interfaces: NetworkAdapter[]
  interfaceIndex: number | null
  interfaceName: string | null
  interfaceKind: string
  ipv4: string | null
  prefixLength: number | null
  subnetMask: string | null
  gateway: string | null
  connected: boolean
  checkedAt: string
  error: string | null
  note: string
}
export async function getLocalNetwork(signal: AbortSignal): Promise<LocalNetwork> {
  const data = (await api.get<LocalNetwork>('/local-network', { signal })).data
  if (
    !data ||
    !Array.isArray(data.interfaces) ||
    !Number.isFinite(Date.parse(data.checkedAt)) ||
    typeof data.connected !== 'boolean'
  )
    throw new Error('로컬 네트워크 응답 형식이 올바르지 않습니다.')
  return data
}
export async function getMonitoringMode(signal: AbortSignal) {
  return (
    await api.get<{ simulationAllowed: boolean; dataSource: 'REAL' }>('/local-network/mode', {
      signal,
    })
  ).data
}
export async function registerLocalNetwork(
  gateway: string,
  confirmGatewayChange: boolean,
  signal: AbortSignal,
) {
  await api.post(
    '/local-network/register',
    { approved: true, expectedGateway: gateway, confirmGatewayChange },
    { signal },
  )
}
