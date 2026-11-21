import { api } from './client'
import type { ConnectedUpdate, DeletionPreview } from '../types/connected'
import {
  isObservationPolicy,
  parseConnectedDetail,
  parseConnectedSnapshot,
} from '../utils/connected'
export async function getConnected(signal: AbortSignal) {
  return parseConnectedSnapshot((await api.get<unknown>('/connected-devices', { signal })).data)
}
export async function setObservationPolicy(
  fingerprint: string | null,
  intervalSeconds: number,
  signal: AbortSignal,
) {
  const response =
    fingerprint === null
      ? await api.delete<unknown>('/connected-devices/observation-policy', { signal })
      : await api.post<unknown>(
          '/connected-devices/observation-policy',
          { approved: true, fingerprint, intervalSeconds },
          { signal },
        )
  if (!isObservationPolicy(response.data)) throw new Error('자동 관측 설정 응답 오류')
  return response.data
}
export async function getDeletionPreview(signal: AbortSignal) {
  const data = (await api.get<DeletionPreview>('/connected-devices/deletion-preview', { signal }))
    .data
  if (
    !data ||
    !['revision', 'candidates', 'observationRows', 'events'].every(
      (k) =>
        Number.isSafeInteger(data[k as keyof DeletionPreview]) &&
        data[k as keyof DeletionPreview] >= 0,
    )
  )
    throw new Error('삭제 범위 응답 오류')
  return data
}
export async function deleteObservationRecord(id: number, version: number, signal: AbortSignal) {
  await api.delete(`/connected-devices/${id}`, { signal, data: { approved: true, version } })
}
export async function resetObservationHistory(
  revision: number,
  confirmation: string,
  signal: AbortSignal,
) {
  await api.delete('/connected-devices/history', {
    signal,
    data: { approved: true, revision, confirmation },
  })
}
export async function getConnectedDetail(id: number, signal: AbortSignal) {
  return parseConnectedDetail((await api.get<unknown>(`/connected-devices/${id}`, { signal })).data)
}
export async function updateConnected(id: number, request: ConnectedUpdate, signal: AbortSignal) {
  return parseConnectedDetail(
    (await api.put<unknown>(`/connected-devices/${id}`, request, { signal })).data,
  )
}
export async function registerConnected(id: number, version: number, signal: AbortSignal) {
  await api.post(`/connected-devices/${id}/register`, { approved: true, version }, { signal })
}
export async function importConnected(signal: AbortSignal, before?: number) {
  const data = (
    await api.post<{ sessions: number; nextBefore: number | null }>(
      '/connected-devices/sync',
      undefined,
      { signal, params: { before }, timeout: 30000 },
    )
  ).data
  if (
    !Number.isSafeInteger(data.sessions) ||
    data.sessions < 0 ||
    data.sessions > 30 ||
    !(data.nextBefore === null || (Number.isSafeInteger(data.nextBefore) && data.nextBefore > 0))
  )
    throw new Error('이력 가져오기 응답 오류')
  return data
}
