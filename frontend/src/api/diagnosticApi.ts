import { api } from './client'
import { parseDiagnostic, parseDiagnosticConfig } from '../utils/diagnostics'

export async function getDiagnosticConfig(signal: AbortSignal) {
  return parseDiagnosticConfig((await api.get<unknown>('/diagnostics/config', { signal })).data)
}
export async function getDiagnostics(signal: AbortSignal, before?: number) {
  const data = (await api.get<unknown>('/diagnostics', { signal, params: { before } })).data
  if (!Array.isArray(data) || data.length > 50)
    throw new Error('진단 이력 응답 형식이 올바르지 않습니다.')
  return data.map(parseDiagnostic)
}
export async function getDiagnostic(id: number, signal: AbortSignal) {
  return parseDiagnostic((await api.get<unknown>(`/diagnostics/${id}`, { signal })).data)
}
export async function startDiagnostic(signal: AbortSignal) {
  return parseDiagnostic(
    (await api.post<unknown>('/diagnostics', { approved: true }, { signal })).data,
  )
}
