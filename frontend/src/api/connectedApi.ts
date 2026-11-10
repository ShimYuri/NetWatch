import { api } from './client'
import type { ConnectedUpdate } from '../types/connected'
import { parseConnectedDetail, parseConnectedSnapshot } from '../utils/connected'
export async function getConnected(signal: AbortSignal) {
  return parseConnectedSnapshot((await api.get<unknown>('/connected-devices', { signal })).data)
}
export async function getConnectedDetail(id: number, signal: AbortSignal) {
  return parseConnectedDetail((await api.get<unknown>(`/connected-devices/${id}`, { signal })).data)
}
export async function updateConnected(id: number, request: ConnectedUpdate, signal: AbortSignal) {
  return parseConnectedDetail((await api.put<unknown>(`/connected-devices/${id}`, request, { signal })).data)
}
export async function registerConnected(id: number, version: number, signal: AbortSignal) {
  await api.post(`/connected-devices/${id}/register`, { approved: true, version }, { signal })
}
export async function importConnected(signal: AbortSignal, before?: number) {
  const data = (await api.post<{ sessions: number; nextBefore: number | null }>('/connected-devices/sync', undefined, { signal, params: { before }, timeout: 30000 })).data
  if (!Number.isSafeInteger(data.sessions) || data.sessions < 0 || data.sessions > 30 || !(data.nextBefore === null || Number.isSafeInteger(data.nextBefore) && data.nextBefore > 0)) throw new Error('이력 가져오기 응답 오류')
  return data
}
