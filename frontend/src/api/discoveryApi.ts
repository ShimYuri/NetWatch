import { api } from './client'
import { parseDiscoveryScope, parseDiscoverySession } from '../utils/discovery'

export async function getDiscoveryScope(signal: AbortSignal) {
  return parseDiscoveryScope(
    (await api.get<unknown>('/discovery/scope', { signal })).data,
  )
}
export async function getDiscoveryHistory(signal: AbortSignal) {
  const data = (await api.get<unknown>('/discovery/sessions', { signal })).data
  if (!Array.isArray(data) || data.length > 30)
    throw new Error('탐색 이력 응답을 확인할 수 없습니다.')
  return data.map(parseDiscoverySession)
}
export async function getDiscoverySession(id: number, signal: AbortSignal) {
  return parseDiscoverySession(
    (await api.get<unknown>(`/discovery/sessions/${id}`, { signal })).data,
  )
}
export async function startPassiveDiscovery(
  fingerprint: string,
  signal: AbortSignal,
) {
  return parseDiscoverySession(
    (await api.post<unknown>('/discovery/passive', { fingerprint }, { signal }))
      .data,
  )
}
export async function startActiveDiscovery(
  fingerprint: string,
  cidr: string,
  signal: AbortSignal,
) {
  return parseDiscoverySession(
    (
      await api.post<unknown>(
        '/discovery/active',
        { approved: true, fingerprint, cidr },
        { signal },
      )
    ).data,
  )
}
export async function cancelDiscovery(id: number, signal: AbortSignal) {
  return parseDiscoverySession(
    (
      await api.post<unknown>(`/discovery/sessions/${id}/cancel`, undefined, {
        signal,
      })
    ).data,
  )
}
